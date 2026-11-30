import { createHash, randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { STAGE_ARTIFACTS, validateArtifacts, verifyAcceptedArtifacts } from './core/artifacts.mjs';
import { COMMAND_KINDS, directory, ID_PATTERN, isObject, readConfig, readFileBounded, WorkflowError } from './core/project.mjs';
import { sourceRevision } from './core/source.mjs';
import { atomicWrite, readState, syncAudit, withWriteLock, writeState } from './core/storage.mjs';

export { createProject, WorkflowError } from './core/project.mjs';
export { ARTIFACT_DEFAULTS, STAGE_ARTIFACTS } from './core/artifacts.mjs';

export const STAGES = Object.freeze(['requirement', 'design', 'implement', 'test', 'release', 'done']);
export const STAGE_OWNERS = Object.freeze({ requirement: 'product', design: 'developer', implement: 'developer',
  test: 'qa', release: 'devops', done: null });
export const HUMAN_AUTHORITIES = Object.freeze(['human', 'cli']);
export const STAGE_EVIDENCE = Object.freeze({ implement: Object.freeze(['unit', 'build']), test: Object.freeze(['test']) });

const SCHEMA_VERSION = 2;
const MAX_OUTPUT_BYTES = 128 * 1024;
const STATUSES = ['idle', 'blocked', 'paused', 'completed', 'cancelled'];
const REWORK_TARGETS = {
  design: ['requirement'], implement: ['design'], test: ['implement'], release: ['implement', 'test'],
};

function requireId(value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new WorkflowError('INVALID_REQUIREMENT_ID', 'Use a requirement ID of 1–64 letters, digits, underscores or hyphens.');
  }
}

function textField(value, label, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new WorkflowError('INVALID_INPUT', `Provide a nonempty ${label} without control characters, up to ${maxLength} characters.`);
  }
  return value.trim();
}

function requireRevision(state, expected) {
  if (!Number.isSafeInteger(expected) || expected !== state.revision) {
    throw new WorkflowError('REVISION_CONFLICT', `Workflow is at revision ${state.revision}. Reload it before retrying.`, { expectedRevision: expected, revision: state.revision });
  }
}

function requireOwner(state, role) {
  const owner = STAGE_OWNERS[state.stage];
  if (!owner || owner !== role) throw new WorkflowError('FORBIDDEN', `${state.stage} requires its trusted stage owner${owner ? ` (${owner})` : ''}.`);
}

function requireHuman(authority) {
  if (!HUMAN_AUTHORITIES.includes(authority)) throw new WorkflowError('FORBIDDEN', 'An authorized human or operator CLI must perform this action.');
}

function requireActive(state) {
  if (state.status !== 'idle') throw new WorkflowError('WORKFLOW_INACTIVE', `Workflow is ${state.status}. Resume it before working on a stage if it is still open.`);
}

function auditEvent(state, action, role, fields = {}) {
  const at = new Date().toISOString();
  const event = { id: randomUUID(), revision: state.revision, at, action, role, stage: state.stage, ...fields };
  state.history.push(event);
  state.updatedAt = at;
  return event;
}

function allowlistedCommand(project, kind, command) {
  const configured = project.commands[kind];
  if (!configured) throw new WorkflowError('COMMAND_NOT_CONFIGURED', `Set commands.${kind} in .native-engineer/config.json.`);
  if (command !== configured) throw new WorkflowError('COMMAND_NOT_ALLOWED', `Trusted ${kind} evidence must match commands.${kind} exactly.`, { kind });
}

