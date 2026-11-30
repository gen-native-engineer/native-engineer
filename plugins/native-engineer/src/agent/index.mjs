import { randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { STAGES, STAGE_OWNERS, WorkflowError, WorkflowStore } from '../host/core.mjs';
import { createProject, discoverProject, projectNotConfigured } from '../host/core/project.mjs';

const TEAM = 'native-engineer';
export const ROLE_PRESETS = Object.freeze({
  product: 'ne-product', developer: 'ne-developer', qa: 'ne-qa', devops: 'ne-devops',
});
const ARTIFACTS = {
  requirement: ['PRD.md'], design: ['STD.md'],
  implement: ['代码变更', 'unit/build 证据'],
  test: ['test-plan.md', 'test-cases.md', 'test-report.md', 'test 证据'], release: ['release.md'],
};

const text = (description, extra = {}) => ({ type: 'string', description, ...extra });
const enumText = (values, description, required = false) => text(description, { enum: values, ...(required ? { required } : {}) });
const requirementId = (required = true) => text('已有需求编号。', { required });
const projectId = text('配置中的项目 ID，与会话工作目录匹配。');
const revision = { type: 'integer', description: '当前状态 revision，修改操作必填。' };
const requiredText = (description) => text(description, { required: true });
const stringMap = (keys, description) => ({ type: 'object', description, additionalProperties: false,
  properties: Object.fromEntries(keys.map((key) => [key, { type: 'string' }])) });

function tool(name, description, fields, execute) {
  const properties = {};
  const required = [];
  for (const [key, { required: isRequired, ...schema }] of Object.entries(fields)) {
    properties[key] = schema;
    if (isRequired) required.push(key);
  }
  const parameters = { type: 'object', additionalProperties: false, properties, required };
  return {
    name, description, parameters,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args, exec) {
      try {
        exec.signal.throwIfAborted();
        return await execute(args, exec);
      } catch (error) {
        if (error instanceof WorkflowError) {
          return { ok: false, code: error.code, message: error.message, ...(error.details == null ? {} : { details: error.details }) };
        }
        throw error;
      }
    },
  };
}

function requireWorkflow(condition, code, message) {
  if (!condition) throw new WorkflowError(code, message);
}

