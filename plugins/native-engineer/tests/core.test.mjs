import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createProject, STAGES, STAGE_OWNERS, WorkflowError, WorkflowStore } from '../src/host/core.mjs';
import { snapshot } from '../src/host/index.mjs';

const commands = { unit: 'project-unit-command', build: 'project-build-command', test: 'project-test-command' };
const docs = {
  'PRD.md': '# Feature\n\n## Scope\nOne behavior.\n\n## Acceptance\n- AC-1 Render an icon.\n- AC-2 Preserve footer.\n\n## Risk\nLegacy clients.\n',
  'STD.md': '# Design\n\n## API\nUse endpoint for AC-1.\n\n## Data\nNot applicable: AC-2 only updates presentation.\n\n## Risk\nCache staleness.\n',
  'test-plan.md': '# Test Plan\n\nExercise both supported themes.\n',
  'test-cases.md': '# Test Cases\n\n## Cases\n- AC-1 Try a light theme.\n- AC-2 Verify the footer.\n',
  'test-report.md': '# Test Report\n\n## Executed\nAll theme cases ran.\n\n## Defects\nNo issues found.\n',
  'release.md': '# Release\n\n## Checklist\nReview the build.\n\n## Rollback\nRestore the previous package.\n\n## Observability\nInspect errors after rollout.\n',
};

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });

function withCode(code) {
  return (error) => error instanceof WorkflowError && error.code === code;
}

async function fixture(t, projectId = 'fixture') {
  const root = await mkdtemp(path.join(os.tmpdir(), 'native-engineer-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return {
    root,
    async configure(options = {}) {
      await mkdir(path.join(root, '.native-engineer'), { recursive: true });
      await writeFile(path.join(root, '.native-engineer', 'config.json'), JSON.stringify({ projectId, commands, ...options }));
      return createProject(root);
    },
    async gitProject() {
      git(root, 'init', '-q');
      await mkdir(path.join(root, 'src'));
      await writeFile(path.join(root, 'src', 'code.js'), 'export const value = 1;\n');
      await writeFile(path.join(root, '.gitignore'), '*.ignored\n');
      git(root, 'add', '--', 'src/code.js', '.gitignore');
    },
    statePath(id, ...suffix) {
      return path.join(root, '.native-engineer', 'requirements', id, ...suffix);
    },
    async document(id, name, body = docs[name]) {
      const dir = path.join(root, 'docs', 'requirements', id);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, name), body);
    },
  };
}

function submit(store, state, extra = {}, role = STAGE_OWNERS[state.stage]) {
  return store.submit({ requirementId: state.requirementId, expectedRevision: state.revision, ...extra }, role);
}

function transition(store, state, action, role, extra = {}) {
  return store.transition({ requirementId: state.requirementId, expectedRevision: state.revision, action, ...extra }, role);
}

async function evidence(store, state, kind, executionId, options = {}, role = STAGE_OWNERS[state.stage]) {
  return store.recordEvidence({ requirementId: state.requirementId, expectedRevision: state.revision, kind,
    command: commands[kind], exitCode: 0, output: '', sourceRevision: await store.sourceRevision(), executionId, ...options }, role);
}

async function throughDesign(t, id = 'REQ-1') {
  const project = await fixture(t);
  await project.gitProject();
  const store = new WorkflowStore(await project.configure());
  let state = await store.create({ requirementId: id, title: 'Display icon' });
  for (const file of Object.keys(docs)) await project.document(id, file);
  state = await submit(store, state);
  state = await submit(store, state);
  return { project, store, state };
}

async function submitImplementation(store, state, suffix = '') {
  state = await evidence(store, state, 'unit', `unit${suffix}`);
  state = await evidence(store, state, 'build', `build${suffix}`);
  return submit(store, state);
}

