/** Files that are either wholly the old or wholly the new, whatever happens in between. */

import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

/** Written next to it first, then put in its place. */
export async function writeWhole(file: string, text: string): Promise<void> {
  const next = `${file}.next`;
  const handle = await open(next, "w", 0o600);
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(next, file);
}

/** Adds lines at the end, and waits until they are on the disk. */
export async function append(file: string, text: string): Promise<void> {
  const handle = await open(file, "a", 0o600);
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function readText(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export const makeFolder = (folder: string) => mkdir(folder, { recursive: true, mode: 0o700 });
export const removeFolder = (folder: string) => rm(folder, { recursive: true, force: true });

/** Two servers on the same folder would write over each other: the second one is told so. */
export function takeFolder(folder: string): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = path.join(folder, "in-use");
  let other = 0;
  try {
    other = Number(readFileSync(file, "utf8")) || 0;
  } catch {
    /* free */
  }
  if (other && other !== process.pid) {
    let alive = true;
    try {
      process.kill(other, 0);
    } catch (e) {
      alive = (e as NodeJS.ErrnoException).code === "EPERM";
    }
    if (alive) throw new Error(`${folder} is in use by another server (process ${other})`);
  }
  writeFileSync(file, String(process.pid), { mode: 0o600 });
}

/** One thing at a time for each name, in the order they were asked for. */
export function queues() {
  const last = new Map<string, Promise<unknown>>();
  return <T>(name: string, work: () => Promise<T>): Promise<T> => {
    const run = (last.get(name) || Promise.resolve()).then(work, work);
    const done = run.catch(() => {}).finally(() => {
      if (last.get(name) === done) last.delete(name);
    });
    last.set(name, done);
    return run;
  };
}
