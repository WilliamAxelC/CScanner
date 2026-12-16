import type { StorageAdapter } from '../../storage/types';
import {
  buildVaultBackupJson,
  isLikelyBackupFile,
  restoreVaultBackup,
  type RestoreVaultBackupResult,
} from './vaultBackup';

export interface BackupExportOutcome {
  fileName: string;
  byteLength: number;
  savedLocation: string;
  folderCount: number;
  docCount: number;
  pageCount: number;
  signatureCount: number;
}

export type BackupRestoreOutcome =
  | { cancelled: true }
  | ({ cancelled: false } & RestoreVaultBackupResult);

function triggerJsonDownload(bytes: Uint8Array, fileName: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportVaultBackupToDevice(
  adapter: StorageAdapter,
): Promise<BackupExportOutcome> {
  const built = await buildVaultBackupJson(adapter);
  const bytes = new TextEncoder().encode(built.json);
  triggerJsonDownload(bytes, built.fileName);
  return {
    fileName: built.fileName,
    byteLength: bytes.byteLength,
    savedLocation: 'Downloads',
    folderCount: built.folderCount,
    docCount: built.docCount,
    pageCount: built.pageCount,
    signatureCount: built.signatureCount,
  };
}

export async function pickAndRestoreVaultBackup(
  adapter: StorageAdapter,
): Promise<BackupRestoreOutcome> {
  if (typeof document === 'undefined') {
    throw new Error('File picker is unavailable');
  }

  const pickedFile = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.cscanner.json,application/json';
    input.style.display = 'none';
    let settled = false;

    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(file);
    };

    input.onchange = () => {
      finish(input.files?.[0] ?? null);
    };
    input.oncancel = () => {
      finish(null);
    };

    document.body.appendChild(input);
    input.click();
  });

  if (!pickedFile) {
    return { cancelled: true };
  }
  if (!isLikelyBackupFile(pickedFile.name)) {
    throw new Error(
      'Please select a CScanner backup (.cscanner.json) file rather than an image or PDF.',
    );
  }

  const rawText = await pickedFile.text();
  const restored = await restoreVaultBackup(adapter, rawText);
  return { cancelled: false, ...restored };
}
