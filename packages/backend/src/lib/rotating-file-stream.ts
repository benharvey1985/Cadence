import { closeSync, openSync, renameSync, statSync, writeSync } from 'node:fs';
import { Writable } from 'node:stream';

const FILE_MODE = 0o640;

/**
 * Append-only file stream that renames the file to `<path>.1` once it reaches
 * `maxBytes`, keeping exactly one previous file (D-15). Each `write()` is one
 * pino line, so rotation never splits a JSON line.
 */
class RotatingFileStream extends Writable {
  private fd: number;
  private size: number;

  constructor(
    private readonly filePath: string,
    private readonly maxBytes: number,
  ) {
    super();
    this.fd = openSync(filePath, 'a', FILE_MODE);
    this.size = statSync(filePath).size;
  }

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    try {
      writeSync(this.fd, chunk);
      this.size += chunk.length;

      if (this.size >= this.maxBytes) {
        closeSync(this.fd);
        // renameSync overwrites the single previous file; a new fd starts the
        // next generation so no line is ever appended to the rotated file.
        renameSync(this.filePath, `${this.filePath}.1`);
        this.fd = openSync(this.filePath, 'a', FILE_MODE);
        this.size = 0;
      }

      callback();
    } catch (err) {
      callback(err as Error);
    }
  }

  override _final(callback: (error?: Error | null) => void): void {
    closeSync(this.fd);
    callback();
  }
}

/**
 * Returns `undefined` when the directory is missing or unwritable so callers
 * can fall back to stdout instead of crashing at import (RESEARCH Pitfall 6).
 */
export function createRotatingFileStream(filePath: string, maxBytes: number): Writable | undefined {
  try {
    return new RotatingFileStream(filePath, maxBytes);
  } catch {
    return undefined;
  }
}