// The state points to an immutable intake record. Hash the exact bytes so a
// changed metadata field or output cannot silently be treated as trusted evidence.
async function verifyEvidenceLog(requirementDir, record) {
  const filename = `${createHash('sha256').update(record.executionId).digest('hex')}.json`;
  const errorForLog = (code) => new WorkflowError(code, `Trusted ${record.kind} log for execution ${record.executionId} is unavailable or changed. Rerun ${record.kind} and record fresh evidence.`);
  try {
    const evidenceDir = await directory(requirementDir, 'evidence');
    const bytes = evidenceDir && await readFileBounded(path.join(evidenceDir, filename), MAX_OUTPUT_BYTES * 6 + 32 * 1024,
      { missing: true, encoding: null });
    if (!bytes) throw errorForLog('MISSING_EVIDENCE_LOG');
    if (record.log !== `evidence/${filename}` || createHash('sha256').update(bytes).digest('hex') !== record.logHash) {
      throw errorForLog('INVALID_EVIDENCE_LOG');
    }
    const sealed = JSON.parse(bytes.toString('utf8'));
    for (const field of ['projectId', 'requirementId', 'stage', 'kind', 'command', 'executionId', 'exitCode', 'sourceRevision', 'revision', 'at', 'outputBytes', 'outputTruncated']) {
      if (sealed[field] !== record[field]) throw errorForLog('INVALID_EVIDENCE_LOG');
    }
  } catch (error) {
    if (error instanceof SyntaxError || ['UNSAFE_PATH', 'FILE_TOO_LARGE', 'FILE_CHANGED'].includes(error.code)) {
      throw errorForLog('INVALID_EVIDENCE_LOG');
    }
    throw error;
  }
}

async function matchingEvidence(requirementDir, state, config, revision, refs) {
  const kinds = STAGE_EVIDENCE[state.stage] ?? [];
  let selected = {};
  if (Array.isArray(refs)) {
    for (const executionId of refs) {
      const record = state.evidence.find((item) => item.executionId === executionId && item.stage === state.stage && !item.invalidatedAtRevision);
      if (!record || Object.hasOwn(selected, record.kind)) {
        throw new WorkflowError('INVALID_EVIDENCE_REFERENCE', `Use one currently valid execution ID per evidence kind for ${state.stage}.`);
      }
      selected[record.kind] = executionId;
    }
  } else if (refs !== undefined) {
    if (!isObject(refs)) throw new WorkflowError('INVALID_EVIDENCE_REFERENCE', 'Supply trusted execution IDs, keyed by kind or as an array.');
    selected = refs;
  }
  for (const kind of Object.keys(selected)) {
    if (!kinds.includes(kind) || typeof selected[kind] !== 'string') {
      throw new WorkflowError('INVALID_EVIDENCE_REFERENCE', `Use a trusted execution ID for a required evidence kind at ${state.stage}.`);
    }
  }
  const verified = {};
  for (const kind of kinds) {
    const attempt = state.evidence.findLast((item) => item.stage === state.stage && item.kind === kind && !item.invalidatedAtRevision);
    if (!attempt) throw new WorkflowError('MISSING_EVIDENCE', `Record trusted ${kind} execution evidence before submitting ${state.stage}.`);
    allowlistedCommand(config, kind, attempt.command);
    if (attempt.sourceRevision !== revision) {
      throw new WorkflowError('STALE_EVIDENCE', `Rerun ${kind} for the current source before submitting ${state.stage}.`, { kind, executionId: attempt.executionId });
    }
    if (attempt.exitCode !== 0) {
      throw new WorkflowError('FAILED_EVIDENCE', `The latest ${kind} execution exited with ${attempt.exitCode}. Resolve the failure and rerun it.`, { kind, executionId: attempt.executionId });
    }
    if (Object.hasOwn(selected, kind) && selected[kind] !== attempt.executionId) {
      throw new WorkflowError('INVALID_EVIDENCE_REFERENCE', `Reference the latest trusted ${kind} execution (${attempt.executionId}).`);
    }
    await verifyEvidenceLog(requirementDir, attempt);
    verified[kind] = attempt.executionId;
  }
  return verified;
}

async function verifyAcceptedEvidence(requirementDir, state, config, stages, currentSource) {
  for (const stage of stages) {
    const submission = state.stageRecords[stage];
    if (submission.sourceRevision !== currentSource) {
      throw new WorkflowError('STALE_SOURCE', `Source changed after ${stage} approval. Return to implement and verify the current source again.`, { stage });
    }
    for (const kind of STAGE_EVIDENCE[stage]) {
      const record = state.evidence.find((item) => item.stage === stage && item.kind === kind && item.executionId === submission.evidence[kind] && !item.invalidatedAtRevision);
      if (!record || record.exitCode !== 0 || record.sourceRevision !== currentSource) {
        throw new WorkflowError('STALE_EVIDENCE', `Return to ${stage} and obtain fresh ${kind} evidence.`);
      }
      allowlistedCommand(config, kind, record.command);
      await verifyEvidenceLog(requirementDir, record);
    }
  }
}

