import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
const child = { childSessionId: 'child', parentSessionId: 'parent', mode: 'continuable' };
const snapshot = {
  project: { projectId: 'inventory', root: '/project' },
  requirements: [{
    requirementId: 'R-42', title: 'Track stock', stage: 'test', status: 'blocked', revision: 4,
    deliveryMode: 'plan-only', deliveryResult: null, blocker: { reason: 'Missing QA proof' },
    artifacts: { prd: 'docs/prd.md' },
    sessionLinks: [{ role: 'qa', stage: 'test', sessionId: child.childSessionId, parentSessionId: child.parentSessionId }],
  }],
};

function mount(fetch, address = child) {
  const slots = [];
  const tabs = [];
  const opens = [];
  const disposals = [];
  const effects = [];
  const states = [];
  let cursor = 0;
  let bundle;
  let commands;
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: (callback) => callback,
    useEffect: (effect) => effects.push(effect),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next) => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
    },
  };
  runInNewContext(source, {
    window: { __ModuleLoader__: { load: (definition) => { bundle = definition; } } },
    document: { baseURI: 'https://example.test/mounted/' },
    AbortController, URL, fetch,
  });
  const plugin = bundle.factory((name) => {
    assert.equal(name, 'react');
    return react;
  });
  plugin.apply({
    effect: (effect) => disposals.push(effect()),
    sidebarRightTabs: { register: (definition) => { tabs.push(definition); return () => tabs.pop(); } },
    slots: {
      inject: (name, register) => { assert.equal(name, 'sidebar.right.pane.tab'); return register(); },
      register: (definition, body) => { slots.push({ definition, body }); return () => slots.pop(); },
    },
    sessions: { subagentAddress: () => address },
    uiWorkspace: { openSession: (target) => opens.push(target) },
  });
  const tabController = new AbortController();
  const tab = {
    visible: true, signal: tabController.signal,
    actions: { bindCommands: (value) => { commands = value; return () => { commands = undefined; }; } },
  };
  const { type: Panel, props } = slots[0].body({
    sessionId: 'selected / #',
    useSessions: (select) => select({ byId: { 'selected / #': { cwd: '/project' } } }),
    useTabInfo: () => ({ tab }),
  });
  return {
    bundle, tabs, slots, disposals, opens, tabController,
    render() {
      cursor = 0;
      effects.length = 0;
      return Panel(props);
    },
    effects: () => effects.map((effect) => effect()),
    refresh: () => commands.refresh(),
  };
}

function elements(tree) {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object') return [tree];
  if (typeof tree.type === 'function') return elements(tree.type(tree.props));
  return [tree, ...elements(tree.children)];
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('registers an owned guide and keyed right-sidebar body', () => {
  const panel = mount(() => {});
  assert.equal(panel.bundle.id, '@local/native-engineer');
  assert.equal(panel.tabs[0].kind, 'native-engineer');
  assert.equal(panel.tabs[0].guide[0].title(), 'Native Engineer');
  assert.equal(panel.slots[0].definition.key, panel.tabs[0].id);
  for (const dispose of panel.disposals.reverse()) dispose();
  assert.equal(panel.tabs.length + panel.slots.length, 0);
});

test('uses the selected session beneath the mount and renders Host details and links', async () => {
  let calls = 0;
  const panel = mount(async (url, options) => {
    calls++;
    assert.equal(url.pathname, '/mounted/api/native-engineer/snapshot');
    assert.equal(url.searchParams.get('sessionId'), 'selected / #');
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    const [requirement] = snapshot.requirements;
    return Response.json({ ...snapshot, requirements: [{
      ...requirement, sessionLinks: [...requirement.sessionLinks, ...requirement.sessionLinks],
    }] });
  });
  assert.ok(elements(panel.render()).includes('Reading the Host snapshot…'));
  const cleanup = panel.effects();
  await settle();
  const content = elements(panel.render());
  for (const value of ['Project: inventory', 'R-42 · Track stock', 'test · blocked', 'Revision: 4',
    'Delivery mode: plan-only', 'Delivery result: Pending', 'Blocker: Missing QA proof', 'docs/prd.md']) {
    assert.ok(content.includes(value), value);
  }
  const links = content.filter((node) => node?.type === 'button' && node.children[0] === 'Open session');
  assert.equal(links.length, 1);
  links[0].props.onClick();
  assert.deepEqual(panel.opens, [child]);
  panel.refresh();
  cleanup[1]();
  panel.render();
  const refreshCleanup = panel.effects();
  await settle();
  assert.equal(calls, 2);
  refreshCleanup.forEach((dispose) => dispose());
});

test('keeps unresolved role links as text and reports unavailable or invalid snapshots', async () => {
  for (const [response, expected] of [
    [Response.json(snapshot), child.childSessionId],
    [Response.json({ project: null, requirements: [] }), 'No Native Engineer project is configured for this workspace.'],
    [Response.json({ project: null, requirements: [{}] }), 'The Native Engineer Host returned an invalid snapshot.'],
    [new Response(null, { status: 403 }), 'This session cannot access the Native Engineer Host.'],
  ]) {
    const panel = mount(async () => response, { ...child, parentSessionId: 'mismatch' });
    panel.render();
    const cleanup = panel.effects();
    await settle();
    const content = elements(panel.render());
    assert.ok(content.includes(expected));
    assert.ok(!content.includes('Open session'));
    cleanup.forEach((dispose) => dispose());
  }
});

test('shows the host lookup paths and the instruction for an already registered requirement', async () => {
  const message = '如果需求已在另一个仓库登记，请以该仓库根目录打开 Native Engineer 会话后重试。';
  const checked = ['/project/src/.native-engineer/config.json', '/project/.native-engineer/config.json'];
  const panel = mount(async () => Response.json({
    project: null, requirements: [],
    projectLookup: { code: 'PROJECT_NOT_CONFIGURED', message, checkedConfigPaths: checked },
  }));
  panel.render();
  const cleanup = panel.effects();
  await settle();
  const content = elements(panel.render());
  for (const text of [message, '已检查的配置路径', ...checked]) assert.ok(content.includes(text));
  assert.ok(!content.includes('No requirements in this project.'));
  cleanup.forEach((dispose) => dispose());
});

test('aborts reads with the tab and ignores their late responses', async () => {
  let requestSignal;
  let reply;
  const panel = mount((_url, { signal }) => {
    requestSignal = signal;
    return new Promise((resolve) => { reply = resolve; });
  });
  panel.render();
  const cleanup = panel.effects();
  panel.tabController.abort();
  assert.equal(requestSignal.aborted, true);
  reply(Response.json(snapshot));
  await settle();
  assert.ok(!elements(panel.render()).includes('R-42 · Track stock'));
  cleanup.forEach((dispose) => dispose());
});
