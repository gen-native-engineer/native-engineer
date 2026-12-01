import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { realpathSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createProject, WorkflowStore } from '../src/host/core.mjs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Use a disposable profile so this test can exercise removal safely.
const bin = realpathSync(process.argv[2]);
const bundlePath = fileURLToPath(new URL('../', import.meta.url));
process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'native-engineer-dsh-'));
process.env.DSH_TELEMETRY_DISABLED = '1';
execFileSync(bin, ['plugin', '--profile', 'web', 'add', `link:${bundlePath}`], { stdio: 'inherit' });
const require = createRequire(bin);
const { loadLayeredEnv } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')));
const { runProfile } = await import(new URL('./profile-boot.js', pathToFileURL(bin)));
const { ctx } = await runProfile({ environment: loadLayeredEnv('dsh'), profile: 'web', patchFiles: [], args: ['--no-open', '--port', '0'] });
try {
  const expected = ['native-engineer', 'ne-product', 'ne-developer', 'ne-qa', 'ne-devops'];
  const { LlmAdapter } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-llm')));
  class SmokeModel extends LlmAdapter {
    async *stream() {
      const text = 'Native Engineer smoke output';
      yield { type: 'block-start', index: 0, blockType: 'text' };
      yield { type: 'text-delta', index: 0, text };
      yield { type: 'block-end', index: 0, block: { type: 'text', text } };
      yield { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } };
      yield { type: 'finish', reason: { kind: 'stop' } };
    }
  }
  ctx.llm.registerAdapter(['ne-fixture'], new SmokeModel());
  const roster = await ctx.agentPresets.list();
  console.log(JSON.stringify(roster.filter((item) => expected.includes(item.id))));
  for (const id of expected) assert(roster.find((item) => item.id === id && !item.broken), `Missing/broken ${id}`);
  assert.equal(ctx.agentPresets.defaultId, 'native-engineer');
  assert.equal(ctx.subagents.getProvider('spawn').capabilities.agentPreset, true);
  const url = `http://127.0.0.1:${ctx.webServer.port}`;
  console.log('Test URL', url);
  const path = `${url}/api/native-engineer/snapshot`;
  assert.equal((await fetch(path)).status, 401);
  const signed = await fetch(ctx.connection.authenticatedUrl(url), { redirect: 'manual' });
  const cookie = signed.headers.getSetCookie()[0].split(';')[0];
  const response = await fetch(path, { headers: { cookie } });
  console.log('Authenticated snapshot route status:', response.status);
  assert.equal(response.status, 400);
  const project = `${process.env.DSH_HOME}/fixture-${randomUUID()}`;
  const unconfiguredCwd = `${project}-unconfigured/src`;
  const unconfiguredRoot = `${project}-unconfigured`;
  mkdirSync(unconfiguredCwd, { recursive: true });
  execFileSync('git', ['init', '--quiet'], { cwd: unconfiguredRoot });
  const unconfiguredSessionId = randomUUID();
  const unconfigured = await ctx.agents.create({
    sessionId: unconfiguredSessionId,
    meta: { cwd: unconfiguredCwd, agentPreset: 'native-engineer' },
    agentOptions: { provider: 'ne-fixture', model: 'fixture' },
    setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, 'native-engineer'); },
  });
  try {
    const response = await fetch(`${path}?sessionId=${unconfiguredSessionId}`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.project, null);
    const gate = await ctx.tools.execute({
      callId: randomUUID(), name: 'workflow_gate', agent: unconfigured.agent,
      arguments: { action: 'status', requirementId: '100001' }, signal: new AbortController().signal,
    });
    assert.equal(gate.value?.code, 'PROJECT_NOT_CONFIGURED');
    assert.deepEqual(gate.value?.details, {
      cwd: unconfiguredCwd, projectRoot: unconfiguredRoot,
      checkedConfigPaths: [unconfiguredCwd, unconfiguredRoot].map((dir) => join(dir, '.native-engineer', 'config.json')),
    });
    assert.deepEqual(data.projectLookup, { code: gate.value.code, message: gate.value.message, ...gate.value.details });
  } finally {
    await unconfigured.dispose();
  }
  mkdirSync(`${project}/.native-engineer`, { recursive: true });
  writeFileSync(`${project}/.native-engineer/config.json`, JSON.stringify({ projectId: 'profile-fixture', commands: { unit: 'node --test unit.test.mjs', build: 'node --check unit.test.mjs', test: 'node --test unit.test.mjs' } }));
  execFileSync('git', ['init', '--quiet'], { cwd: project });
  writeFileSync(`${project}/unit.test.mjs`, "import assert from 'node:assert/strict';\nassert.equal(1 + 1, 2);\n");
  const docs = `${project}/docs/requirements/REQ-1`;
  mkdirSync(docs, { recursive: true });
  for (const [name, body] of Object.entries({
    'PRD.md': '## scope\nLocal test\n## acceptance\n- AC-1 A valid calculation\n## risk\nInputs\n',
    'STD.md': '## api\nAC-1 through entrypoint\n## data\nNumber\n## risk\nInput types\n',
    'test-plan.md': '# Plan\nTest representative calculation\n',
    'test-cases.md': '## cases\n- AC-1 normal input\n',
    'test-report.md': '## executed\nAC-1 passed\n## defects\nNo defects observed in the verified cases.\n',
    'release.md': '## checklist\nConfirm revision\n## rollback\nRestore last release\n## observability\nRun health check\n',
  })) writeFileSync(`${docs}/${name}`, body);
  const store = new WorkflowStore(await createProject(project));
  await store.create({ requirementId: 'REQ-1', title: 'Fixture' });
  for (const id of expected) {
    const sessionId = randomUUID();
    const handle = await ctx.agents.create({ sessionId, meta: { cwd: project, agentPreset: id }, agentOptions: { provider: 'ne-fixture', model: 'fixture' }, setup: async agentCtx => { await ctx.agentPresets.mount(agentCtx, id); } });
    try {
      const toolNames = ctx.tools.schemas(handle.agent).map((t) => t.name);
      const skills = (await ctx.skills.list({ scope: handle.agent, cwd: project })).map((skill) => skill.name);
      console.log(id, toolNames, skills);
      assert(toolNames.includes('workflow_gate'));
      assert.equal(toolNames.includes('role_dispatch'), id === 'native-engineer');
      assert.equal(toolNames.includes('bash'), false);
      assert.equal(skills.includes('ne-pipeline'), id === 'native-engineer');
      for (const name of ['requirement-discovery', 'product-solution', 'interaction-design', 'prototype-design', 'prd-generation']) {
        assert.equal(skills.includes(name), id === 'ne-product', `${id}: ${name}`);
      }
      const persisted = await fetch(`${path}?sessionId=${sessionId}`, { headers: { cookie } });
      assert.equal(persisted.status, 200);
      assert.equal((await persisted.json()).requirements[0].requirementId, 'REQ-1');
      const gateResult = await ctx.tools.execute({ callId: randomUUID(), name: 'workflow_gate', agent: handle.agent, arguments: { action: 'status', requirementId: 'REQ-1' }, signal: new AbortController().signal });
      assert.equal(gateResult.value?.state.requirementId, 'REQ-1', JSON.stringify(gateResult));
      const act = async (name, args) => ctx.tools.execute({ callId: randomUUID(), name, agent: handle.agent, arguments: args, signal: new AbortController().signal });
      if (id !== 'native-engineer') {
        const denied = await act('write', { file_path: '.native-engineer/config.json', content: '{}' });
        assert.equal(denied.isError, true);
      }
      if (id === 'native-engineer') {
        const forbidden = await act('workflow_gate', { action: 'submit', requirementId: 'REQ-1', expectedRevision: 1 });
        assert.equal(forbidden.value?.ok, false);
        handle.agent.session.append('sandbox/mode', { mode: 'workspace-write' });
        for (const role of ['product', 'developer', 'qa', 'devops']) {
          const dispatched = await act('role_dispatch', { role, task: 'Fixture task' });
          assert.equal(dispatched.value?.stopReason, 'completed', JSON.stringify(dispatched));
          assert.match(dispatched.value.summary, /Native Engineer smoke output/);
        }
        const bound = await act('auto_workflow', { request: 'Fixture task', requirementId: 'REQ-1' });
        assert.equal(bound.value?.stopReason, 'no-progress', JSON.stringify(bound));
        assert.equal((await store.get('REQ-1')).dispatches.length, 1);
        continue;
      }
      ctx.sandboxPolicy.resolve({ session: handle.agent.session });
      handle.agent.session.append('sandbox/mode', { mode: 'workspace-write' });
      const advance = async (action, extras = {}) => {
        const state = await store.get('REQ-1');
        const result = await act('workflow_gate', { action, requirementId: 'REQ-1', expectedRevision: state.revision, ...extras });
        assert.equal(result.value?.ok, true, JSON.stringify(result));
        return result.value;
      };
      if (id === 'ne-developer') {
        await advance('submit');
        for (const kind of ['unit', 'build']) await advance('run_evidence', { kind });
      }
      if (id === 'ne-qa') await advance('run_evidence', { kind: 'test' });
      await advance('submit');
    } finally { await handle.dispose(); }
  }
  const bundle = (await ctx.pluginManager.listBundles()).find((item) => item.name === '@local/native-engineer');
  console.log('Bundle metadata:', bundle?.meta?.title, bundle?.rows.length);
  assert(bundle?.meta?.icon?.startsWith('data:image/svg+xml'));
  const html = await (await fetch(url, { headers: { cookie } })).text();
  assert(html.includes('@local/native-engineer'), 'browser boot roster lacks client entry');
  assert.equal((await store.get('REQ-1')).deliveryResult, 'release-ready');
  for (const enabled of [false, true]) {
    const selection = await ctx.pluginManager.setBundleEnabled('@local/native-engineer', enabled);
    assert.equal(selection.application, 'applied', JSON.stringify(selection));
  }
  const removed = await ctx.pluginManager.removeBundle('@local/native-engineer');
  assert.equal(removed.application, 'applied', JSON.stringify(removed));
  assert.equal((await store.get('REQ-1')).deliveryResult, 'release-ready');
  console.log('Verified dispatch, release readiness, and data preservation after removal.');
} finally {
  await ctx.fiber.dispose();
}
