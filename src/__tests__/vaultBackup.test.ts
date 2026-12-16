import { describe, expect, it } from 'vitest';
import {
  buildVaultBackupJson,
  isLikelyBackupFile,
  parseAndValidateVaultBackup,
  restoreVaultBackup,
} from '../services/backup/vaultBackup';
import type { StorageAdapter } from '../storage/types';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type Document,
  type Folder,
  type Page,
  type SavedSignature,
  type SyncOperation,
} from '../types/models';

class MemoryStorageAdapter implements StorageAdapter {
  folders = new Map<string, Folder>();
  documents = new Map<string, Document>();
  pages = new Map<string, Page>();
  signatures = new Map<string, SavedSignature>();
  syncQueue = new Map<string, SyncOperation>();
  images = new Map<string, Uint8Array>();
  settings: AppSettings = { ...DEFAULT_APP_SETTINGS };

  async init(): Promise<void> {}

  async listFolders(opts?: { includeDeleted?: boolean }): Promise<Folder[]> {
    const all = Array.from(this.folders.values());
    return opts?.includeDeleted ? all : all.filter((f) => f.deletedAt === null);
  }
  async upsertFolder(folder: Folder): Promise<void> {
    this.folders.set(folder.id, folder);
  }

  async listDocuments(opts?: { includeDeleted?: boolean }): Promise<Document[]> {
    const all = Array.from(this.documents.values());
    return opts?.includeDeleted
      ? all
      : all.filter((d) => d.deletedAt === null);
  }
  async getDocument(id: string): Promise<Document | null> {
    return this.documents.get(id) ?? null;
  }
  async upsertDocument(doc: Document): Promise<void> {
    this.documents.set(doc.id, doc);
  }
  async searchDocuments(): Promise<Document[]> {
    return this.listDocuments();
  }

  async listPages(documentId: string): Promise<Page[]> {
    return Array.from(this.pages.values())
      .filter((p) => p.documentId === documentId)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }
  async getPage(pageId: string): Promise<Page | null> {
    return this.pages.get(pageId) ?? null;
  }
  async upsertPage(page: Page): Promise<void> {
    this.pages.set(page.id, page);
  }
  async deletePage(pageId: string): Promise<void> {
    this.pages.delete(pageId);
  }

  async listSignatures(): Promise<SavedSignature[]> {
    return Array.from(this.signatures.values());
  }
  async upsertSignature(sig: SavedSignature): Promise<void> {
    this.signatures.set(sig.id, sig);
  }
  async deleteSignature(id: string): Promise<void> {
    this.signatures.delete(id);
  }

  async listSyncQueue(): Promise<SyncOperation[]> {
    return Array.from(this.syncQueue.values());
  }
  async enqueueSync(op: SyncOperation): Promise<void> {
    this.syncQueue.set(op.id, op);
  }
  async removeSyncOp(id: string): Promise<void> {
    this.syncQueue.delete(id);
  }
  async incrementSyncAttempt(id: string): Promise<void> {
    const op = this.syncQueue.get(id);
    if (op) this.syncQueue.set(id, { ...op, attempts: op.attempts + 1 });
  }

  async getSettings(): Promise<AppSettings> {
    return { ...this.settings };
  }
  async saveSettings(settings: AppSettings): Promise<void> {
    this.settings = { ...settings };
  }

  async saveImageBytes(
    id: string,
    bytes: Uint8Array,
    ext: 'jpg' | 'png' = 'jpg',
  ): Promise<string> {
    const uri = `mem://${id}.${ext}`;
    this.images.set(uri, new Uint8Array(bytes));
    return uri;
  }
  async readImageBytes(uri: string): Promise<Uint8Array> {
    const data = this.images.get(uri);
    if (!data) throw new Error(`Missing image: ${uri}`);
    return new Uint8Array(data);
  }
  async deleteImage(uri: string): Promise<void> {
    this.images.delete(uri);
  }
}