test('lookup is opt-in, isolates project roots, and refuses an unsupported delivery mode', async (t) => {
  const first = await fixture(t, 'same-id');
  const second = await fixture(t, 'same-id');
  assert.equal(await createProject(first.root), null);
  const firstProject = await first.configure();
  const secondProject = await second.configure();
  await mkdir(path.join(first.root, 'child'));
  assert.deepEqual(await createProject(path.join(first.root, 'child')), firstProject);
  const one = new WorkflowStore(firstProject);
  const two = new WorkflowStore(secondProject);
  assert.deepEqual(await one.list(), []);
  await one.create({ requirementId: '42', title: 'First requirement' });
  await two.create({ requirementId: '42', title: 'Second project' });
  await one.create({ requirementId: 'other', title: 'Second requirement' });
  assert.deepEqual((await one.list()).map((state) => state.title), ['First requirement', 'Second requirement']);
  assert.equal((await two.get('42')).title, 'Second project');
  await assert.rejects(two.get('other'), withCode('REQUIREMENT_NOT_FOUND'));
  await assert.rejects(one.create({ requirementId: '../42', title: 'Unsafe' }), withCode('INVALID_REQUIREMENT_ID'));
  await assert.rejects(second.configure({ deliveryMode: 'deploy' }), withCode('UNSUPPORTED_MODE'));
});

test('snapshot reports where lookup stops without reading other repositories', async (t) => {
  const workspace = await fixture(t, 'outer');
  const root = path.join(workspace.root, 'target');
  const cwd = path.join(root, 'src');
  const configPath = (directory) => path.join(directory, '.native-engineer', 'config.json');
  await mkdir(cwd, { recursive: true });
  git(root, 'init', '-q');
  await workspace.configure();

  const unconfigured = await snapshot(cwd);
  assert.equal(unconfigured.project, null);
  assert.deepEqual(unconfigured.requirements, []);
  assert.deepEqual(unconfigured.projectLookup.checkedConfigPaths, [configPath(cwd), configPath(root)]);
  assert.equal(unconfigured.projectLookup.projectRoot, root);
  assert.match(unconfigured.projectLookup.message, /另一个仓库登记/);

  await mkdir(path.dirname(configPath(root)));
  await writeFile(configPath(root), '{"projectId":"target"}');
  const store = new WorkflowStore(await createProject(cwd));
  await store.create({ requirementId: '100001', title: 'Registered request' });
  const configured = await snapshot(cwd);
  assert.deepEqual(configured.project, { projectId: 'target', root });
  assert.equal(configured.requirements[0].requirementId, '100001');
  assert.deepEqual((await snapshot(workspace.root)).requirements, []);
});

