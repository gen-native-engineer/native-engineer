import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath } from 'node:fs/promises';
import path from 'node:path';

export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const COMMAND_KINDS = Object.freeze(['unit', 'build', 'test']);

export class WorkflowError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'WorkflowError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

// A state directory must be physically below its intended parent. Even an in-project
// symlink could otherwise alias another requirement or project.
export async function directory(parent, name, { create = false } = {}) {
  const full = path.join(parent, name);
  if (create) {
    try {
      await mkdir(full, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  let stat;
  try {
    stat = await lstat(full);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!stat.isDirectory() || await realpath(full) !== full) {
    throw new WorkflowError('UNSAFE_PATH', `Expected a real directory at ${full}.`);
  }
  return full;
}

export async function readFileBounded(file, maxBytes, { label = file, missing = false, encoding = 'utf-8' } = {}) {
  let handle;
  try {
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT' && missing) return null;
    if (error.code === 'ELOOP') throw new WorkflowError('UNSAFE_PATH', `Expected a regular file for ${label}.`);
    throw error;
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink > 1) throw new WorkflowError('UNSAFE_PATH', `Expected a regular file with a single link for ${label}.`);
    if (stat.size > maxBytes) throw new WorkflowError('FILE_TOO_LARGE', `${label} exceeds ${maxBytes} bytes.`);
    const buffer = Buffer.alloc(Math.min(maxBytes + 1, Math.max(stat.size + 1, 4096)));
    let read = 0;
    while (read < buffer.length) {
      const { bytesRead } = await handle.read(buffer, read, buffer.length - read, null);
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    if (read > maxBytes) throw new WorkflowError('FILE_TOO_LARGE', `${label} exceeds ${maxBytes} bytes.`);
    const after = await handle.stat();
    if (read !== stat.size || after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs) {
      throw new WorkflowError('FILE_CHANGED', `${label} changed while being read. Retry with a stable file.`);
    }
    if (!encoding) return buffer.subarray(0, read);
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(buffer.subarray(0, read));
    } catch {
      throw new WorkflowError('INVALID_TEXT', `${label} must be encoded as UTF-8.`);
    }
  } finally {
    await handle.close();
  }
}

export async function readConfig(root) {
  const storage = await directory(root, '.native-engineer');
  if (!storage) return null;
  const filename = path.join(storage, 'config.json');
  const text = await readFileBounded(filename, 64 * 1024, { missing: true });
  if (text === null) return null;
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    throw new WorkflowError('INVALID_CONFIG', `Fix the JSON in ${filename}.`);
  }
  if (!isObject(config) || typeof config.projectId !== 'string' || !ID_PATTERN.test(config.projectId)) {
    throw new WorkflowError('INVALID_CONFIG', `${filename} requires a projectId with 1–64 letters, digits, underscores or hyphens.`);
  }
  if (config.deliveryMode !== undefined && config.deliveryMode !== 'plan-only') {
    throw new WorkflowError('UNSUPPORTED_MODE', `Set deliveryMode to "plan-only" in ${filename}.`);
  }
  if (config.commands !== undefined && !isObject(config.commands)) {
    throw new WorkflowError('INVALID_CONFIG', `Set commands in ${filename} to an object keyed by unit, build, or test.`);
  }
  const commands = {};
  for (const [kind, command] of Object.entries(config.commands ?? {})) {
    if (!COMMAND_KINDS.includes(kind) || typeof command !== 'string' || !command.trim() || command.length > 4096 || /[\u0000\r\n]/.test(command)) {
      throw new WorkflowError('INVALID_CONFIG', `Set commands.${kind} in ${filename} to one exact nonempty command string for unit, build, or test.`);
    }
    commands[kind] = command;
  }
  return Object.freeze({ ...config, deliveryMode: 'plan-only', commands: Object.freeze(commands) });
}

// Search upward from the session directory and stop at a Git boundary.
export async function discoverProject(cwd) {
  if (typeof cwd !== 'string' || cwd.trim() === '') {
    throw new WorkflowError('INVALID_PROJECT_PATH', 'Specify an existing project directory.');
  }
  let resolvedCwd;
  try {
    resolvedCwd = await realpath(cwd);
    if (!(await lstat(resolvedCwd)).isDirectory()) throw new Error('not a directory');
  } catch {
    throw new WorkflowError('INVALID_PROJECT_PATH', `Project directory does not exist or is inaccessible: ${cwd}`);
  }
  const checkedConfigPaths = [];
  for (let root = resolvedCwd; ; root = path.dirname(root)) {
    checkedConfigPaths.push(path.join(root, '.native-engineer', 'config.json'));
    const config = await readConfig(root);
    if (config) {
      const project = Object.freeze({ root, projectId: config.projectId, config });
      return { project, cwd: resolvedCwd, projectRoot: root, checkedConfigPaths };
    }
    try {
      await lstat(path.join(root, '.git'));
      return { project: null, cwd: resolvedCwd, projectRoot: root, checkedConfigPaths };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (path.dirname(root) === root) {
      return { project: null, cwd: resolvedCwd, projectRoot: null, checkedConfigPaths };
    }
  }
}

export async function createProject(cwd) {
  return (await discoverProject(cwd)).project;
}

export function projectNotConfigured({ cwd, projectRoot, checkedConfigPaths }) {
  const location = projectRoot
    ? `项目根目录为 ${projectRoot}，缺少 ${checkedConfigPaths.at(-1)}。`
    : `从 ${cwd} 向上未找到项目配置或 Git 仓库根目录，起始检查路径为 ${checkedConfigPaths[0]}。`;
  return new WorkflowError('PROJECT_NOT_CONFIGURED',
    `当前工作目录为 ${cwd}。${location} ` +
    '如果需求已在另一个仓库登记，请以该仓库根目录打开 Native Engineer 会话后重试。' +
    '首次使用时，请在目标仓库根目录创建 .native-engineer/config.json。',
    { cwd, projectRoot, checkedConfigPaths });
}
