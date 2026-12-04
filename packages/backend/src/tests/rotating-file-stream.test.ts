import { describe, it, expect } from 'vitest';
import { chmod, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { createRotatingFileStream } from '../lib/rotating-file-stream';

const line = (i: number) => `${JSON.stringify({ i, msg: 'x'.repeat(30) })}\n`;

function writeLine(stream: Writable, chunk: string): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.write(chunk, (err) => (err ? reject(err) : resolve()));
  });
}

async function finish(stream: Writable): Promise<void> {
  stream.end();
  await once(stream, 'finish');
}

function lines(content: string): string[] {
  return content.split('\n').filter(Boolean);
}

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'cadence-logs-'));
}

describe('createRotatingFileStream', () => {
  it('rotates at the byte threshold without splitting lines', async () => {
    const dir = await tempDir();
    const file = join(dir, 'cadence.log');
    const stream = createRotatingFileStream(file, 120);
    expect(stream).toBeDefined();

    for (let i = 1; i <= 4; i += 1) await writeLine(stream!, line(i));
    await finish(stream!);

    const current = lines(await readFile(file, 'utf-8'));
    const previous = lines(await readFile(`${file}.1`, 'utf-8'));

    // Every line in both files is complete, parseable JSON.
    for (const raw of [...previous, ...current]) expect(() => JSON.parse(raw)).not.toThrow();

    // The first three lines crossed the threshold and went to .1 intact.
    expect(previous).toEqual([1, 2, 3].map(line).map((l) => l.trim()));
    expect(current).toEqual([line(4).trim()]);

    const entries = await readdir(dir);
    expect(entries.filter((f) => f.endsWith('.1'))).toHaveLength(1);
  });

  it('keeps exactly one previous file across repeated rotations', async () => {
    const dir = await tempDir();
    const file = join(dir, 'cadence.log');
    const stream = createRotatingFileStream(file, 40);

    for (let i = 1; i <= 8; i += 1) await writeLine(stream!, line(i));
    await finish(stream!);

    const entries = await readdir(dir);
    expect(entries.filter((f) => f.endsWith('.1'))).toHaveLength(1);
    expect(entries).not.toContain('cadence.log.2');

    const previous = lines(await readFile(`${file}.1`, 'utf-8'));
    const current = lines(await readFile(file, 'utf-8'));
    for (const raw of [...previous, ...current]) expect(() => JSON.parse(raw)).not.toThrow();
    // Every line is larger than the threshold, so each write rotates: the only
    // surviving content is the last complete line.
    expect([...previous, ...current]).toEqual([line(8).trim()]);
  });

  it('counts the bytes of an existing file when it opens', async () => {
    const dir = await tempDir();
    const file = join(dir, 'cadence.log');
    await writeFile(file, line(1));

    const stream = createRotatingFileStream(file, 60);
    await writeLine(stream!, line(2));
    await finish(stream!);

    expect(lines(await readFile(`${file}.1`, 'utf-8'))).toEqual([line(1).trim(), line(2).trim()]);
    expect(await readFile(file, 'utf-8')).toBe('');
  });

  it('survives a rotation failure mid-stream and keeps writing (CR-01)', async () => {
    const dir = await tempDir();
    const file = join(dir, 'cadence.log');
    const stream = createRotatingFileStream(file, 120)!;
    // Stand in for pino.multistream: any 'error' here would be unhandled in
    // production and abort the process, so the stream must never emit one.
    const errors: Error[] = [];
    stream.on('error', (err: Error) => errors.push(err));

    await writeLine(stream, line(1));
    await writeLine(stream, line(2));

    // A read-only directory makes the rotation's renameSync fail. Writes to the
    // already-open file must still land.
    await chmod(dir, 0o555);
    try {
      await writeLine(stream, line(3));
      await writeLine(stream, line(4));
    } finally {
      await chmod(dir, 0o755);
    }

    expect(errors).toEqual([]);
    expect(stream.destroyed).toBe(false);
    expect(await readdir(dir)).not.toContain('cadence.log.1');
    // Every write during the failed rotations still landed in the current file.
    expect(lines(await readFile(file, 'utf-8'))).toEqual([1, 2, 3, 4].map((i) => line(i).trim()));

    // Once the directory is writable again the next threshold rotates normally.
    await writeLine(stream, line(5));
    await finish(stream);

    expect(lines(await readFile(`${file}.1`, 'utf-8'))).toEqual(
      [1, 2, 3, 4, 5].map((i) => line(i).trim()),
    );
    expect(lines(await readFile(file, 'utf-8'))).toEqual([]);
  });

  it('returns undefined when the directory does not exist', async () => {
    const missing = join(tmpdir(), `cadence-missing-${Date.now()}`, 'cadence.log');
    expect(createRotatingFileStream(missing, 1024)).toBeUndefined();
  });
});
