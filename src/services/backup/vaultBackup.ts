import type { StorageAdapter } from '../../storage/types';
import {
  DEFAULT_APP_SETTINGS,
  type Annotation,
  type AppSettings,
  type Document,
  type FilterPreset,
  type Folder,
  type OcrBlock,
  type OcrDisplayMode,
  type OcrLanguage,
  type Page,
  type Quad,
  type SavedSignature,
} from '../../types/models';
import { base64ToUint8, uint8ToBase64 } from '../../utils/format';
import {
  assertSafeAssetId,
  clampFinite,
  isPlainRecord,
  safeJsonParse,
  sanitizeAnnotations,
  sanitizeOcrBlocks,
  sanitizeQuad,
} from '../../utils/security';

export const VAULT_BACKUP_APP = 'cscanner';
export const VAULT_BACKUP_SCHEMA_VERSION = 1;

const NON_BACKUP_EXT_RE =
  /\.(?:jpe?g|png|gif|webp|heic|heif|bmp|svg|mp4|mov|mkv|mp3|wav|pdf|apk|zip)$/i;

const VALID_FILTERS = new Set<FilterPreset>([
  'original',
  'magic',
  'bw',
  'grayscale',
  'lighten',
]);
const VALID_ROTATIONS = new Set<0 | 90 | 180 | 270>([0, 90, 180, 270]);
const VALID_THEMES = new Set(['system', 'light', 'dark']);
const VALID_PAGE_SIZES = new Set(['auto', 'a4', 'letter']);
const VALID_QUALITIES = new Set(['low', 'medium', 'high']);
const VALID_FONT_SCALES = new Set([0.9, 1.0, 1.15, 1.3]);
const VALID_OCR_LANGUAGES = new Set<OcrLanguage>([
  'auto',
  'zh-hans',
  'zh-hant',
  'en',
  'ja',
  'ko',
  'hi',
  'es',
  'fr',
  'de',
  'id',
  'vi',
]);

export const PORTABLE_SETTING_KEYS = [
  'theme',
  'defaultFilter',
  'defaultPageSize',
  'defaultQuality',
  'autoOcr',
  'defaultOcrLanguage',
  'fontScale',
  'highContrast',
  'reduceMotion',
  'confirmBeforeDelete',
] as const;

export type PortableSettingKey = (typeof PORTABLE_SETTING_KEYS)[number];

