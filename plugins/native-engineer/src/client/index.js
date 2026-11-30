// DSH 0.2.1-rc.2 serves this entry directly as a browser module-loader factory.
window.__ModuleLoader__.load({
  id: '@local/native-engineer',
  factory(require) {
    const { createElement: h, useCallback, useEffect, useState } = require('react');
    const KIND = 'native-engineer';
    const TAB_ID = '@local/native-engineer';
    const TAB_SLOT = 'sidebar.right.pane.tab';
    const TITLE = 'Native Engineer';
    const panelStyle = {
      boxSizing: 'border-box', height: '100%', overflow: 'auto', padding: '14px 16px', overflowWrap: 'anywhere',
      fontSize: 'var(--dsh-content-font-size-secondary, 13px)', lineHeight: 1.5,
    };
    const toolbarStyle = { display: 'flex', justifyContent: 'flex-end' };
    const sectionStyle = { marginBlock: 12 };
    const border = '1px solid var(--dsw-alias-border-l3, currentColor)';
    const rowStyle = { borderTop: border, paddingBlock: 10 };
    const buttonStyle = {
      background: 'transparent', border, borderRadius: 'var(--dsw-radius-sm, 4px)',
      color: 'inherit', cursor: 'pointer', font: 'inherit', padding: '2px 8px',
    };
    const linkStyle = { ...buttonStyle, border: 0, padding: 0, textDecoration: 'underline', overflowWrap: 'anywhere' };

    function isObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function isString(value) {
      return typeof value === 'string' && value.length > 0;
    }

    function isRequirement(value) {
      return isObject(value) && [value.requirementId, value.title, value.stage, value.status, value.deliveryMode].every(isString)
        && Number.isSafeInteger(value.revision)
        && (value.deliveryResult == null || isString(value.deliveryResult))
        && (value.blocker === null || (isObject(value.blocker) && isString(value.blocker.reason)))
        && isObject(value.artifacts) && Object.values(value.artifacts).every(isString)
        && Array.isArray(value.sessionLinks) && value.sessionLinks.every((link) => (
          isObject(link) && [link.role, link.sessionId, link.parentSessionId, link.stage].every(isString)
        ));
    }

    function isSnapshot(value) {
      if (!isObject(value) || !Array.isArray(value.requirements)) return false;
      if (value.project === null) {
        const lookup = value.projectLookup;
        return value.requirements.length === 0 && (lookup === undefined || (isObject(lookup)
          && lookup.code === 'PROJECT_NOT_CONFIGURED' && isString(lookup.message)
          && Array.isArray(lookup.checkedConfigPaths) && lookup.checkedConfigPaths.length > 0
          && lookup.checkedConfigPaths.every(isString)));
      }
      return isObject(value.project) && isString(value.project.projectId) && isString(value.project.root)
        && value.requirements.every(isRequirement);
    }

    async function loadSnapshot(sessionId, signal) {
      const url = new URL('api/native-engineer/snapshot', document.baseURI);
      url.searchParams.set('sessionId', sessionId);
      const response = await fetch(url, { mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', signal });
      if (response.status === 401 || response.status === 403) throw new Error('This session cannot access the Native Engineer Host.');
      if (response.status === 404) throw new Error('The Native Engineer Host snapshot or session is unavailable.');
      if (!response.ok) throw new Error(`Could not read the Native Engineer Host snapshot (HTTP ${response.status}).`);
      const snapshot = await response.json().catch(() => null);
      if (!isSnapshot(snapshot)) throw new Error('The Native Engineer Host returned an invalid snapshot.');
      return snapshot;
    }

    function RequirementDetail({ requirement, resolveSession, openSession }) {
      const { requirementId, title, stage, status, revision, blocker, deliveryMode, deliveryResult, artifacts, sessionLinks } = requirement;
      const entries = Object.entries(artifacts);
      const distinctSessions = new Map(sessionLinks.map((link) => [
        JSON.stringify([link.role, link.stage, link.parentSessionId, link.sessionId]), link,
      ]));
      return h('details', { style: rowStyle },
        h('summary', { style: { cursor: 'pointer' } },
          h('strong', null, `${requirementId} · ${title}`),
          h('span', { style: { display: 'block' } }, `${stage} · ${status}`),
        ),
        h('div', { style: sectionStyle },
          h('div', null, `Revision: ${revision}`),
          h('div', null, `Delivery mode: ${deliveryMode}`),
          h('div', null, `Delivery result: ${deliveryResult ?? 'Pending'}`),
          h('div', null, `Blocker: ${blocker?.reason ?? 'None recorded'}`),
        ),
        entries.length > 0 && h('div', { style: sectionStyle },
          h('strong', null, 'Artifacts'),
          h('ul', null, entries.map(([label, path]) => h('li', { key: label }, `${label}: `, h('code', null, path)))),
        ),
        distinctSessions.size > 0 && h('div', { style: sectionStyle },
          h('strong', null, 'Role sessions'),
          h('ul', null, Array.from(distinctSessions, ([key, link]) => {
            const address = resolveSession(link);
            return h('li', { key },
              `${link.role} · ${link.stage}: `,
              address
                ? h('button', {
                  type: 'button', style: linkStyle, title: link.sessionId,
                  onClick: () => openSession(link),
                }, 'Open session')
                : h('code', { title: 'Session navigation is not available' }, link.sessionId),
            );
          })),
        ),
      );
    }

    function SnapshotPanel({ sessionId, cwd, tab, resolveSession, openSession }) {
      const [reload, setReload] = useState(0);
      const [result, setResult] = useState(null);
      const refresh = useCallback(() => setReload((count) => count + 1), []);
      useEffect(() => tab.actions.bindCommands({ refresh }), [tab.actions, refresh]);

      useEffect(() => {
        if (!tab.visible || tab.signal.aborted) return;
        const controller = new AbortController();
        const abort = () => controller.abort();
        tab.signal.addEventListener('abort', abort, { once: true });
        loadSnapshot(sessionId, controller.signal).then(
          (snapshot) => {
            if (!controller.signal.aborted) setResult({ reload, snapshot });
          },
          (error) => {
            if (!controller.signal.aborted) setResult({ reload, error: error.message });
          },
        );
        return () => {
          tab.signal.removeEventListener('abort', abort);
          abort();
        };
      }, [sessionId, tab.visible, tab.signal, reload]);

      const loading = result?.reload !== reload;
      const { snapshot, error } = result ?? {};
      return h('section', { 'aria-label': TITLE, style: panelStyle },
        h('div', { style: toolbarStyle },
          h('button', { type: 'button', onClick: refresh, style: buttonStyle }, 'Refresh'),
        ),
        h('div', { style: sectionStyle },
          cwd && h('div', null, 'Workspace: ', h('code', null, cwd)),
          snapshot?.project && h('div', null,
            `Project: ${snapshot.project.projectId}`, h('div', null, h('code', null, snapshot.project.root)),
          ),
        ),
        loading && h('p', { role: 'status' }, 'Reading the Host snapshot…'),
        error && !loading && h('p', { role: 'alert' }, error),
        !loading && snapshot?.project === null && (snapshot.projectLookup
          ? h('div', { role: 'status' },
            h('p', null, snapshot.projectLookup.message),
            h('details', null,
              h('summary', null, '已检查的配置路径'),
              h('ul', null, snapshot.projectLookup.checkedConfigPaths.map((path) => (
                h('li', { key: path }, h('code', null, path))
              ))),
            ),
          )
          : h('p', null, 'No Native Engineer project is configured for this workspace.')),
        snapshot?.project && snapshot.requirements.length === 0 && h('p', null, 'No requirements in this project.'),
        snapshot?.requirements.map((requirement) => h(RequirementDetail, {
          key: requirement.requirementId, requirement, resolveSession, openSession,
        })),
      );
    }

    function apply(ctx) {
      const resolveSession = (link) => {
        const address = ctx.sessions.subagentAddress(link.sessionId);
        if (address?.childSessionId === link.sessionId && address.parentSessionId === link.parentSessionId) return address;
      };
      const openSession = (link) => {
        const address = resolveSession(link);
        if (address) ctx.uiWorkspace.openSession(address);
      };
      function Body({ sessionId, useSessions, useTabInfo }) {
        // The bound tab supplies sessionId. Observe catalog changes so a role session can become navigable.
        const catalog = useSessions((state) => state);
        const cwd = catalog.byId[sessionId]?.cwd;
        const { tab } = useTabInfo();
        return h(SnapshotPanel, { key: JSON.stringify([sessionId, cwd]), sessionId, cwd, tab, resolveSession, openSession });
      }
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: KIND,
        title: () => TITLE,
        guide: [{ id: KIND, order: 50, title: () => TITLE, description: () => 'Project requirements and delivery status' }],
      }), 'native-engineer: right sidebar tab');
      ctx.effect(() => ctx.slots.inject(TAB_SLOT, () => ctx.slots.register({ name: TAB_SLOT, key: TAB_ID }, Body)),
        'native-engineer: right sidebar tab body');
    }

    return { inject: ['slots', 'sidebarRightTabs', 'sessions', 'uiWorkspace'], apply };
  },
});
