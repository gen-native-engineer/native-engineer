import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readlink, realpath } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { isInside, WorkflowError } from './project.mjs';

const exec = promisify(execFile);
const NO_PROJECT_FILES = [':(top,exclude).native-engineer', ':(top,exclude)docs/requirements'];

async function gitMetadata(root, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' });
  try {
    const { stdout } = await exec('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false',
      '-c', 'core.untrackedCache=false', '-c', 'core.excludesFile=/dev/null', ...args], {
      cwd: root, env, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, timeout: 15000, windowsHide: true,
    });
    return stdout;
  } catch {
    throw new WorkflowError('GIT_METADATA', `Cannot read Git metadata at ${root}. Check that Git is installed and the opted-in directory is a Git work tree.`);
  }
}

function decodePath(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new WorkflowError('UNSUPPORTED_SOURCE_PATH', 'Git source filenames must be UTF-8 to verify the source tree.');
  }
}

function gitRecords(bytes) {
  const records = [];
  for (let start = 0, end; (end = bytes.indexOf(0, start)) >= 0; start = end + 1) {
    records.push(bytes.subarray(start, end));
  }
  return records;
}

function included(relative) {
  return relative !== '.native-engineer' && !relative.startsWith('.native-engineer/') &&
    relative !== 'docs/requirements' && !relative.startsWith('docs/requirements/');
}

function hashRecord(hash, type, body) {
  hash.update(`${type}:${Buffer.byteLength(body)}:`).update(body);
}

async function hashSourceFile(root, relative, hash) {
  const filename = path.join(root, relative);
  if (!isInside(root, filename) || filename === root) {
    throw new WorkflowError('UNSAFE_SOURCE_PATH', `Git listed an unsafe source path: ${relative}.`);
  }
  let stat;
  try {
    // A tracked directory may have been replaced by a symlink. Treat its original
    // entries as absent, and hash the symlink itself through the Git listing.
    if (await realpath(path.dirname(filename)) !== path.dirname(filename)) {
      hashRecord(hash, 'missing', relative);
      return;
    }
    stat = await lstat(filename);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      hashRecord(hash, 'missing', relative);
      return;
    }
    throw error;
  }
  if (stat.isSymbolicLink()) {
    hashRecord(hash, 'symlink', await readlink(filename, { encoding: 'buffer' }));
    return;
  }
  if (!stat.isFile()) {
    throw new WorkflowError('UNSUPPORTED_SOURCE_FILE', `Cannot fingerprint ${relative}. Replace the special file or initialize Git submodules separately.`);
  }
  const handle = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev) {
      throw new WorkflowError('SOURCE_CHANGED', `Source file ${relative} changed during verification. Retry with a stable work tree.`);
    }
    const content = createHash('sha256');
    let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false })) {
      size += chunk.length;
      content.update(chunk);
    }
    const after = await handle.stat();
    if (size !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs) {
      throw new WorkflowError('SOURCE_CHANGED', `Source file ${relative} changed during verification. Retry with a stable work tree.`);
    }
    hashRecord(hash, opened.mode & 0o111 ? 'exec' : 'file', content.digest());
  } finally {
    await handle.close();
  }
}

export async function sourceRevision(root) {
  const gitRoot = decodePath(await gitMetadata(root, ['rev-parse', '--show-toplevel'])).replace(/\n$/, '');
  if (await realpath(gitRoot) !== root) {
    throw new WorkflowError('GIT_ROOT', `Move the Native Engineer configuration to the Git work tree root: ${gitRoot}.`);
  }
  // ls-files uses index and directory metadata only. No project-provided command,
  // clean/smudge filter, or external diff is run. Include staged paths as well as
  // raw work-tree bytes so both index changes and unstaged/untracked files count.
  const index = await gitMetadata(root, ['ls-files', '--stage', '-z', '--', ...NO_PROJECT_FILES]);
  const others = await gitMetadata(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...NO_PROJECT_FILES]);
  const files = new Set();
  const digest = createHash('sha256');
  for (const record of gitRecords(index)) {
    const tab = record.indexOf(9);
    const relative = decodePath(record.subarray(tab + 1));
    if (!included(relative)) continue;
    const [mode, , stage] = record.subarray(0, tab).toString('ascii').split(' ');
    if (stage !== '0') throw new WorkflowError('GIT_CONFLICT', `Resolve the Git index conflict in ${relative} before collecting evidence.`);
    if (mode === '160000') throw new WorkflowError('UNSUPPORTED_SOURCE_FILE', `Cannot verify the Git submodule ${relative}. Run this workflow in its opted-in repository.`);
    hashRecord(digest, 'index', record);
    files.add(relative);
  }
  for (const record of gitRecords(others)) {
    const relative = decodePath(record);
    if (included(relative)) files.add(relative);
  }
  for (const relative of [...files].sort()) {
    hashRecord(digest, 'path', relative);
    await hashSourceFile(root, relative, digest);
  }
  return `git-sha256:${digest.digest('hex')}`;
}
