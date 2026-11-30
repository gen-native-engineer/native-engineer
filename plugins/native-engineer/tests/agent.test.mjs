import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { apply } from '../src/agent/index.mjs';
import { createProject, WorkflowStore } from '../src/host/core.mjs';

function teamTools(cwd) {
  const tools = new Map();
  const agent = { session: { header: { id: 'team' } } };
  apply({
    workingDirectory: { get: () => cwd() },
    agentPresets: { composedPreset: () => 'native-engineer' },
    tools: { register: (tool) => tools.set(tool.name, tool), presentAs() {}, guard() {} },
    effect: (register) => register(),
    on() {},
    get: () => assert.fail('A status query or blocked workflow must not look up a dispatch provider'),
  }, { preset: 'native-engineer' });
  const exec = { agent, signal: new AbortController().signal };
  return (name, args) => tools.get(name).execute(args, exec);
}

test('formal tools report the checked project without guessing or registering a requirement', async (t) => {
  const workspace = await mkdtemp(path.join(tmpdir(), 'native-engineer-agent-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const target = path.join(workspace, 'target');
  const other = path.join(workspace, 'other');
  const dataDir = path.join(target, '.native-engineer');
  const configPath = path.join(dataDir, 'config.json');
  const cwd = path.join(target, 'src');
  await mkdir(cwd, { recursive: true });
  await mkdir(other);
  execFileSync('git', ['init', '-q'], { cwd: target });
  execFileSync('git', ['init', '-q'], { cwd: other });

  let directory = cwd;
  const call = teamTools(() => directory);
  const requirementId = '100001';
  const status = (extra = {}) => call('workflow_gate', { action: 'status', requirementId, ...extra });
  const missing = await status();
  assert.equal(missing.code, 'PROJECT_NOT_CONFIGURED');
  assert.deepEqual(missing.details, {
    cwd, projectRoot: target, checkedConfigPaths: [path.join(cwd, '.native-engineer', 'config.json'), configPath],
  });
  assert.ok(missing.message.includes(target));
  assert.match(missing.message, /另一个仓库登记.*仓库根目录打开/);
  assert.equal((await call('role_dispatch', { role: 'product', task: 'Advance', requirementId })).code, missing.code);
  assert.equal((await call('auto_workflow', { request: 'Advance', requirementId })).code, missing.code);

  await mkdir(dataDir);
  await writeFile(configPath, '{"projectId":"target"}');
  const unregistered = await status();
  assert.equal(unregistered.code, 'REQUIREMENT_NOT_FOUND');
  assert.deepEqual(unregistered.details, { projectId: 'target', projectRoot: target, requirementId });
  assert.deepEqual(await readdir(dataDir), ['config.json']);
  const store = new WorkflowStore(await createProject(target));
  await store.create({ requirementId, title: 'Registered requirement' });

  directory = workspace;
  const fromParent = await status();
  assert.equal(fromParent.code, 'PROJECT_NOT_CONFIGURED');
  assert.equal(fromParent.details.projectRoot, null);
  assert.equal(fromParent.details.checkedConfigPaths[0], path.join(workspace, '.native-engineer', 'config.json'));
  assert.ok(!fromParent.details.checkedConfigPaths.includes(configPath));
  directory = other;
  assert.equal((await status()).details.projectRoot, other);
  directory = cwd;
  assert.equal((await status({ projectId: 'other' })).code, 'PROJECT_MISMATCH');
  const found = await status({ projectId: 'target' });
  assert.equal(found.ok, true);
  assert.equal(found.projectRoot, target);
  assert.equal(found.state.stage, 'requirement');
  assert.equal(found.state.revision, 1);
  assert.deepEqual(found.state.dispatches, []);
});