function outputRecord(output) {
  if (typeof output !== 'string') throw new WorkflowError('INVALID_EVIDENCE', 'Trusted evidence output must be a string. Use an empty string if no output was produced.');
  const buffer = Buffer.from(output);
  let end = Math.min(MAX_OUTPUT_BYTES, buffer.length);
  while (end < buffer.length && (buffer[end] & 0xc0) === 0x80) end--;
  return { output: buffer.subarray(0, end).toString('utf8'), outputBytes: buffer.length, outputTruncated: end !== buffer.length };
}

export class WorkflowStore {
  #project;
  #authorizeWrite;

  constructor(project, { authorizeWrite } = {}) {
    if (!isObject(project) || typeof project.root !== 'string' || !path.isAbsolute(project.root) ||
      typeof project.projectId !== 'string' || !ID_PATTERN.test(project.projectId)) {
      throw new WorkflowError('PROJECT_NOT_CONFIGURED', 'Open an opted-in project with createProject(cwd) before using the workflow store.');
    }
    if (authorizeWrite !== undefined && typeof authorizeWrite !== 'function') throw new TypeError('authorizeWrite must be a function');
    this.#project = { root: project.root, projectId: project.projectId };
    this.#authorizeWrite = authorizeWrite;
  }

  async #config() {
    const config = await readConfig(this.#project.root);
    if (!config || config.projectId !== this.#project.projectId) {
      throw new WorkflowError('PROJECT_CHANGED', 'The opted-in project configuration disappeared or its projectId changed. Reopen the intended project.');
    }
    return config;
  }

  async #requirements(create = false) {
    const base = await directory(this.#project.root, '.native-engineer');
    if (!base) throw new WorkflowError('PROJECT_CHANGED', 'Restore project opt-in before accessing workflow state.');
    return directory(base, 'requirements', { create });
  }