export interface BackupFolderRecord {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface BackupSignatureRecord {
  id: string;
  name: string;
  svgPathData: string;
  pngBase64: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface BackupPageRecord {
  id: string;
  documentId: string;
  orderIndex: number;
  width: number;
  height: number;
  quad?: Quad;
  rotation: 0 | 90 | 180 | 270;
  filter: FilterPreset;
  brightness: number;
  contrast: number;
  ocrText: string;
  ocrBlocks: OcrBlock[];
  ocrDisplayMode?: OcrDisplayMode;
  ocrLanguage?: OcrLanguage;
  annotations: Annotation[];
  originalBase64: string;
  processedBase64?: string;
  updatedAt: number;
}

export interface BackupDocumentRecord {
  id: string;
  title: string;
  folderId: string | null;
  tags: string[];
  pageIds: string[];
  ocrFullText: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultBackupPayload {
  app: typeof VAULT_BACKUP_APP;
  schemaVersion: typeof VAULT_BACKUP_SCHEMA_VERSION;
  exportedAt: number;
  folders: BackupFolderRecord[];
  signatures: BackupSignatureRecord[];
  documents: BackupDocumentRecord[];
  pages: BackupPageRecord[];
  settings: Partial<Pick<AppSettings, PortableSettingKey>>;
}

export interface BuildVaultBackupResult {
  json: string;
  fileName: string;
  folderCount: number;
  docCount: number;
  pageCount: number;
  signatureCount: number;
}

export interface RestoreVaultBackupResult {
  foldersRestored: number;
  documentsRestored: number;
  pagesRestored: number;
  signaturesRestored: number;
}

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function containsForbiddenKeys(val: unknown, depth = 0): boolean {
  if (depth > 16 || val === null || typeof val !== 'object') return false;
  if (Array.isArray(val)) {
    return val.some((item) => containsForbiddenKeys(item, depth + 1));
  }
  const obj = val as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) return true;
    if (containsForbiddenKeys(obj[key], depth + 1)) return true;
  }
  return false;
}

/**
 * Rejects obvious non-backup extensions (such as photos, PDFs, or APKs).
 */
export function isLikelyBackupFile(fileName?: string | null): boolean {
  if (!fileName || !fileName.trim()) return true;
  return !NON_BACKUP_EXT_RE.test(fileName.trim());
}

function extractPortableSettings(
  settings: Partial<AppSettings>,
): Partial<Pick<AppSettings, PortableSettingKey>> {
  const out: Partial<Pick<AppSettings, PortableSettingKey>> = {};
  if (settings.theme && VALID_THEMES.has(settings.theme)) {
    out.theme = settings.theme;
  }
  if (settings.defaultFilter && VALID_FILTERS.has(settings.defaultFilter)) {
    out.defaultFilter = settings.defaultFilter;
  }
  if (
    settings.defaultPageSize &&
    VALID_PAGE_SIZES.has(settings.defaultPageSize)
  ) {
    out.defaultPageSize = settings.defaultPageSize;
  }
  if (settings.defaultQuality && VALID_QUALITIES.has(settings.defaultQuality)) {
    out.defaultQuality = settings.defaultQuality;
  }
  if (typeof settings.autoOcr === 'boolean') {
    out.autoOcr = settings.autoOcr;
  }
  if (
    settings.defaultOcrLanguage &&
    VALID_OCR_LANGUAGES.has(settings.defaultOcrLanguage)
  ) {
    out.defaultOcrLanguage = settings.defaultOcrLanguage;
  }
  if (
    typeof settings.fontScale === 'number' &&
    VALID_FONT_SCALES.has(settings.fontScale)
  ) {
    out.fontScale = settings.fontScale;
  }
  if (typeof settings.highContrast === 'boolean') {
    out.highContrast = settings.highContrast;
  }
  if (typeof settings.reduceMotion === 'boolean') {
    out.reduceMotion = settings.reduceMotion;
  }
  if (typeof settings.confirmBeforeDelete === 'boolean') {
    out.confirmBeforeDelete = settings.confirmBeforeDelete;
  }
  return out;
}

export async function buildVaultBackupJson(
  adapter: StorageAdapter,
  now = new Date(),
): Promise<BuildVaultBackupResult> {
  const [folders, docs, signatures, settings] = await Promise.all([
    adapter.listFolders(),
    adapter.listDocuments(),
    adapter.listSignatures(),
    adapter.getSettings(),
  ]);

  const backupFolders: BackupFolderRecord[] = folders.map((f) => ({
    id: assertSafeAssetId(f.id),
    name: f.name,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  }));

  const backupSignatures: BackupSignatureRecord[] = [];
  for (const sig of signatures) {
    const pngBytes = await adapter.readImageBytes(sig.pngUri);
    backupSignatures.push({
      id: assertSafeAssetId(sig.id),
      name: sig.name,
      svgPathData: sig.svgPathData,
      pngBase64: uint8ToBase64(pngBytes),
      width: sig.width,
      height: sig.height,
      createdAt: sig.createdAt,
    });
  }

  const backupDocuments: BackupDocumentRecord[] = [];
  const backupPages: BackupPageRecord[] = [];

  for (const doc of docs) {
    const pages = await adapter.listPages(doc.id);
    const pageIds: string[] = [];
    for (const p of pages) {
      const origBytes = await adapter.readImageBytes(p.originalUri);
      let processedBase64: string | undefined;
      if (p.processedUri && p.processedUri !== p.originalUri) {
        const procBytes = await adapter.readImageBytes(p.processedUri);
        processedBase64 = uint8ToBase64(procBytes);
      }
      pageIds.push(assertSafeAssetId(p.id));
      backupPages.push({
        id: assertSafeAssetId(p.id),
        documentId: assertSafeAssetId(p.documentId),
        orderIndex: p.orderIndex,
        width: p.width,
        height: p.height,
        quad: p.quad,
        rotation: p.rotation,
        filter: p.filter,
        brightness: p.brightness,
        contrast: p.contrast,
        ocrText: p.ocrText,
        ocrBlocks: p.ocrBlocks,
        ocrDisplayMode: p.ocrDisplayMode,
        ocrLanguage: p.ocrLanguage,
        annotations: p.annotations,
        originalBase64: uint8ToBase64(origBytes),
        ...(processedBase64 ? { processedBase64 } : {}),
        updatedAt: p.updatedAt,
      });
    }

    backupDocuments.push({
      id: assertSafeAssetId(doc.id),
      title: doc.title,
      folderId: doc.folderId ? assertSafeAssetId(doc.folderId) : null,
      tags: doc.tags,
      pageIds: doc.pageIds.length ? doc.pageIds : pageIds,
      ocrFullText: doc.ocrFullText,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }

  const payload: VaultBackupPayload = {
    app: VAULT_BACKUP_APP,
    schemaVersion: VAULT_BACKUP_SCHEMA_VERSION,
    exportedAt: now.getTime(),
    folders: backupFolders,
    signatures: backupSignatures,
    documents: backupDocuments,
    pages: backupPages,
    settings: extractPortableSettings(settings),
  };

  const datePart = now.toISOString().slice(0, 10);
  return {
    json: JSON.stringify(payload),
    fileName: `cscanner-backup-${datePart}.cscanner.json`,
    folderCount: backupFolders.length,
    docCount: backupDocuments.length,
    pageCount: backupPages.length,
    signatureCount: backupSignatures.length,
  };
}

function assertValidBase64(b64: unknown, label: string): string {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new Error(`Backup ${label} is missing image data`);
  }
  try {
    const bytes = base64ToUint8(b64);
    if (bytes.byteLength === 0) {
      throw new Error('empty');
    }
  } catch {
    throw new Error(`Backup ${label} contains corrupted image data`);
  }
  return b64;
}

export function parseAndValidateVaultBackup(
  rawJson: string,
): VaultBackupPayload {
  const parsed = safeJsonParse<unknown>(rawJson, null);
  if (!isPlainRecord(parsed) || containsForbiddenKeys(parsed)) {
    throw new Error('Selected file is not a valid CScanner backup.');
  }
  if (parsed.app !== VAULT_BACKUP_APP) {
    throw new Error('Selected file is not a CScanner backup.');
  }
  if (parsed.schemaVersion !== VAULT_BACKUP_SCHEMA_VERSION) {
    throw new Error('Unsupported backup version.');
  }

  if (
    !Array.isArray(parsed.folders) ||
    !Array.isArray(parsed.signatures) ||
    !Array.isArray(parsed.documents) ||
    !Array.isArray(parsed.pages)
  ) {
    throw new Error('Backup file is missing required sections.');
  }
  if (
    parsed.folders.length > 1000 ||
    parsed.signatures.length > 200 ||
    parsed.documents.length > 5000 ||
    parsed.pages.length > 20000
  ) {
    throw new Error('Backup file exceeds supported item limits.');
  }

  const folders: BackupFolderRecord[] = parsed.folders.map((rf) => {
    if (!isPlainRecord(rf) || typeof rf.name !== 'string') {
      throw new Error('Backup contains an invalid folder entry.');
    }
    return {
      id: assertSafeAssetId(String(rf.id ?? '')),
      name: rf.name.slice(0, 120) || 'Folder',
      createdAt: clampFinite(rf.createdAt, 0, 9e15, Date.now()),
      updatedAt: clampFinite(rf.updatedAt, 0, 9e15, Date.now()),
    };
  });

  const signatures: BackupSignatureRecord[] = parsed.signatures.map((rs) => {
    if (!isPlainRecord(rs) || typeof rs.svgPathData !== 'string') {
      throw new Error('Backup contains an invalid signature entry.');
    }
    const id = assertSafeAssetId(String(rs.id ?? ''));
    return {
      id,
      name: typeof rs.name === 'string' ? rs.name.slice(0, 100) : 'Signature',
      svgPathData: rs.svgPathData.slice(0, 200_000),
      pngBase64: assertValidBase64(rs.pngBase64, `signature ${id}`),
      width: Math.round(clampFinite(rs.width, 1, 4000, 300)),
      height: Math.round(clampFinite(rs.height, 1, 4000, 140)),
      createdAt: clampFinite(rs.createdAt, 0, 9e15, Date.now()),
    };
  });

  const documents: BackupDocumentRecord[] = parsed.documents.map((rd) => {
    if (!isPlainRecord(rd)) {
      throw new Error('Backup contains an invalid document entry.');
    }
    const id = assertSafeAssetId(String(rd.id ?? ''));
    const folderId =
      rd.folderId === null || rd.folderId === undefined
        ? null
        : assertSafeAssetId(String(rd.folderId));
    const tags = Array.isArray(rd.tags)
      ? rd.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 30)
      : [];
    const pageIds = Array.isArray(rd.pageIds)
      ? rd.pageIds.map((pid) => assertSafeAssetId(String(pid)))
      : [];

    return {
      id,
      title:
        typeof rd.title === 'string'
          ? rd.title.slice(0, 300) || 'Restored Scan'
          : 'Restored Scan',
      folderId,
      tags,
      pageIds,
      ocrFullText:
        typeof rd.ocrFullText === 'string'
          ? rd.ocrFullText.slice(0, 500_000)
          : '',
      createdAt: clampFinite(rd.createdAt, 0, 9e15, Date.now()),
      updatedAt: clampFinite(rd.updatedAt, 0, 9e15, Date.now()),
    };
  });

  const pages: BackupPageRecord[] = parsed.pages.map((rp, idx) => {
    if (!isPlainRecord(rp)) {
      throw new Error('Backup contains an invalid page entry.');
    }
    const id = assertSafeAssetId(String(rp.id ?? ''));
    const documentId = assertSafeAssetId(String(rp.documentId ?? ''));
    const rawFilter = rp.filter as FilterPreset;
    const filter: FilterPreset = VALID_FILTERS.has(rawFilter)
      ? rawFilter
      : 'original';
    const rawRot = rp.rotation as Page['rotation'];
    const rotation: Page['rotation'] = VALID_ROTATIONS.has(rawRot)
      ? rawRot
      : 0;
    const ocrDisplayMode: OcrDisplayMode =
      rp.ocrDisplayMode === 'overlay' ? 'overlay' : 'text';
    const ocrLanguage =
      typeof rp.ocrLanguage === 'string' &&
      VALID_OCR_LANGUAGES.has(rp.ocrLanguage as OcrLanguage)
        ? (rp.ocrLanguage as OcrLanguage)
        : undefined;

    return {
      id,
      documentId,
      orderIndex: Math.round(clampFinite(rp.orderIndex, 0, 5000, idx)),
      width: Math.round(clampFinite(rp.width, 1, 20000, 1000)),
      height: Math.round(clampFinite(rp.height, 1, 20000, 1400)),
      quad: sanitizeQuad(rp.quad),
      rotation,
      filter,
      brightness: clampFinite(rp.brightness, -100, 100, 0),
      contrast: clampFinite(rp.contrast, -100, 100, 0),
      ocrText:
        typeof rp.ocrText === 'string' ? rp.ocrText.slice(0, 100_000) : '',
      ocrBlocks: sanitizeOcrBlocks(rp.ocrBlocks),
      ocrDisplayMode,
      ...(ocrLanguage ? { ocrLanguage } : {}),
      annotations: sanitizeAnnotations(rp.annotations),
      originalBase64: assertValidBase64(rp.originalBase64, `page ${id}`),
      ...(rp.processedBase64 !== undefined
        ? {
            processedBase64: assertValidBase64(
              rp.processedBase64,
              `processed page ${id}`,
            ),
          }
        : {}),
      updatedAt: clampFinite(rp.updatedAt, 0, 9e15, Date.now()),
    };
  });

  const rawSettings = isPlainRecord(parsed.settings)
    ? extractPortableSettings(parsed.settings as Partial<AppSettings>)
    : {};

  return {
    app: VAULT_BACKUP_APP,
    schemaVersion: VAULT_BACKUP_SCHEMA_VERSION,
    exportedAt: clampFinite(parsed.exportedAt, 0, 9e15, Date.now()),
    folders,
    signatures,
    documents,
    pages,
    settings: rawSettings,
  };
}

/**
 * Non-destructively restores a validated backup into StorageAdapter: existing documents,
 * folders, and signatures on the device are preserved and only missing or newer items are merged.
 */
export async function restoreVaultBackup(
  adapter: StorageAdapter,
  rawJson: string,
): Promise<RestoreVaultBackupResult> {
  const payload = parseAndValidateVaultBackup(rawJson);

  const [existingFolders, existingDocs, existingSigs, currentSettings] =
    await Promise.all([
      adapter.listFolders({ includeDeleted: true }),
      adapter.listDocuments({ includeDeleted: true }),
      adapter.listSignatures(),
      adapter.getSettings(),
    ]);

  const folderMap = new Map(existingFolders.map((f) => [f.id, f]));
  const docMap = new Map(existingDocs.map((d) => [d.id, d]));
  const sigMap = new Map(existingSigs.map((s) => [s.id, s]));

  let foldersRestored = 0;
  for (const bf of payload.folders) {
    const prev = folderMap.get(bf.id);
    if (!prev || prev.deletedAt !== null || bf.updatedAt > prev.updatedAt) {
      const folder: Folder = {
        id: bf.id,
        name: bf.name,
        createdAt: bf.createdAt,
        updatedAt: bf.updatedAt,
        deletedAt: null,
      };
      await adapter.upsertFolder(folder);
      foldersRestored += 1;
    }
  }

  let signaturesRestored = 0;
  for (const bs of payload.signatures) {
    const prev = sigMap.get(bs.id);
    if (!prev || bs.createdAt > prev.createdAt) {
      const pngBytes = base64ToUint8(bs.pngBase64);
      const pngUri = await adapter.saveImageBytes(
        `sig_${bs.id}`,
        pngBytes,
        'png',
      );
      const sig: SavedSignature = {
        id: bs.id,
        name: bs.name,
        svgPathData: bs.svgPathData,
        pngUri,
        width: bs.width,
        height: bs.height,
        createdAt: bs.createdAt,
      };
      await adapter.upsertSignature(sig);
      signaturesRestored += 1;
    }
  }

  const pagesByDoc = new Map<string, BackupPageRecord[]>();
  for (const bp of payload.pages) {
    const list = pagesByDoc.get(bp.documentId);
    if (list) {
      list.push(bp);
    } else {
      pagesByDoc.set(bp.documentId, [bp]);
    }
  }

  let documentsRestored = 0;
  let pagesRestored = 0;

  for (const bd of payload.documents) {
    const prev = docMap.get(bd.id);
    if (prev && prev.deletedAt === null && bd.updatedAt <= prev.updatedAt) {
      continue;
    }

    const docPages = (pagesByDoc.get(bd.id) ?? []).sort(
      (a, b) => a.orderIndex - b.orderIndex,
    );
    const restoredPageIds: string[] = [];

    for (const bp of docPages) {
      const origBytes = base64ToUint8(bp.originalBase64);
      const origUri = await adapter.saveImageBytes(
        `orig_${bp.id}`,
        origBytes,
        'jpg',
      );
      let procUri = origUri;
      if (bp.processedBase64) {
        const procBytes = base64ToUint8(bp.processedBase64);
        procUri = await adapter.saveImageBytes(
          `proc_${bp.id}`,
          procBytes,
          'jpg',
        );
      }

      const page: Page = {
        id: bp.id,
        documentId: bd.id,
        orderIndex: bp.orderIndex,
        originalUri: origUri,
        processedUri: procUri,
        width: bp.width,
        height: bp.height,
        quad: bp.quad,
        rotation: bp.rotation,
        filter: bp.filter,
        brightness: bp.brightness,
        contrast: bp.contrast,
        ocrText: bp.ocrText,
        ocrBlocks: bp.ocrBlocks,
        ocrDisplayMode: bp.ocrDisplayMode ?? 'text',
        ...(bp.ocrLanguage ? { ocrLanguage: bp.ocrLanguage } : {}),
        annotations: bp.annotations,
        updatedAt: bp.updatedAt,
      };
      await adapter.upsertPage(page);
      restoredPageIds.push(page.id);
      pagesRestored += 1;
    }

    const doc: Document = {
      id: bd.id,
      title: bd.title,
      folderId: bd.folderId,
      tags: bd.tags,
      pageIds: restoredPageIds.length > 0 ? restoredPageIds : bd.pageIds,
      ocrFullText: bd.ocrFullText,
      createdAt: bd.createdAt,
      updatedAt: bd.updatedAt,
      deletedAt: null,
      syncStatus: 'pending',
    };
    await adapter.upsertDocument(doc);
    documentsRestored += 1;
  }

  if (Object.keys(payload.settings).length > 0) {
    const mergedSettings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      ...currentSettings,
      ...payload.settings,
    };
    await adapter.saveSettings(mergedSettings);
  }

  return {
    foldersRestored,
    documentsRestored,
    pagesRestored,
    signaturesRestored,
  };
}
