import { createWorker, type Worker } from 'tesseract.js';
import { storage } from '../../storage/database.web';
import type { OcrBlock, OcrLanguage, OcrResult } from '../../types/models';
import { getOcrLanguageOption, normalizeOcrText } from './languages';

let activeLang: string | null = null;
let workerPromise: Promise<Worker> | null = null;

async function getOcrWorker(tesseractLang: string): Promise<Worker> {
  if (workerPromise && activeLang === tesseractLang) {
    return workerPromise;
  }
  const prev = workerPromise;
  activeLang = tesseractLang;
  let nextPromise!: Promise<Worker>;
  nextPromise = (async () => {
    if (prev) {
      try {
        const oldWorker = await prev;
        await oldWorker.terminate();
      } catch {
        // ignore termination failure on previous worker
      }
    }
    try {
      return await createWorker(tesseractLang);
    } catch (err) {
      if (workerPromise === nextPromise) {
        workerPromise = null;
        activeLang = null;
      }
      throw err;
    }
  })();
  workerPromise = nextPromise;
  return nextPromise;
}

async function getImageDimensions(blob: Blob): Promise<{ w: number; h: number }> {
  const bmp = await createImageBitmap(blob);
  const dims = { w: bmp.width, h: bmp.height };
  bmp.close();
  return dims;
}

export async function recognizeImageText(
  imageUri: string,
  language: OcrLanguage = 'auto',
): Promise<OcrResult> {
  const bytes = await storage.readImageBytes(imageUri);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'image/jpeg' });
  const { w, h } = await getImageDimensions(blob);

  const option = getOcrLanguageOption(language);
  const worker = await getOcrWorker(option.tesseractLang);
  const res = await worker.recognize(blob, {}, { blocks: true });

  const blocks: OcrBlock[] = [];
  const rawBlocks = res.data.blocks ?? [];
  for (const block of rawBlocks) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const text = normalizeOcrText(line.text ?? '');
        if (!text) continue;
        const b = line.bbox;
        blocks.push({
          text,
          originalText: text,
          x: Math.max(0, Math.min(1, b.x0 / Math.max(1, w))),
          y: Math.max(0, Math.min(1, b.y0 / Math.max(1, h))),
          width: Math.max(0.01, Math.min(1, (b.x1 - b.x0) / Math.max(1, w))),
          height: Math.max(0.01, Math.min(1, (b.y1 - b.y0) / Math.max(1, h))),
        });
      }
    }
  }

  return {
    fullText: normalizeOcrText(res.data.text ?? ''),
    blocks,
  };
}