test('competing stores honor one revision and only the trusted stage owner can submit', async (t) => {
  const fixtureProject = await fixture(t);
  const project = await fixtureProject.configure();
  const store = new WorkflowStore(project);
  const other = new WorkflowStore(project);
  const [winner, loser] = (await Promise.allSettled([store, other].map((writer) => writer.create({ requirementId: 'r', title: 'Shared' }))))
    .sort((a, b) => a.status.localeCompare(b.status));
  assert.equal(winner.status, 'fulfilled');
  assert.equal(loser.reason.code, 'REQUIREMENT_EXISTS');
  const state = winner.value;
  assert.equal(state.revision, 1);
  await fixtureProject.document('r', 'PRD.md');
  await assert.rejects(submit(store, state, {}, 'team'), withCode('FORBIDDEN'));
  const submissions = await Promise.allSettled([submit(store, state), submit(other, state)]);
  assert.equal(submissions.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(submissions.find((result) => result.status === 'rejected').reason.code, 'REVISION_CONFLICT');
  assert.equal((await store.get('r')).revision, 2);
  const readOnly = new WorkflowStore(project, { authorizeWrite: () => false });
  assert.equal((await readOnly.get('r')).stage, 'design');
  await assert.rejects(readOnly.create({ requirementId: 'b', title: 'Write attempt' }), withCode('FORBIDDEN'));
});

test('document paths stay in scope and headings and acceptance criteria are validated', async (t) => {
  const project = await fixture(t);
  const store = new WorkflowStore(await project.configure());
  let state = await store.create({ requirementId: 'spec', title: 'Scope checks' });
  await project.document('different', 'PRD.md');
  await project.document('spec', 'oversized.md', 'x'.repeat(256 * 1024 + 1));
  await symlink('../different/PRD.md', path.join(project.root, 'docs', 'requirements', 'spec', 'PRD.md'));
  await assert.rejects(submit(store, state, { artifacts: { prd: 'docs/requirements/different/PRD.md' } }), withCode('INVALID_ARTIFACT_PATH'));
  await assert.rejects(submit(store, state), withCode('UNSAFE_PATH'));
  await assert.rejects(submit(store, state, { artifacts: { prd: 'docs/requirements/spec/oversized.md' } }), withCode('FILE_TOO_LARGE'));
  await project.document('spec', 'requirements.md', docs['PRD.md'].replace('## Scope\nOne behavior.', '<!--\n## Scope\nHidden.\n-->'));
  const artifacts = { prd: 'docs/requirements/spec/requirements.md' };
  await assert.rejects(submit(store, state, { artifacts }), withCode('ARTIFACT_SECTION'));
  await project.document('spec', 'requirements.md', docs['PRD.md'].replace('## Acceptance\n- AC-1 Render an icon.\n- AC-2 Preserve footer.', '## Acceptance\nDescribe the behavior.\n\n## Examples\nAC-3'));
  await assert.rejects(submit(store, state, { artifacts }), withCode('MISSING_AC'));
  await project.document('spec', 'requirements.md', docs['PRD.md']);
  state = await submit(store, state, { artifacts });
  assert.deepEqual(state.acceptanceCriteria, ['AC-1', 'AC-2']);
  await project.document('spec', 'STD.md', docs['STD.md'].replace('AC-2', 'AC-22'));
  await assert.rejects(submit(store, state), (error) => {
    assert.equal(error.code, 'AC_COVERAGE');
    assert.deepEqual(error.details, { missing: ['AC-2'], unknown: ['AC-22'] });
    return true;
  });
  await project.document('spec', 'STD.md');
  await project.document('spec', 'requirements.md', docs['PRD.md'].replace('Legacy clients.', 'Additional risk.'));
  await assert.rejects(submit(store, state), withCode('STALE_ARTIFACT'));
});

test('workflow controls require trusted roles and preserve explicit dispatch and recoverable audit', async (t) => {
  const project = await fixture(t);
  const store = new WorkflowStore(await project.configure());
  let state = await store.create({ requirementId: 'one', title: 'Audited' });
  const references = { requirementId: 'one', expectedRevision: 1, stage: 'requirement', role: 'product',
    sessionId: 'child-a', parentSessionId: 'parent-a', taskId: 'task-a' };
  const dispatch = await store.recordDispatch(references);
  assert.deepEqual(await store.recordDispatch(references), dispatch);
  assert.deepEqual(await store.listDispatches('one'), [dispatch]);
  assert.equal((await store.get('one')).revision, 1);
  assert.equal(dispatch.requirementId, 'one');
  await assert.rejects(store.recordDispatch({ ...references, expectedRevision: 5 }), withCode('REVISION_CONFLICT'));
  await assert.rejects(transition(store, state, 'block', 'team', { reason: 'Unclear scope' }), withCode('FORBIDDEN'));
  state = await transition(store, state, 'block', 'product', { reason: 'Unclear scope' });
  assert.equal(state.blocker, 'Unclear scope');
  await assert.rejects(submit(store, state), withCode('WORKFLOW_INACTIVE'));
  await assert.rejects(transition(store, state, 'resume', 'product'), withCode('FORBIDDEN'));
  state = await transition(store, state, 'pause', 'cli');
  assert.equal(state.status, 'paused');
  await assert.rejects(store.recordDispatch({ ...references, expectedRevision: state.revision }), withCode('WORKFLOW_INACTIVE'));
  state = await transition(store, state, 'resume', 'human');
  assert.equal(state.blocker, null);
  assert.equal(state.status, 'idle');
  const audit = project.statePath('one', 'audit.jsonl');
  await writeFile(audit, '{torn\n');
  assert.equal((await store.get('one')).revision, state.revision);
  await store.list();
  assert.equal(await readFile(audit, 'utf8'), '{torn\n');
  await assert.rejects(store.repairAudit('one', 'team'), withCode('FORBIDDEN'));
  const repaired = await store.repairAudit('one', 'cli');
  assert.equal(repaired.revision, state.revision);
  assert.deepEqual((await readFile(audit, 'utf8')).trim().split('\n').map(JSON.parse), repaired.history);
  state = await transition(store, state, 'cancel', 'human');
  assert.equal(state.status, 'cancelled');
  await assert.rejects(transition(store, state, 'resume', 'human'), withCode('WORKFLOW_TERMINAL'));
});

test('a failure after saving state is recoverable without repeating a stage transition', async (t) => {
  const project = await fixture(t);
  const store = new WorkflowStore(await project.configure());
  const initial = await store.create({ requirementId: 'audit', title: 'Recovering a committed state' });
  const audit = project.statePath('audit', 'audit.jsonl');
  await rm(audit);
  await mkdir(audit);
  await project.document('audit', 'PRD.md');
  await assert.rejects(submit(store, initial), (error) => {
    assert.equal(error.code, 'AUDIT_PENDING');
    assert.equal(error.details.revision, initial.revision + 1);
    return true;
  });
  const committed = await store.get('audit');
  assert.equal(committed.stage, 'design');
  await assert.rejects(submit(store, initial), withCode('REVISION_CONFLICT'));
  await rm(audit, { recursive: true });
  const repaired = await store.repairAudit('audit', 'cli');
  assert.deepEqual(repaired, committed);
  assert.deepEqual((await readFile(audit, 'utf8')).trim().split('\n').map(JSON.parse), committed.history);
});

test('Git source fingerprints track dirty code, ignore runtime and requirement docs, and avoid filters', async (t) => {
  const project = await fixture(t);
  await project.gitProject();
  const store = new WorkflowStore(await project.configure());
  const baseline = await store.sourceRevision();
  await store.create({ requirementId: 'a', title: 'Runtime changes' });
  await project.document('a', 'PRD.md');
  git(project.root, 'add', '--', 'docs/requirements/a/PRD.md', '.native-engineer/config.json');
  await writeFile(path.join(project.root, 'src', 'output.ignored'), 'Ignored build output\n');
  assert.equal(await store.sourceRevision(), baseline);
  await writeFile(path.join(project.root, 'src', 'new.js'), 'export const other = 3;\n');
  const newFingerprint = await store.sourceRevision();
  assert.notEqual(newFingerprint, baseline);
  await writeFile(path.join(project.root, 'src', 'new.js'), 'export const other = 6;\n');
  assert.notEqual(await store.sourceRevision(), newFingerprint);
  await rm(path.join(project.root, 'src', 'new.js'));
  git(project.root, 'update-index', '--assume-unchanged', 'src/code.js');
  await writeFile(path.join(project.root, 'src', 'code.js'), 'export const value = 2;\n');
  assert.notEqual(await store.sourceRevision(), baseline);
  // A deliberately failing filter and fsmonitor would interrupt ordinary Git
  // status operations. They have no role in this metadata-only source scan.
  git(project.root, 'config', 'filter.demo.clean', 'false');
  git(project.root, 'config', 'filter.demo.required', 'true');
  git(project.root, 'config', 'core.fsmonitor', 'false-command-that-does-not-exist');
  await writeFile(path.join(project.root, '.gitattributes'), '*.js filter=demo\n');
  assert.match(await store.sourceRevision(), /^git-sha256:[a-f0-9]{64}$/);
});

test('trusted evidence uses exact commands, current source, and only the latest execution', async (t) => {
  const { project, store, state: initial } = await throughDesign(t);
  let state = initial;
  await assert.rejects(submit(store, state), withCode('MISSING_EVIDENCE'));
  await assert.rejects(evidence(store, state, 'unit', 'wrong-cmd', { command: `${commands.unit} ` }), withCode('COMMAND_NOT_ALLOWED'));
  await assert.rejects(evidence(store, state, 'unit', 'old-source', { sourceRevision: 'forged' }), withCode('STALE_SOURCE'));
  await assert.rejects(evidence(store, state, 'test', 'wrong-kind'), withCode('EVIDENCE_STAGE'));
  await assert.rejects(evidence(store, state, 'unit', 'wrong-role', {}, 'qa'), withCode('FORBIDDEN'));
  const output = '🙃'.repeat(37000);
  state = await evidence(store, state, 'unit', 'unit-good', { output });
  const record = state.evidence[0];
  assert.equal(record.outputTruncated, true);
  const log = JSON.parse(await readFile(project.statePath('REQ-1', record.log), 'utf8'));
  assert.equal(log.executionId, 'unit-good');
  assert.equal(Buffer.byteLength(log.output), 128 * 1024);
  assert.equal(Object.hasOwn(record, 'output'), false);
  await assert.rejects(evidence(store, state, 'unit', 'unit-good'), withCode('DUPLICATE_EXECUTION'));
  assert.equal(record.revision, initial.revision + 1);
  state = await evidence(store, state, 'build', 'build-good');
  state = await evidence(store, state, 'unit', 'unit-bad', { exitCode: 1, output: 'Failed' });
  await assert.rejects(submit(store, state, { evidence: { unit: 'unit-good' } }), withCode('FAILED_EVIDENCE'));
  state = await evidence(store, state, 'unit', 'unit-next');
  await assert.rejects(submit(store, state, { evidence: { unit: 'unit-good' } }), withCode('INVALID_EVIDENCE_REFERENCE'));
  await project.configure({ commands: { ...commands, build: 'different-build-cmd' } });
  await assert.rejects(submit(store, state), withCode('COMMAND_NOT_ALLOWED'));
  await project.configure();
  await writeFile(path.join(project.root, 'src', 'code.js'), 'export const value = 3;\n');
  await assert.rejects(submit(store, state), withCode('STALE_EVIDENCE'));
  assert.equal((await store.get('REQ-1')).revision, state.revision);
});

test('advancing requires the original bounded evidence logs, including prior stage logs', async (t) => {
  const { project, store, state: initial } = await throughDesign(t);
  let state = await evidence(store, initial, 'unit', 'sealed-unit', { output: 'Original output' });
  state = await evidence(store, state, 'build', 'sealed-build');
  const unitLog = project.statePath('REQ-1', state.evidence[0].log);
  const original = await readFile(unitLog, 'utf8');
  await writeFile(unitLog, original.replace('Original output', 'Changed output'));
  await assert.rejects(submit(store, state), withCode('INVALID_EVIDENCE_LOG'));
  await writeFile(unitLog, original);
  state = await submit(store, state);
  state = await evidence(store, state, 'test', 'sealed-test');
  await rm(unitLog);
  await assert.rejects(submit(store, state), withCode('MISSING_EVIDENCE_LOG'));
  assert.equal((await store.get('REQ-1')).revision, state.revision);
});

test('QA cannot advance changed implementation, rework invalidates evidence, and release completes plan-only', async (t) => {
  const { project, store, state: initial } = await throughDesign(t);
  let state = await submitImplementation(store, initial, '-original');
  assert.equal(state.stage, 'test');
  const acceptedSource = state.sourceRevision;
  state = await evidence(store, state, 'test', 'test-original');
  await writeFile(path.join(project.root, 'src', 'code.js'), 'export const value = 9;\n');
  assert.notEqual(await store.sourceRevision(), acceptedSource);
  state = await evidence(store, state, 'test', 'test-new-source');
  await assert.rejects(submit(store, state), withCode('STALE_SOURCE'));
  await assert.rejects(transition(store, state, 'rework', 'qa', { reason: 'Mismatch', targetStage: 'requirement' }), withCode('INVALID_REWORK_TARGET'));
  state = await transition(store, state, 'rework', 'qa', { reason: 'Mismatch', targetStage: 'implement' });
  assert.equal(state.stage, 'implement');
  assert.equal(state.stageRevision, state.revision);
  assert.ok(state.stageRevision > initial.stageRevision);
  assert.equal(state.artifacts.prd, 'docs/requirements/REQ-1/PRD.md');
  assert.ok(state.evidence.every((record) => record.invalidatedAtRevision === state.revision));
  await assert.rejects(submit(store, state), withCode('MISSING_EVIDENCE'));
  state = await submitImplementation(store, state, '-corrected');
  await project.document('REQ-1', 'test-cases.md', docs['test-cases.md'].replace('AC-2', 'AC-77'));
  state = await evidence(store, state, 'test', 'test-corrected');
  await assert.rejects(submit(store, state), withCode('AC_COVERAGE'));
  await project.document('REQ-1', 'test-cases.md');
  state = await submit(store, state, { evidence: ['test-corrected'] });
  assert.equal(state.stage, 'release');
  await assert.rejects(submit(store, state, {}, 'developer'), withCode('FORBIDDEN'));
  state = await submit(store, state);
  assert.equal(state.stage, STAGES.at(-1));
  assert.equal(state.status, 'completed');
  assert.equal(state.deliveryMode, 'plan-only');
  assert.equal(state.deliveryResult, 'release-ready');
  await assert.rejects(transition(store, state, 'rework', 'devops', { reason: 'Follow-up', targetStage: 'test' }), withCode('WORKFLOW_TERMINAL'));
});
