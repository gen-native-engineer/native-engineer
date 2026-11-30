#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { WorkflowStore } from './host/core.mjs';
import { discoverProject, projectNotConfigured } from './host/core/project.mjs';

const usage = `Native Engineer 项目管理

  native-engineer list [--project <目录>]
  native-engineer status <需求编号> [--project <目录>]
  native-engineer create <需求编号> --title <标题> [--project <目录>]
  native-engineer pause|resume|cancel <需求编号> --revision <整数> [--reason <说明>]
  native-engineer repair-audit <需求编号> [--project <目录>]
`;

async function main() {
  const { values, positionals: [action, requirementId, ...extra] } = parseArgs({ allowPositionals: true, options: {
    project: { type: 'string' }, title: { type: 'string' }, revision: { type: 'string' }, reason: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (!action || values.help) { console.log(usage); return; }
  if (extra.length || !['list', 'status', 'create', 'pause', 'resume', 'cancel', 'repair-audit'].includes(action) ||
      (action === 'list' ? requirementId : !requirementId)) throw new Error(usage);
  const lookup = await discoverProject(values.project ?? process.cwd());
  const { project } = lookup;
  if (!project) throw projectNotConfigured(lookup);
  const store = new WorkflowStore(project);
  let result;
  if (action === 'list') result = await store.list();
  else if (action === 'status') result = await store.get(requirementId);
  else if (action === 'create') result = await store.create({ requirementId, title: values.title });
  else if (action === 'repair-audit') result = await store.repairAudit(requirementId, 'cli');
  else {
    const expectedRevision = Number(values.revision);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new Error('请提供 --revision <当前 revision>。');
    result = await store.transition({ requirementId, expectedRevision, action, reason: values.reason }, 'cli');
  }
  console.log(JSON.stringify(result ?? { ok: true }, null, 2));
}

main().catch((error) => {
  console.error(error.code ? `${error.code}: ${error.message}` : error.message);
  process.exitCode = 1;
});
