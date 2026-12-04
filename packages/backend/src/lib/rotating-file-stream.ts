import { closeSync, openSync, renameSync, statSync, writeSync } from 'node:fs';
import { Writable } from 'node:stream';

const FILE_MODE = 0o640;

/**
 * Append-only file stream that renames the file to `<path>.1` once it reaches
 * `maxBytes`, keeping exactly one previous file (D-15). Each `write()` is one
 * pino line, so rotation never splits a JSON line.
 *
 * A failed write or a failed rotation must never surface as an `'error'` event:
 * pino's `multistream` does not listen for errors on a user-supplied stream, so
 * an unhandled `'error'` aborts the process. Failures are swallowed, reported
 * once on stdout, and the descriptor is reopened so logging continues (CR-01).
 */
class RotatingFileStream extends Writable {
  private fd: number;
  private size: number;
  private warned = false;

  constructor(
    private readonly filePath: string,
    private readonly maxBytes: number,
  ) {
    // Without this, a `_write` callback error destroys the stream and every
    // later log line fails with ERR_STREAM_DESTROYED.
    super({ autoDestroy: false });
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
    } catch (err) {
      this.warnOnce(err as Error);
      return callback();
    }
    if (this.size < this.maxBytes) return callback();

    try {
      closeSync(this.fd);
      // renameSync overwrites the single previous file; a new fd starts the
      // next generation so no line is ever appended to the rotated file.
      renameSync(this.filePath, `${this.filePath}.1`);
      this.fd = openSync(this.filePath, 'a', FILE_MODE);
      this.size = 0;
    } catch (err) {
      // Could not rotate (read-only remount, ENOSPC, a stale `.1` owned by
      // another uid): keep appending to the current file. It may exceed
      // maxBytes, but logging continues and the next write retries.
      this.warnOnce(err as Error);
      this.reopen();
    }
    return callback();
  }

  private reopen(): void {
    try {
      this.fd = openSync(this.filePath, 'a', FILE_MODE);
      this.size = statSync(this.filePath).size;
    } catch {
      // Descriptor stays as-is; the next write reports through warnOnce.
    }
  }

  private warnOnce(err: Error): void {
    if (this.warned) return;
    this.warned = true;
    process.stdout.write(
      `${JSON.stringify({
        level: 'warn',
        msg: `log file ${this.filePath} could not be written: ${err.message}; continuing on stdout`,
      })}\n`,
    );
  }

  override _final(callback: (error?: Error | null) => void): void {
    try {
      closeSync(this.fd);
    } catch {
      // Already closed by a failed rotation; ending must still resolve.
    }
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
