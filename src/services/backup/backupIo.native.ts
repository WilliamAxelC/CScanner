import {
  isNativeScannerAvailable,
  pickBackupFileNative,
  saveToDownloadsNative,
} from 'cscanner-mlkit';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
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

export async function exportVaultBackupToDevice(
  adapter: StorageAdapter,
): Promise<BackupExportOutcome> {
  const built = await buildVaultBackupJson(adapter);
  const bytes = new TextEncoder().encode(built.json);
  const tempFile = new File(Paths.cache, built.fileName);
  tempFile.create({ intermediates: true, overwrite: true });
  await tempFile.write(bytes);

  try {
    if (isNativeScannerAvailable()) {
      try {
        const saved = await saveToDownloadsNative({
          sourceUri: tempFile.uri,
          fileName: built.fileName,
          mimeType: 'application/json',
        });
        return {
          fileName: saved.fileName,
          byteLength: bytes.byteLength,
          savedLocation: saved.savedPath,
          folderCount: built.folderCount,
          docCount: built.docCount,
          pageCount: built.pageCount,
          signatureCount: built.signatureCount,
        };
      } catch {
        // Fall back to system share/save dialog on older Android versions
      }
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(tempFile.uri, {
        mimeType: 'application/json',
        dialogTitle: `Save ${built.fileName}`,
      });
    }

    return {
      fileName: built.fileName,
      byteLength: bytes.byteLength,
      savedLocation: 'Device',
      folderCount: built.folderCount,
      docCount: built.docCount,
      pageCount: built.pageCount,
      signatureCount: built.signatureCount,
    };
  } finally {
    try {
      if (tempFile.exists) tempFile.delete();
    } catch {
      // ignore temp cache cleanup errors
    }
  }
}

export async function pickAndRestoreVaultBackup(
  adapter: StorageAdapter,
): Promise<BackupRestoreOutcome> {
  if (!isNativeScannerAvailable()) {
    throw new Error('Native file picker is unavailable on this build.');
  }

  const picked = await pickBackupFileNative();
  if (picked.cancelled || !picked.uri) {
    return { cancelled: true };
  }
  if (!isLikelyBackupFile(picked.name)) {
    throw new Error(
      'Please select a CScanner backup (.cscanner.json) file rather than an image or PDF.',
    );
  }

  const tempFile = new File(picked.uri);
  try {
    const rawText = await tempFile.text();
    const restored = await restoreVaultBackup(adapter, rawText);
    return { cancelled: false, ...restored };
  } finally {
    try {
      if (tempFile.exists) tempFile.delete();
    } catch {
      // ignore temp import cleanup errors
    }
  }
}
