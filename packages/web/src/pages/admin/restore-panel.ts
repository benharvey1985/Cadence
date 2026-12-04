/**
 * Pure view model for the prepared-restore panel.
 *
 * The command the operator sees and copies is always the string the API
 * returned. This module never builds, prefixes or reformats it, so the UI
 * cannot drift from the server (or from docs/DEPLOYMENT.md).
 */

export interface PrepareRestoreResponse {
  command: string;
  filename: string;
  backup: { sizeBytes: number; createdAt: string };
  mode: 'maintenance';
}

export interface PreparedView {
  filename: string;
  command: string;
  copyText: string;
  meta: string;
  notice: string;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function maintenanceNotice(filename: string): string {
  return (
    `Maintenance mode is active for "${filename}". Writes return 503 MAINTENANCE ` +
    'until the backend restarts. Requests may fail for a few seconds while the ' +
    `restore applies. Run the copied command and type ${filename} exactly when it asks.`
  );
}

export interface PrepareErrorNotice {
  kind: 'maintenance' | 'error';
  text: string;
}

/**
 * A 503 MAINTENANCE is a state, not a failure: show the restart path instead
 * of an opaque error. Every other API code keeps the server's message.
 */
export function prepareErrorNotice(code: string, message: string): PrepareErrorNotice {
  if (code === 'MAINTENANCE') {
    return {
      kind: 'maintenance',
      text:
        'A restore is already prepared. The backend stays in maintenance mode ' +
        'until it restarts, and writes keep returning 503 MAINTENANCE. Restart ' +
        'the backend to clear it, then prepare a restore again.',
    };
  }
  return { kind: 'error', text: message };
}

export function preparedView(prepared: PrepareRestoreResponse): PreparedView {
  return {
    filename: prepared.filename,
    command: prepared.command,
    copyText: prepared.command,
    meta: `${formatSize(prepared.backup.sizeBytes)} - created ${new Date(prepared.backup.createdAt).toLocaleString()}`,
    notice: maintenanceNotice(prepared.filename),
  };
}
