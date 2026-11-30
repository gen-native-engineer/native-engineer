import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { readFileBounded, WorkflowError } from './project.mjs';

const MAX_STATE_BYTES = 16 * 1024 * 1024;

export async function atomicWrite(filename, data) {
  const temp = path.join(path.dirname(filename), `.write-${randomUUID()}`);
  const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try {
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, filename);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

export async function withWriteLock(requirementDir, write) {
  const filename = path.join(requirementDir, '.write-lock');
  let handle;
  for (let attempt = 0; !handle; attempt += 1) {
    try {
      handle = await open(filename, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let stat;
      try {
        stat = await lstat(filename);
      } catch (checkError) {
        if (checkError.code === 'ENOENT') continue;
        throw checkError;
      }
      if (!stat.isFile() || stat.nlink !== 1) throw new WorkflowError('UNSAFE_PATH', `Invalid workflow lock at ${filename}.`);
      if (attempt >= 20) {
        throw new WorkflowError('WRITE_BUSY', `Workflow write in progress. Retry shortly. If the process stopped unexpectedly, an operator can remove ${filename} after confirming no writer is active.`);
      }
      await delay(25);
    }
  }
  try {
    await handle.writeFile(`${process.pid}\n`);
    return await write();
  } finally {
    await handle.close();
    await unlink(filename);
  }
}

export async function readState(requirementDir) {
  if (!requirementDir) return null;
  const text = await readFileBounded(path.join(requirementDir, 'state.json'), MAX_STATE_BYTES, { missing: true });
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new WorkflowError('INVALID_STATE', 'Workflow state.json contains invalid JSON. Restore its last valid copy before retrying.');
  }
}

export async function writeState(requirementDir, state) {
  const data = `${JSON.stringify(state, null, 2)}\n`;
  if (Buffer.byteLength(data) > MAX_STATE_BYTES) {
    throw new WorkflowError('STATE_TOO_LARGE', 'This workflow exceeds its local state limit. Export its history before starting a related requirement.');
  }
  await atomicWrite(path.join(requirementDir, 'state.json'), data);
}

export async function syncAudit(requirementDir, history) {
  const filename = path.join(requirementDir, 'audit.jsonl');
  const expected = history.map((event) => `${JSON.stringify(event)}\n`).join('');
  let actual;
  try {
    actual = await readFileBounded(filename, MAX_STATE_BYTES, { missing: true });
  } catch (error) {
    if (!['INVALID_TEXT', 'FILE_TOO_LARGE', 'UNSAFE_PATH'].includes(error.code)) throw error;
  }
  if (actual !== expected) await atomicWrite(filename, expected);
}
