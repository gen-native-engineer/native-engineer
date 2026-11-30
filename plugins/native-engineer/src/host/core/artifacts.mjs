import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { directory, isInside, isObject, readFileBounded, WorkflowError } from './project.mjs';

export const ARTIFACT_DEFAULTS = Object.freeze({
  prd: 'PRD.md', std: 'STD.md', testPlan: 'test-plan.md', testCases: 'test-cases.md',
  testReport: 'test-report.md', release: 'release.md',
});

export const STAGE_ARTIFACTS = Object.freeze({
  requirement: Object.freeze(['prd']), design: Object.freeze(['std']), implement: Object.freeze([]),
  test: Object.freeze(['testPlan', 'testCases', 'testReport']), release: Object.freeze(['release']), done: Object.freeze([]),
});

const HEADINGS = Object.freeze({
  prd: ['scope', 'acceptance', 'risk'], std: ['api', 'data', 'risk'], testPlan: [],
  testCases: ['cases'], testReport: ['executed', 'defects'], release: ['checklist', 'rollback', 'observability'],
});
const MAX_MARKDOWN_BYTES = 256 * 1024;

function contentSections(text) {
  const sections = new Map();
  const active = [];
  const content = [];
  let fence = null;
  let inComment = false;
  for (let line of text.split(/\r?\n/)) {
    if (fence) {
      const close = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}[\\t ]*$`);
      if (close.test(line)) fence = null;
      continue;
    }
    // Hide commented-out examples and headings. Preserve inline text on either side.
    let visible = '';
    while (line) {
      const delimiter = inComment ? '-->' : '<!--';
      const start = line.indexOf(delimiter);
      if (start === -1) {
        if (!inComment) visible += line;
        break;
      }
      if (!inComment) visible += line.slice(0, start);
      inComment = !inComment;
      line = line.slice(start + delimiter.length);
    }
    const opening = visible.match(/^ {0,3}(`{3,}|~{3,})/);
    if (opening) {
      fence = opening[1];
      continue;
    }
    const heading = visible.match(/^ {0,3}(#{1,6})[\t ]+(.+)$/);
    if (heading) {
      const depth = heading[1].length;
      while (active.length && active.at(-1).depth >= depth) active.pop();
      const title = heading[2].trim().replace(/[\t ]+#+$/, '').toLowerCase();
      const section = { depth, lines: [] };
      active.push(section);
      if (!sections.has(title)) sections.set(title, []);
      sections.get(title).push(section.lines);
    } else {
      content.push(visible);
      for (const section of active) section.lines.push(visible);
    }
  }
  return { content: content.join('\n'), sections: new Map([...sections].map(([heading, bodies]) => [heading, bodies.map((lines) => lines.join('\n').trim())])) };
}

function hasContent(text) {
  return text.split(/\r?\n/).some((line) => {
    const content = line.trim().replace(/^[-*+]\s+/, '').trim();
    return /[\p{L}\p{N}]/u.test(content) && !/^(?:N\/?A|none|TBD|TODO|待定)[.!。]?$/i.test(content);
  });
}

function acIds(text) {
  return new Set(text.match(/\bAC-[A-Z0-9]+(?:[-_.][A-Z0-9]+)*\b/gi)?.map((id) => id.toUpperCase()) ?? []);
}

export async function validateArtifacts(root, state, inputs) {
  if (inputs !== undefined && !isObject(inputs)) {
    throw new WorkflowError('INVALID_ARTIFACTS', 'Supply artifacts as an object keyed by the current stage’s artifact names.');
  }
  const allowed = STAGE_ARTIFACTS[state.stage];
  for (const key of Object.keys(inputs ?? {})) {
    if (!allowed.includes(key)) throw new WorkflowError('INVALID_ARTIFACTS', `${state.stage} cannot submit artifact ${key}.`);
  }
  if (!allowed.length) return { paths: {}, snapshots: {}, acceptanceCriteria: state.acceptanceCriteria };

  const docs = await directory(root, 'docs');
  const requirements = docs && await directory(docs, 'requirements');
  const scope = requirements && await directory(requirements, state.requirementId);
  if (!scope) throw new WorkflowError('MISSING_ARTIFACT', `Create the required Markdown artifacts under docs/requirements/${state.requirementId}/.`);
  const paths = {};
  const snapshots = {};
  const physicalPaths = new Set();
  let acceptanceCriteria = state.acceptanceCriteria;

  for (const key of allowed) {
    const relative = Object.hasOwn(inputs ?? {}, key) ? inputs[key] : `docs/requirements/${state.requirementId}/${ARTIFACT_DEFAULTS[key]}`;
    if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\') || /[\u0000-\u001f]/.test(relative) ||
      relative.split('/').some((segment) => segment === '..' || segment === '.' || segment === '') || !/\.md$/i.test(relative)) {
      throw new WorkflowError('INVALID_ARTIFACT_PATH', `Use a project-relative Markdown path for ${key} under docs/requirements/${state.requirementId}/.`);
    }
    const file = path.join(root, relative);
    if (!isInside(scope, file)) throw new WorkflowError('INVALID_ARTIFACT_PATH', `${relative} is outside this requirement’s document directory.`);
    let physical;
    try {
      physical = await realpath(file);
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw new WorkflowError('MISSING_ARTIFACT', `Write ${key} to ${relative}.`);
      throw error;
    }
    if (!isInside(scope, physical) || !/\.md$/i.test(physical) || physicalPaths.has(physical)) {
      throw new WorkflowError('UNSAFE_PATH', `Use a distinct Markdown file within this requirement for ${relative}.`);
    }
    physicalPaths.add(physical);
    const text = await readFileBounded(physical, MAX_MARKDOWN_BYTES, { label: relative });
    const { content, sections } = contentSections(text);
    if (text.includes('\u0000') || !hasContent(content)) {
      throw new WorkflowError('EMPTY_ARTIFACT', `Add substantive content to ${relative}.`);
    }
    for (const heading of HEADINGS[key]) {
      const contents = sections.get(heading);
      if (contents?.length !== 1 || !hasContent(contents[0])) {
        throw new WorkflowError('ARTIFACT_SECTION', `Add one nonempty "${heading}" Markdown heading and section to ${relative}.`);
      }
    }
    if (key === 'prd') {
      acceptanceCriteria = [...acIds(sections.get('acceptance')[0])].sort();
      if (!acceptanceCriteria.length) throw new WorkflowError('MISSING_AC', `Define at least one AC identifier, such as AC-1, in the acceptance section of ${relative}.`);
    }
    if (key === 'std' || key === 'testCases') {
      const visible = key === 'std' ? [...sections.values()].flat().join('\n') : sections.get('cases')[0];
      const references = acIds(visible);
      const missing = acceptanceCriteria.filter((id) => !references.has(id));
      const unknown = [...references].filter((id) => !acceptanceCriteria.includes(id));
      if (missing.length || unknown.length) {
        throw new WorkflowError('AC_COVERAGE', `Use the current PRD’s acceptance criteria in ${relative}.`, { missing, unknown });
      }
    }
    paths[key] = relative;
    snapshots[key] = createHash('sha256').update(text).digest('hex');
  }
  return { paths, snapshots, acceptanceCriteria };
}

export async function verifyAcceptedArtifacts(root, state, stages) {
  if (!stages.length) return;
  for (const stage of stages) {
    const record = state.stageRecords[stage];
    if (!record) throw new WorkflowError('PREREQUISITE', `Complete ${stage} before ${state.stage}.`);
    if (!STAGE_ARTIFACTS[stage].length) continue;
    const checked = await validateArtifacts(root, { ...state, stage }, record.artifacts);
    if (Object.entries(record.artifactHashes).some(([key, hash]) => checked.snapshots[key] !== hash)) {
      throw new WorkflowError('STALE_ARTIFACT', `A previously accepted ${stage} artifact changed. Restore it or return the workflow to ${stage} for review.`);
    }
  }
}
