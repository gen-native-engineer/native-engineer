import { WorkflowError, WorkflowStore } from './core.mjs';
import { discoverProject, projectNotConfigured } from './core/project.mjs';

export const SNAPSHOT_PATH = '/api/native-engineer/snapshot';
const headers = { 'cache-control': 'no-store' };

export async function snapshot(cwd) {
  if (!cwd) return { project: null, requirements: [] };
  const lookup = await discoverProject(cwd);
  const { project } = lookup;
  if (!project) {
    const { code, message, details } = projectNotConfigured(lookup);
    return { project: null, requirements: [], projectLookup: { code, message, ...details } };
  }
  const states = await new WorkflowStore(project).list();
  return {
    project: { projectId: project.projectId, root: project.root },
    requirements: states.map((state) => ({
      requirementId: state.requirementId,
      title: state.title,
      stage: state.stage,
      status: state.status,
      revision: state.revision,
      blocker: state.blocker ? { reason: state.blocker } : null,
      deliveryMode: state.deliveryMode,
      deliveryResult: state.deliveryResult ?? null,
      artifacts: state.artifacts ?? {},
      sessionLinks: state.dispatches.filter(({ sessionId }) => sessionId).map(({ role, sessionId, parentSessionId, stage }) =>
        ({ role, sessionId, parentSessionId, stage })),
    })),
  };
}

export const inject = ['connection', 'sessionQuery'];
export function apply(ctx) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: SNAPSHOT_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const sessionId = new URL(request.url).searchParams.get('sessionId');
      if (!sessionId || !/^[a-z0-9_-]{1,128}$/i.test(sessionId)) {
        return Response.json({ message: '需要有效的会话 ID。' }, { headers, status: 400 });
      }
      let observation;
      try {
        observation = await ctx.sessionQuery.observeSession(sessionId, { signal: request.signal, projectionMode: 'all' });
        const cwd = observation.projections?.values?.workingDirectory ?? observation.header.cwd;
        return Response.json(await snapshot(cwd), { headers });
      } catch (error) {
        const status = error.code === 'SESSION_QUERY_SESSION_NOT_FOUND' || error.code === 'SESSION_QUERY_NOT_FOUND' ? 404 : 503;
        const message = error instanceof WorkflowError ? error.message : '无法读取当前会话的需求看板。';
        return Response.json({ message }, { headers, status });
      } finally {
        observation?.[Symbol.dispose]();
      }
    },
  }));
}