function within(root, child) {
  const path = relative(root, child);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function trustedRole(ctx, agent, preset) {
  requireWorkflow(agent && ctx.agentPresets.composedPreset(agent.ctx) === preset,
    'UNAUTHORIZED', '仅当前已绑定的 Native Engineer 预设可以调用该操作。');
  const depth = agent.session.header?.delegationDepth ?? 0;
  if (preset === TEAM) {
    requireWorkflow(depth === 0 && !agent.session.header?.parentSession,
      'DISPATCH_DEPTH', '仅顶层 Team 会话支持派发。');
    return 'team';
  }
  return Object.keys(ROLE_PRESETS).find((role) => ROLE_PRESETS[role] === preset);
}

async function environment(ctx, agent, input, { projectRequired = true } = {}) {
  const cwd = ctx.workingDirectory.get(agent.session);
  const lookup = await discoverProject(cwd);
  const { project } = lookup;
  if (!project && (projectRequired || input.projectId || input.requirementId)) {
    throw projectNotConfigured(lookup);
  }
  if (input.projectId && project.projectId !== input.projectId) {
    throw new WorkflowError('PROJECT_MISMATCH',
      `当前会话关联项目 ${project.projectId}（${project.root}），请求的项目为 ${input.projectId}。请以目标仓库根目录打开会话后重试。`,
      { cwd: lookup.cwd, projectRoot: project.root, projectId: project.projectId, requestedProjectId: input.projectId });
  }
  return { cwd, project, store: project ? new WorkflowStore(project) : null };
}

async function writePolicy(ctx, agent, root) {
  const policy = ctx.sandboxPolicy?.resolve({ session: agent.session });
  requireWorkflow(policy && ['workspace-write', 'danger-full-access'].includes(policy.mode),
    'WORKSPACE_READ_ONLY', '当前会话需要宿主工作区写权限才能修改需求。');
  if (policy.mode === 'workspace-write') {
    const allowed = await realpath(policy.workspaceRoot);
    requireWorkflow(within(allowed, root), 'OUTSIDE_WORKSPACE', '项目根超出会话原始可写工作区。');
  }
  return policy;
}

async function evidenceRun(ctx, store, project, role, input, exec) {
  const state = await store.get(input.requirementId);
  requireWorkflow(state.revision === input.expectedRevision, 'STALE_REVISION', 'revision 已变更，请重新查询状态。');
  requireWorkflow(state.status === 'idle' && STAGE_OWNERS[state.stage] === role,
    'WRONG_STAGE', '只有当前处于可推进状态的责任角色可以收集证据。');
  requireWorkflow((state.stage === 'implement' && ['unit', 'build'].includes(input.kind)) ||
    (state.stage === 'test' && input.kind === 'test'), 'WRONG_EVIDENCE_KIND', '当前阶段不接受这种证据。');
  const command = project.config.commands?.[input.kind];
  requireWorkflow(command, 'COMMAND_NOT_CONFIGURED', `项目尚未配置 ${input.kind} 命令。`);
  const policy = await writePolicy(ctx, exec.agent, project.root);
  const shell = ctx.get('shell');
  requireWorkflow(shell?.sandboxMode, 'SHELL_UNAVAILABLE', '需要启用 DSH 的沙箱 Shell 才能生成证据。');
  const before = await store.sourceRevision();
  const executionId = randomUUID();
  const spec = shell.resolve({ command, workdir: project.root, sandboxPolicy: { ...policy, mode: 'read-only' },
    timeoutMs: 120_000, onExpiry: 'kill', stdoutMaxBytes: 16_384, signal: exec.signal });
  exec.signal.throwIfAborted();
  const result = await (await shell.execute(spec)).result();
  exec.signal.throwIfAborted();
  const after = await store.sourceRevision();
  requireWorkflow(before === after, 'SOURCE_CHANGED', '执行期间代码版本发生变化。请重新运行证据命令。');
  const usableExit = Number.isInteger(result.exitCode) && !result.signal && !result.timedOut &&
    !result.aborted && result.sandbox && !result.sandbox.denied && !result.sandbox.runnerFailed;
  // An interrupted or denied execution is never represented as a passing exit.
  const exitCode = usableExit ? result.exitCode : (result.timedOut ? 124 : 125);
  const note = usableExit ? '' : 'DSH 运行未正常退出，证据无效。\n';
  const stdout = result.stdout?.text ?? '';
  const stderr = result.stderr?.text ?? '';
  const output = `${note}${stdout}\n${stderr}`;
  const next = await store.recordEvidence({ ...input, command, exitCode, output, sourceRevision: before, executionId }, role);
  return { ok: exitCode === 0, executionId, kind: input.kind, exitCode, revision: next.revision, sourceRevision: before,
    outputTail: output.slice(-2_000) };
}

async function validateBinding(store, agent, input, role) {
  const header = agent.session.header;
  if (!header?.parentSession && !header?.delegationDepth) return;
  const current = await store.get(input.requirementId);
  const bound = current.dispatches.some((entry) => entry.sessionId === header.id && entry.role === role &&
    entry.parentSessionId === header.parentSession && entry.stage === current.stage && entry.revision >= current.stageRevision);
  requireWorkflow(bound, 'UNBOUND_ROLE', '该子会话没有绑定此需求的当前阶段。');
}

function gate(ctx, preset) {
  return tool('workflow_gate', '查询正式需求状态。阶段责任角色可提交门禁、运行项目证据、报告阻塞或返工。', {
    action: enumText(preset === TEAM ? ['status'] : ['status', 'submit', 'run_evidence', 'block', 'rework'], '阶段操作。', true),
    projectId, requirementId: requirementId(), expectedRevision: revision,
    artifacts: stringMap(['prd', 'std', 'testPlan', 'testCases', 'testReport', 'release'],
      '交付物键到项目相对路径的映射。省略时使用标准路径。'),
    evidence: stringMap(['unit', 'build', 'test'], '证据类型到可信执行 ID 的映射。省略时使用最近的尝试。'),
    kind: enumText(['unit', 'build', 'test'], 'run_evidence 的项目命令类型。'),
    reason: text('block 或 rework 的原因。'),
    targetStage: enumText(STAGES.filter((stage) => stage !== 'done'), 'rework 的目标阶段。'),
  }, async (input, exec) => {
    const role = trustedRole(ctx, exec.agent, preset);
    const { project, store } = await environment(ctx, exec.agent, input);
    if (input.action === 'status') {
      return { ok: true, projectRoot: project.root, state: await store.get(input.requirementId) };
    }
    requireWorkflow(role !== 'team', 'UNAUTHORIZED', 'Team 门禁权限为只读。');
    await writePolicy(ctx, exec.agent, project.root);
    await validateBinding(store, exec.agent, input, role);
    exec.signal.throwIfAborted();
    if (input.action === 'run_evidence') return evidenceRun(ctx, store, project, role, input, exec);
    if (input.action === 'submit') return { ok: true, state: await store.submit(input, role) };
    if (input.action === 'block' || input.action === 'rework') return { ok: true, state: await store.transition(input, role) };
    throw new WorkflowError('INVALID_ACTION', '未知门禁操作。');
  });
}

async function performDispatch(ctx, env, input, exec, state) {
  const preset = ROLE_PRESETS[input.role];
  requireWorkflow(Object.hasOwn(ROLE_PRESETS, input.role), 'ROLE_FORBIDDEN', '仅允许派发给产品、研发、测试和运维。');
  const provider = ctx.get('subagents')?.getProvider('spawn');
  requireWorkflow(provider?.capabilities?.agentPreset && provider.capabilities.depthLimit,
    'PROVIDER_UNAVAILABLE', 'DSH 本地 spawn Provider 缺少独立角色预设或深度限制能力。');
  if (state) {
    await writePolicy(ctx, exec.agent, env.project.root);
    requireWorkflow(state.status === 'idle' && STAGE_OWNERS[state.stage] === input.role,
      'STAGE_UNAVAILABLE', '当前正式阶段不可派发给该角色。');
  }
  const cwd = state ? env.project.root : env.cwd;
  const requirements = state
    ? `绑定项目 ${state.projectId}、需求 ${state.requirementId}、阶段 ${state.stage}。先调用 workflow_gate status，对照最新 revision。交付物默认放在 docs/requirements/${state.requirementId}/。完成后提交门禁，无法继续时报告 blocker 或受控返工。`
    : '这是独立角色任务。除非用户已明确绑定既有需求，否则不要推进正式状态。';
  const outputs = input.expectedOutputs ?? (state ? ARTIFACTS[state.stage] : []);
  const prompt = `${requirements}\n任务：${input.task}\n上下文：${input.context ?? ''}\n预期交付：${outputs.join('、')}`;
  const taskId = randomUUID();
  const childId = randomUUID();
  const parentSessionId = exec.agent.session.header.id;
  const label = `${state?.requirementId ?? 'Role'}-${input.role}：${input.task}`.replace(/\s+/g, ' ').slice(0, 75);
  // Bind before admitting the child so its first tool call can check the persisted mapping.
  if (state) await env.store.recordDispatch({ requirementId: state.requirementId, expectedRevision: state.revision,
    stage: state.stage, role: input.role, sessionId: childId, parentSessionId, taskId });
  exec.signal.throwIfAborted();
  const activation = await ctx.subagents.startActivation({ provider: 'spawn', label, childId, delivery: 'caller',
    signal: exec.signal, request: { parent: exec.agent, agentPreset: preset, cwd, maxDepth: 1,
      prompt: [{ type: 'text', text: prompt }] } });
  const abort = () => { void activation.dispose().catch((error) => ctx.logger.warn(String(error))); };
  exec.signal.addEventListener('abort', abort, { once: true });
  if (exec.signal.aborted) abort();
  try {
    const result = await activation.result;
    const summary = (result.output ?? []).filter((block) => block.type === 'text').map((block) => block.text).join('\n').slice(0, 8_000);
    return { ok: result.stopReason === 'completed', taskId, sessionId: activation.childId, stopReason: result.stopReason, summary };
  } finally {
    exec.signal.removeEventListener('abort', abort);
  }
}

function dispatch(ctx) {
  return tool('role_dispatch', '派发单个岗位任务。提供需求编号时仅派发当前阶段的责任角色。', {
    role: enumText(Object.keys(ROLE_PRESETS), '岗位角色。', true), task: requiredText('要完成的任务。'),
    context: text('项目事实和限制。'), projectId, requirementId: requirementId(false),
    stage: enumText(STAGES.filter((stage) => stage !== 'done'), '绑定的当前阶段。'),
    expectedOutputs: { type: 'array', items: { type: 'string' }, description: '预期交付物。' },
  }, async (input, exec) => {
    trustedRole(ctx, exec.agent, TEAM);
    const env = await environment(ctx, exec.agent, input, { projectRequired: false });
    requireWorkflow(!input.stage || input.requirementId, 'REQUIREMENT_REQUIRED', '指定阶段时必须绑定正式需求。');
    const state = input.requirementId ? await env.store.get(input.requirementId) : null;
    requireWorkflow(!input.stage || input.stage === state?.stage, 'STALE_STAGE', '所选阶段与当前需求状态不一致。');
    return performDispatch(ctx, env, input, exec, state);
  });
}

function pipeline(ctx) {
  return tool('auto_workflow', '从现有需求当前阶段开始按序派发，门禁未推进或达到边界时停止。', {
    request: requiredText('此次流程的目标和约束。'), projectId, requirementId: requirementId(),
    until: enumText(STAGES, '完成该阶段后停止。done 表示完成发布准备。'),
    maxRounds: { type: 'integer', description: '最多派发次数。默认 3，上限 6。', minimum: 1, maximum: 6 },
  }, async (input, exec) => {
    trustedRole(ctx, exec.agent, TEAM);
    const env = await environment(ctx, exec.agent, input);
    const rounds = input.maxRounds ?? 3;
    requireWorkflow(Number.isInteger(rounds) && rounds >= 1 && rounds <= 6, 'ROUND_LIMIT', '轮次必须在 1 到 6 之间。');
    const until = STAGES.indexOf(input.until ?? 'done');
    const executed = [];
    let stopReason = 'round-limit';
    let state = await env.store.get(input.requirementId);
    for (let index = 0; index < rounds; index++) {
      exec.signal.throwIfAborted();
      const stageIndex = STAGES.indexOf(state.stage);
      if (state.stage === 'done' || stageIndex > until) { stopReason = 'stage-boundary'; break; }
      if (state.status !== 'idle') { stopReason = state.status; break; }
      const prior = state;
      const result = await performDispatch(ctx, env, { role: STAGE_OWNERS[state.stage], task: input.request }, exec, state);
      executed.push({ stage: prior.stage, ...result });
      state = await env.store.get(input.requirementId);
      if (!result.ok) { stopReason = result.stopReason; break; }
      if (state.stage === 'done' || STAGES.indexOf(state.stage) > until) { stopReason = 'stage-boundary'; break; }
      if (state.status !== 'idle') { stopReason = state.status; break; }
      if (state.revision <= prior.revision || STAGES.indexOf(state.stage) <= stageIndex) {
        stopReason = state.stage === prior.stage ? 'no-progress' : 'rework';
        break;
      }
    }
    return { ok: stopReason === 'stage-boundary' || stopReason === 'round-limit', executed, state, stopReason };
  });
}

async function canonicalTarget(path) {
  try { return await realpath(path); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const entry = await lstat(path).catch((cause) => {
      if (cause.code !== 'ENOENT') throw cause;
      return null;
    });
    if (entry) throw error;
    const parent = resolve(path, '..');
    if (parent === path) throw error;
    return resolve(await canonicalTarget(parent), relative(parent, path));
  }
}

export const inject = ['tools', 'agentPresets', 'workingDirectory', 'sandboxPolicy', 'subagents'];
export function apply(ctx, { preset }) {
  const isTeam = preset === TEAM;
  if (!isTeam && !Object.values(ROLE_PRESETS).includes(preset)) throw new Error(`Unknown Native Engineer preset: ${preset}`);
  const role = Object.keys(ROLE_PRESETS).find((entry) => ROLE_PRESETS[entry] === preset);
  const allowed = new Set(['read', 'read_image', 'glob', 'grep', 'skill', 'workflow_gate',
    ...(isTeam ? ['role_dispatch', 'auto_workflow'] : ['write', 'edit'])]);
  // A preset's restriction would also hide its own tools from joined Agents.
  // The execution guard keeps the preset tools visible and fences inherited tools.
  ctx.effect(() => ctx.tools.presentAs('native'));
  ctx.effect(() => ctx.tools.guard((exec) => exec.agent && !allowed.has(exec.name)
    ? '此工具未获 Native Engineer 岗位授权。' : undefined));
  ctx.effect(() => ctx.tools.register(gate(ctx, preset)));
  if (isTeam) {
    ctx.effect(() => ctx.tools.register(dispatch(ctx)));
    ctx.effect(() => ctx.tools.register(pipeline(ctx)));
  }
  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!['write', 'edit'].includes(exec.name) || !exec.agent ||
        ctx.agentPresets.composedPreset(exec.agent.ctx) !== preset) return next();
    if (isTeam) return { kind: 'deny', reason: 'Team 仅负责协调，文件修改由岗位角色处理。' };
    const filePath = exec.arguments?.file_path;
    if (typeof filePath !== 'string') return { kind: 'deny', reason: '需要文件路径。' };
    try {
      const cwd = await realpath(ctx.workingDirectory.get(exec.agent.session));
      const project = await createProject(cwd);
      const root = project?.root ?? cwd;
      const requested = resolve(cwd, filePath);
      const target = await canonicalTarget(requested);
      const isAllowed = (path) => within(root, path) && !relative(root, path).split(sep).some((part) =>
        ['.native-engineer', '.git'].includes(part)) &&
        (role === 'developer' || within(resolve(root, 'docs'), path));
      if (!isAllowed(requested) || !isAllowed(target)) {
        return { kind: 'deny', reason: '该角色只能修改项目内获准的文件。流程状态、项目配置和 Git 元数据由 Host 或项目操作者维护。' };
      }
    } catch {
      return { kind: 'deny', reason: '无法检查角色的文件写入范围。' };
    }
    return next();
  });
}
