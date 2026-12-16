import { isNativeScannerAvailable, saveToDownloadsNative } from 'cscanner-mlkit';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { storage } from '../../storage';
import type {
  Document,
  ExportOptions,
  Page,
  QualityPreset,
  RedactAnnotation,
} from '../../types/models';
import { safeFileStem } from '../../utils/format';
import { reencodeJpegForExport } from '../image/processor';
import { buildPdfBytes, type PdfPageInput } from './pdfExporter';

const QUALITY_MAP: Record<QualityPreset, { maxDim: number; jpegQuality: number }> = {
  low: { maxDim: 1100, jpegQuality: 0.58 },
  medium: { maxDim: 1650, jpegQuality: 0.78 },
  high: { maxDim: 2400, jpegQuality: 0.92 },
};

function getPageRedactions(page: Page): RedactAnnotation[] {
  return page.annotations.filter(
    (a): a is RedactAnnotation => a.type === 'redact',
  );
}

export async function buildDocumentPdfBytes(
  _doc: Document,
  pages: Page[],
  options: ExportOptions,
): Promise<Uint8Array> {
  const { maxDim, jpegQuality } = QUALITY_MAP[options.quality];
  const signatures = await storage.listSignatures();
  const sigBytesMap: Record<string, Uint8Array> = {};
  for (const sig of signatures) {
    try {
      sigBytesMap[sig.id] = await storage.readImageBytes(sig.pngUri);
    } catch {
      // ignore deleted signature asset
    }
  }

  const pageInputs: PdfPageInput[] = [];
  for (const page of pages) {
    const targetMax = Math.min(maxDim, Math.max(page.width || maxDim, page.height || maxDim));
    const encoded = await reencodeJpegForExport(
      page.processedUri,
      targetMax,
      jpegQuality,
      getPageRedactions(page),
      page.ocrDisplayMode === 'overlay' ? page.ocrBlocks : undefined,
    );
    pageInputs.push({
      jpegBytes: encoded.bytes,
      width: encoded.width,
      height: encoded.height,
      ocrBlocks: options.includeOcrLayer ? page.ocrBlocks : undefined,
      annotations: page.annotations,
      signatureImages: sigBytesMap,
    });
  }

  return buildPdfBytes(pageInputs, options);
}

export async function exportAndShareDocument(
  doc: Document,
  pages: Page[],
  options: ExportOptions,
): Promise<{ fileName: string; byteLength: number }> {
  const stem = safeFileStem(doc.title);

  if (options.format === 'pdf') {
    const pdfBytes = await buildDocumentPdfBytes(doc, pages, options);
    const fileName = `${stem}.pdf`;
    const file = new File(Paths.cache, fileName);
    file.create({ intermediates: true, overwrite: true });
    await file.write(pdfBytes);

    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Share ${fileName}`,
        });
      }
    } finally {
      try {
        if (file.exists) file.delete();
      } catch {
        // ignore temp cache cleanup errors
      }
    }
    return { fileName, byteLength: pdfBytes.byteLength };
  }

  // JPEG export (burns redactions and cleans cache export temp files after sharing)
  const { maxDim, jpegQuality } = QUALITY_MAP[options.quality];
  let totalBytes = 0;
  let lastFileName = `${stem}.jpg`;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const encoded = await reencodeJpegForExport(
      page.processedUri,
      maxDim,
      jpegQuality,
      getPageRedactions(page),
      page.ocrDisplayMode === 'overlay' ? page.ocrBlocks : undefined,
    );
    const suffix = pages.length > 1 ? `_p${i + 1}` : '';
    lastFileName = `${stem}${suffix}.jpg`;
    const file = new File(Paths.cache, lastFileName);
    file.create({ intermediates: true, overwrite: true });
    await file.write(encoded.bytes);
    totalBytes += encoded.bytes.byteLength;
    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'image/jpeg',
          dialogTitle: `Share ${lastFileName}`,
        });
      }
    } finally {
      try {
        if (file.exists) file.delete();
      } catch {
        // ignore temp cache cleanup errors
      }
    }
  }
  return { fileName: lastFileName, byteLength: totalBytes };
}

export async function saveDocumentToDevice(
  doc: Document,
  pages: Page[],
  options: ExportOptions,
): Promise<{ fileName: string; byteLength: number; savedLocation: string }> {
  const stem = safeFileStem(doc.title);

  if (options.format === 'pdf') {
    const pdfBytes = await buildDocumentPdfBytes(doc, pages, options);
    const fileName = `${stem}.pdf`;
    const file = new File(Paths.cache, fileName);
    file.create({ intermediates: true, overwrite: true });
    await file.write(pdfBytes);

    try {
      if (isNativeScannerAvailable()) {
        try {
          const saved = await saveToDownloadsNative({
            sourceUri: file.uri,
            fileName,
            mimeType: 'application/pdf',
          });
          return {
            fileName: saved.fileName,
            byteLength: pdfBytes.byteLength,
            savedLocation: saved.savedPath,
          };
        } catch {
          // Fall back to system share/save dialog on older Android versions
        }
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Save ${fileName}`,
        });
      }
      return {
        fileName,
        byteLength: pdfBytes.byteLength,
        savedLocation: 'Device',
      };
    } finally {
      try {
        if (file.exists) file.delete();
      } catch {
        // ignore temp cache cleanup errors
      }
    }
  }

  const res = await exportAndShareDocument(doc, pages, options);
  return { ...res, savedLocation: 'Device' };
}