describe('Vault Backup & Restore', () => {
  it('rejects obvious non-backup file extensions', () => {
    expect(isLikelyBackupFile('cscanner-backup-2026-12-16.cscanner.json')).toBe(true);
    expect(isLikelyBackupFile('vault.json')).toBe(true);
    expect(isLikelyBackupFile(undefined)).toBe(true);
    expect(isLikelyBackupFile('receipt.jpg')).toBe(false);
    expect(isLikelyBackupFile('scan.PDF')).toBe(false);
    expect(isLikelyBackupFile('cscanner-1.1.3.apk')).toBe(false);
  });

  it('round-trips folders, documents, pages, OCR overlays, signatures, and binary image bytes without leaking device secrets', async () => {
    const src = new MemoryStorageAdapter();
    src.settings = {
      ...DEFAULT_APP_SETTINGS,
      theme: 'dark',
      defaultOcrLanguage: 'zh-hans',
      googleEmail: 'private@example.com',
      driveRootFolderId: 'secret-drive-root',
      pendingUpdateVersionCode: 99,
    };

    await src.upsertFolder({
      id: 'folder_1',
      name: '发票 Invoices',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
    });

    const sigBytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
    const sigUri = await src.saveImageBytes('sig_1', sigBytes, 'png');
    await src.upsertSignature({
      id: 'sig_1',
      name: 'Main Sig',
      svgPathData: 'M 0 0 L 10 10',
      pngUri: sigUri,
      width: 240,
      height: 100,
      createdAt: 1500,
    });

    const origBytes = new Uint8Array([255, 216, 255, 224, 10, 20, 30]);
    const procBytes = new Uint8Array([255, 216, 255, 224, 40, 50, 60]);
    const origUri = await src.saveImageBytes('orig_p1', origBytes, 'jpg');
    const procUri = await src.saveImageBytes('proc_p1', procBytes, 'jpg');

    await src.upsertPage({
      id: 'page_1',
      documentId: 'doc_1',
      orderIndex: 0,
      originalUri: origUri,
      processedUri: procUri,
      width: 1200,
      height: 1600,
      rotation: 90,
      filter: 'magic',
      brightness: 10,
      contrast: 15,
      ocrText: '发票金额 ¥100',
      ocrBlocks: [
        {
          text: '发票金额 ¥100',
          originalText: '发票全额 ¥100',
          x: 0.1,
          y: 0.2,
          width: 0.5,
          height: 0.06,
        },
      ],
      ocrDisplayMode: 'overlay',
      ocrLanguage: 'zh-hans',
      annotations: [
        {
          id: 'ann_1',
          type: 'signature',
          signatureId: 'sig_1',
          x: 0.6,
          y: 0.7,
          width: 0.25,
          height: 0.1,
        },
      ],
      updatedAt: 3000,
    });

    await src.upsertDocument({
      id: 'doc_1',
      title: 'CN Receipt',
      folderId: 'folder_1',
      tags: ['tax', 'mandarin'],
      pageIds: ['page_1'],
      ocrFullText: '发票金额 ¥100',
      createdAt: 2500,
      updatedAt: 3000,
      deletedAt: null,
      syncStatus: 'synced',
    });

    const built = await buildVaultBackupJson(src, new Date('2026-12-16T10:00:00Z'));
    expect(built.fileName).toBe('cscanner-backup-2026-12-16.cscanner.json');
    expect(built.folderCount).toBe(1);
    expect(built.docCount).toBe(1);
    expect(built.pageCount).toBe(1);
    expect(built.signatureCount).toBe(1);
    expect(built.json).not.toContain('private@example.com');
    expect(built.json).not.toContain('secret-drive-root');

    // Target device already has a distinct local document and its own Drive/update settings
    const dst = new MemoryStorageAdapter();
    dst.settings = {
      ...DEFAULT_APP_SETTINGS,
      googleEmail: 'target-user@example.com',
      driveRootFolderId: 'target-drive-root',
      pendingUpdateVersionCode: 5,
    };
    const existingOrig = await dst.saveImageBytes(
      'orig_existing',
      new Uint8Array([1, 2, 3]),
      'jpg',
    );
    await dst.upsertPage({
      id: 'page_existing',
      documentId: 'doc_existing',
      orderIndex: 0,
      originalUri: existingOrig,
      processedUri: existingOrig,
      width: 800,
      height: 1000,
      rotation: 0,
      filter: 'original',
      brightness: 0,
      contrast: 0,
      ocrText: 'Keep me',
      ocrBlocks: [],
      annotations: [],
      updatedAt: 9999,
    });
    await dst.upsertDocument({
      id: 'doc_existing',
      title: 'Existing Local Doc',
      folderId: null,
      tags: [],
      pageIds: ['page_existing'],
      ocrFullText: 'Keep me',
      createdAt: 9000,
      updatedAt: 9999,
      deletedAt: null,
      syncStatus: 'pending',
    });

    const restored = await restoreVaultBackup(dst, built.json);
    expect(restored).toEqual({
      foldersRestored: 1,
      documentsRestored: 1,
      pagesRestored: 1,
      signaturesRestored: 1,
    });

    // Existing doc preserved alongside restored doc
    const allDocs = await dst.listDocuments();
    expect(allDocs.map((d) => d.id).sort()).toEqual(['doc_1', 'doc_existing']);

    const restoredPage = await dst.getPage('page_1');
    expect(restoredPage).not.toBeNull();
    expect(restoredPage?.ocrDisplayMode).toBe('overlay');
    expect(restoredPage?.ocrLanguage).toBe('zh-hans');
    expect(restoredPage?.ocrBlocks[0].originalText).toBe('发票全额 ¥100');
    expect(Array.from(await dst.readImageBytes(restoredPage!.originalUri))).toEqual(
      Array.from(origBytes),
    );
    expect(Array.from(await dst.readImageBytes(restoredPage!.processedUri))).toEqual(
      Array.from(procBytes),
    );

    const restoredSig = (await dst.listSignatures())[0];
    expect(Array.from(await dst.readImageBytes(restoredSig.pngUri))).toEqual(
      Array.from(sigBytes),
    );

    // Safe settings merged while device-only Drive/update settings remain intact
    const mergedSettings = await dst.getSettings();
    expect(mergedSettings.theme).toBe('dark');
    expect(mergedSettings.defaultOcrLanguage).toBe('zh-hans');
    expect(mergedSettings.googleEmail).toBe('target-user@example.com');
    expect(mergedSettings.driveRootFolderId).toBe('target-drive-root');
    expect(mergedSettings.pendingUpdateVersionCode).toBe(5);
  });

  it('rejects malformed, wrong-app, or prototype-polluted backup payloads', () => {
    expect(() => parseAndValidateVaultBackup('not json')).toThrow();
    expect(() =>
      parseAndValidateVaultBackup(
        JSON.stringify({ app: 'other', schemaVersion: 1 }),
      ),
    ).toThrow(/CScanner backup/i);
    expect(() =>
      parseAndValidateVaultBackup(
        '{"app":"cscanner","schemaVersion":1,"folders":[],"signatures":[],"documents":[],"pages":[],"__proto__":{"polluted":true}}',
      ),
    ).toThrow(/valid CScanner backup/i);
  });
});