  async #read(requirementDir, requirementId) {
    const state = await readState(requirementDir);
    if (state === null) return null;
    if (!isObject(state) || state.schemaVersion !== SCHEMA_VERSION || state.projectId !== this.#project.projectId ||
      state.requirementId !== requirementId || !Number.isSafeInteger(state.revision) || state.revision < 1 ||
      !Number.isSafeInteger(state.stageRevision) || state.stageRevision < 1 || state.stageRevision > state.revision ||
      !STAGES.includes(state.stage) || !STATUSES.includes(state.status) || state.deliveryMode !== 'plan-only' ||
      !Array.isArray(state.history) || !Array.isArray(state.dispatches) || !Array.isArray(state.evidence) ||
      !Array.isArray(state.acceptanceCriteria) || !isObject(state.artifacts) || !isObject(state.stageRecords)) {
      throw new WorkflowError('INVALID_STATE', `State for ${requirementId} is incompatible with this project or workflow schema.`);
    }
    return state;
  }

  async #change(requirementId, action, authority, change) {
    requireId(requirementId);
    if (this.#authorizeWrite && await this.#authorizeWrite({ ...this.#project, requirementId, action, authority }) !== true) {
      throw new WorkflowError('FORBIDDEN', `Project write authorization is required for ${action}.`);
    }
    await this.#config();
    const creating = action === 'create';
    const requirements = await this.#requirements(creating);
    const requirementDir = requirements && await directory(requirements, requirementId, { create: creating });
    if (!requirementDir) throw new WorkflowError('REQUIREMENT_NOT_FOUND', `No workflow exists for ${requirementId}.`);
    return withWriteLock(requirementDir, async () => {
      const config = await this.#config();
      const current = await this.#read(requirementDir, requirementId);
      if (creating && current) throw new WorkflowError('REQUIREMENT_EXISTS', `A workflow for ${requirementId} already exists.`);
      if (!creating && !current) throw new WorkflowError('REQUIREMENT_NOT_FOUND', `No workflow exists for ${requirementId}.`);
      if (action === 'repairAudit') {
        await syncAudit(requirementDir, current.history);
        return current;
      }
      const { state, result = undefined } = await change(current, config, requirementDir);
      await writeState(requirementDir, state);
      try {
        await syncAudit(requirementDir, state.history);
      } catch (error) {
        throw new WorkflowError('AUDIT_PENDING', `Workflow saved at revision ${state.revision}. Repair the audit projection before exporting it.`, {
          revision: state.revision, cause: error.code ?? error.message,
        });
      }
      return result ?? state;
    });
  }

  async create({ requirementId, title }) {
    const displayTitle = textField(title, 'requirement title', 240);
    return this.#change(requirementId, 'create', undefined, async () => {
      const state = {
        schemaVersion: SCHEMA_VERSION, projectId: this.#project.projectId, requirementId, title: displayTitle,
        stage: 'requirement', stageRevision: 1, status: 'idle', revision: 1, deliveryMode: 'plan-only', deliveryResult: null,
        artifacts: {}, sourceRevision: null, blocker: null, pauseReason: null, acceptanceCriteria: [], stageRecords: {},
        evidence: [], dispatches: [], history: [], createdAt: null, updatedAt: null,
      };
      state.createdAt = auditEvent(state, 'create', null).at;
      return { state };
    });
  }

  async get(requirementId) {
    requireId(requirementId);
    await this.#config();
    const requirements = await this.#requirements();
    const state = await this.#read(requirements && await directory(requirements, requirementId), requirementId);
    if (!state) {
      const { root: projectRoot, projectId } = this.#project;
      throw new WorkflowError('REQUIREMENT_NOT_FOUND',
        `项目 ${projectId}（${projectRoot}）中没有需求 ${requirementId} 的登记记录。若已在另一个仓库登记，请以该仓库根目录打开会话后重试。`,
        { projectRoot, projectId, requirementId });
    }
    return state;
  }

  async list() {
    await this.#config();
    const requirements = await this.#requirements();
    if (!requirements) return [];
    const result = [];
    for (const id of (await readdir(requirements)).filter((id) => ID_PATTERN.test(id)).sort()) {
      const state = await this.#read(await directory(requirements, id), id);
      if (state) result.push(state);
    }
    return result;
  }

  async listDispatches(requirementId) {
    return (await this.get(requirementId)).dispatches;
  }

  async repairAudit(requirementId, authority) {
    requireHuman(authority);
    return this.#change(requirementId, 'repairAudit', authority);
  }

  async sourceRevision() {
    await this.#config();
    return sourceRevision(this.#project.root);
  }

  async submit({ requirementId, expectedRevision, artifacts, evidence }, trustedRole) {
    return this.#change(requirementId, 'submit', trustedRole, async (state, config, requirementDir) => {
      requireRevision(state, expectedRevision);
      requireActive(state);
      requireOwner(state, trustedRole);
      const stage = state.stage;
      const stageIndex = STAGES.indexOf(stage);
      const previous = STAGES.slice(0, stageIndex);
      await verifyAcceptedArtifacts(this.#project.root, state, previous);
      const checked = await validateArtifacts(this.#project.root, state, artifacts);
      const revision = stageIndex >= STAGES.indexOf('implement') ? await sourceRevision(this.#project.root) : null;
      const priorEvidenceStages = previous.filter((name) => Object.hasOwn(STAGE_EVIDENCE, name));
      await verifyAcceptedEvidence(requirementDir, state, config, priorEvidenceStages, revision);
      const verifiedEvidence = await matchingEvidence(requirementDir, state, config, revision, evidence);
      state.revision++;
      const submission = { revision: state.revision, artifacts: checked.paths, artifactHashes: checked.snapshots,
        evidence: verifiedEvidence, sourceRevision: revision };
      state.stageRecords[stage] = submission;
      Object.assign(state.artifacts, checked.paths);
      state.acceptanceCriteria = checked.acceptanceCriteria;
      state.sourceRevision = revision;
      state.stage = STAGES[stageIndex + 1];
      state.stageRevision = state.revision;
      if (state.stage === 'done') {
        state.status = 'completed';
        state.deliveryResult = 'release-ready';
      }
      auditEvent(state, 'submit', trustedRole, { stage, nextStage: state.stage, submission, deliveryResult: state.deliveryResult });
      return { state };
    });
  }

  async transition({ requirementId, expectedRevision, action, reason, targetStage }, trustedRole) {
    if (!['block', 'rework', 'pause', 'resume', 'cancel'].includes(action)) {
      throw new WorkflowError('INVALID_ACTION', 'Use block, rework, pause, resume, or cancel.');
    }
    if (action !== 'block' && action !== 'rework') requireHuman(trustedRole);
    if (targetStage !== undefined && action !== 'rework') throw new WorkflowError('INVALID_ACTION', 'Only rework accepts a target stage.');
    const operatorNotes = { pause: 'Paused by operator.', resume: null, cancel: 'Cancelled by operator.' };
    const note = reason === undefined && Object.hasOwn(operatorNotes, action) ? operatorNotes[action] : textField(reason, 'transition reason', 1000);
    return this.#change(requirementId, action, trustedRole, async (state) => {
      requireRevision(state, expectedRevision);
      if (state.status === 'completed' || state.status === 'cancelled') {
        throw new WorkflowError('WORKFLOW_TERMINAL', `Workflow is ${state.status}. Create a related requirement for additional work.`);
      }
      const stage = state.stage;
      const previousStatus = state.status;
      state.revision++;
      if (action === 'block') {
        requireActive(state);
        requireOwner(state, trustedRole);
        state.status = 'blocked';
        state.blocker = note;
      } else if (action === 'rework') {
        if (state.status === 'paused') throw new WorkflowError('WORKFLOW_INACTIVE', 'Resume this workflow before requesting rework.');
        requireOwner(state, trustedRole);
        if (!REWORK_TARGETS[stage]?.includes(targetStage)) {
          throw new WorkflowError('INVALID_REWORK_TARGET', `From ${stage}, rework can return to: ${REWORK_TARGETS[stage]?.join(', ') || 'no earlier stage'}.`);
        }
        const invalidated = STAGES.slice(STAGES.indexOf(targetStage));
        for (const stageName of invalidated) {
          delete state.stageRecords[stageName];
          for (const key of STAGE_ARTIFACTS[stageName]) delete state.artifacts[key];
        }
        for (const item of state.evidence) {
          if (!item.invalidatedAtRevision && invalidated.includes(item.stage)) item.invalidatedAtRevision = state.revision;
        }
        if (targetStage === 'requirement') state.acceptanceCriteria = [];
        state.sourceRevision = state.stageRecords.implement?.sourceRevision ?? null;
        state.stage = targetStage;
        state.stageRevision = state.revision;
        state.status = 'idle';
        state.blocker = null;
      } else if (action === 'pause') {
        if (state.status === 'paused') throw new WorkflowError('WORKFLOW_INACTIVE', 'Workflow is already paused.');
        state.status = 'paused';
        state.pauseReason = note;
      } else if (action === 'resume') {
        if (state.status !== 'paused' && state.status !== 'blocked') {
          throw new WorkflowError('WORKFLOW_INACTIVE', 'Only a paused or blocked workflow can resume.');
        }
        state.status = 'idle';
        state.blocker = null;
        state.pauseReason = null;
      } else {
        state.status = 'cancelled';
      }
      auditEvent(state, action, trustedRole, { stage, nextStage: state.stage, previousStatus, status: state.status, reason: note });
      return { state };
    });
  }

  // The caller must derive both role and command result from trusted execution.
  // Never expose this method as an agent-writable tool or pass through model data.
  async recordEvidence({ requirementId, expectedRevision, kind, command, exitCode, output, sourceRevision: executedSource, executionId }, trustedRole) {
    if (!COMMAND_KINDS.includes(kind) || !Number.isSafeInteger(exitCode) || exitCode < 0 || exitCode > 255) {
      throw new WorkflowError('INVALID_EVIDENCE', 'Provide an evidence kind (unit, build, or test) and an integer process exit code from 0 to 255.');
    }
    const reference = textField(executionId, 'execution ID', 240);
    if (reference !== executionId) throw new WorkflowError('INVALID_EVIDENCE', 'Execution IDs must not have leading or trailing whitespace.');
    const log = outputRecord(output);
    return this.#change(requirementId, 'recordEvidence', trustedRole, async (state, config, requirementDir) => {
      requireRevision(state, expectedRevision);
      requireActive(state);
      requireOwner(state, trustedRole);
      if (!STAGE_EVIDENCE[state.stage]?.includes(kind)) {
        throw new WorkflowError('EVIDENCE_STAGE', `${kind} evidence is not accepted for ${state.stage}.`);
      }
      allowlistedCommand(config, kind, command);
      if (state.evidence.some((record) => record.executionId === reference)) {
        throw new WorkflowError('DUPLICATE_EXECUTION', `Execution ${reference} has already been recorded for this requirement.`);
      }
      const currentSource = await sourceRevision(this.#project.root);
      if (executedSource !== currentSource) {
        throw new WorkflowError('STALE_SOURCE', 'The trusted execution must be bound to the current source revision. Recompute the fingerprint and rerun the command.');
      }
      const evidenceDir = await directory(requirementDir, 'evidence', { create: true });
      const filename = `${createHash('sha256').update(reference).digest('hex')}.json`;
      state.revision++;
      const event = auditEvent(state, 'recordEvidence', trustedRole, { kind, executionId: reference, exitCode, sourceRevision: currentSource });
      const record = { projectId: state.projectId, requirementId, stage: state.stage, kind, command,
        executionId: reference, exitCode, sourceRevision: currentSource, revision: state.revision, at: event.at,
        log: `evidence/${filename}`, outputBytes: log.outputBytes, outputTruncated: log.outputTruncated, invalidatedAtRevision: null };
      const sealed = `${JSON.stringify({ ...record, output: log.output })}\n`;
      await atomicWrite(path.join(evidenceDir, filename), sealed);
      state.evidence.push({ ...record, logHash: createHash('sha256').update(sealed).digest('hex') });
      return { state };
    });
  }

  async recordDispatch({ requirementId, expectedRevision, stage, role, sessionId, parentSessionId, taskId }) {
    if (!STAGES.includes(stage) || STAGE_OWNERS[stage] !== role || !role) {
      throw new WorkflowError('INVALID_DISPATCH', 'The dispatch role must own its explicit stage.');
    }
    const session = sessionId == null ? null : textField(sessionId, 'session ID', 240);
    const task = taskId == null ? null : textField(taskId, 'task ID', 240);
    const parent = textField(parentSessionId, 'parent session ID', 240);
    if (!session && !task) throw new WorkflowError('INVALID_DISPATCH', 'Record a trusted session ID or task ID.');
    return this.#change(requirementId, 'recordDispatch', 'team', async (state) => {
      requireRevision(state, expectedRevision);
      requireActive(state);
      if (state.stage !== stage) throw new WorkflowError('INVALID_DISPATCH', `Workflow is now at ${state.stage}. Dispatch that stage or reload the workflow.`);
      const duplicate = state.dispatches.find((entry) => entry.revision === expectedRevision && entry.stage === stage &&
        entry.sessionId === session && entry.parentSessionId === parent && entry.taskId === task);
      if (duplicate) return { state, result: duplicate };
      const event = auditEvent(state, 'recordDispatch', 'team', { sessionId: session, parentSessionId: parent, taskId: task, dispatchedRole: role });
      const dispatch = { id: event.id, at: event.at, projectId: state.projectId, requirementId, revision: state.revision,
        stage, role, sessionId: session, parentSessionId: parent, taskId: task };
      state.dispatches.push(dispatch);
      return { state, result: dispatch };
    });
  }
}
