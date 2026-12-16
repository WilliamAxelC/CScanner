import { describe, expect, it } from 'vitest';
import {
  OCR_LANGUAGES,
  combineOcrBlocksToText,
  computeOverlayFontSize,
  getOcrLanguageOption,
  normalizeOcrText,
} from '../services/ocr/languages';
import { filterRedactedOcrBlocks } from '../services/pdf/pdfExporter';

describe('OCR Language Catalog & Direct Replacement Helpers', () => {
  it('maps Mandarin, CJK, Devanagari, and Latin language options accurately', () => {
    expect(OCR_LANGUAGES.length).toBe(12);
    expect(getOcrLanguageOption('auto')).toMatchObject({
      tesseractLang: 'chi_sim+eng',
      nativeScript: 'auto',
    });
    expect(getOcrLanguageOption('zh-hans')).toMatchObject({
      tesseractLang: 'chi_sim+eng',
      nativeScript: 'chinese',
    });
    expect(getOcrLanguageOption('zh-hant')).toMatchObject({
      tesseractLang: 'chi_tra+eng',
      nativeScript: 'chinese',
    });
    expect(getOcrLanguageOption('ja')).toMatchObject({
      tesseractLang: 'jpn+eng',
      nativeScript: 'japanese',
    });
    expect(getOcrLanguageOption('ko')).toMatchObject({
      tesseractLang: 'kor+eng',
      nativeScript: 'korean',
    });
    expect(getOcrLanguageOption('hi')).toMatchObject({
      tesseractLang: 'hin+eng',
      nativeScript: 'devanagari',
    });
    expect(getOcrLanguageOption('en')).toMatchObject({
      tesseractLang: 'eng',
      nativeScript: 'latin',
    });
    expect(getOcrLanguageOption(undefined).id).toBe('auto');
  });

  it('normalizes spurious Tesseract spaces between CJK characters while keeping Latin spaces', () => {
    expect(normalizeOcrText('  发 票   金 额: 100.00 RMB  \n  欢 迎 光 临  ')).toBe(
      '发票金额: 100.00 RMB\n欢迎光临',
    );
    expect(normalizeOcrText('請求書 No. 42 東京 渋谷')).toBe(
      '請求書 No. 42 東京渋谷',
    );
    expect(normalizeOcrText('Hello   World')).toBe('Hello   World');
  });

  it('combines OCR blocks into normalized plain text', () => {
    const joined = combineOcrBlocksToText([
      { text: '  发票抬头  ', x: 0.1, y: 0.1, width: 0.3, height: 0.05 },
      { text: '   ', x: 0.1, y: 0.2, width: 0.3, height: 0.05 },
      { text: 'Total: ¥1,200', x: 0.1, y: 0.3, width: 0.3, height: 0.05 },
    ]);
    expect(joined).toBe('发票抬头\nTotal: ¥1,200');
  });

  it('computes bounded overlay font sizes for both Mandarin and Latin text', () => {
    const shortMandarin = computeOverlayFontSize('发票', 120, 28);
    const longMandarin = computeOverlayFontSize('中华人民共和国增值税专用发票', 120, 28);
    expect(shortMandarin).toBeGreaterThan(longMandarin);
    expect(longMandarin).toBeGreaterThanOrEqual(7);
    expect(shortMandarin).toBeLessThanOrEqual(42);
  });

  it('filters redacted Mandarin OCR blocks from direct replacement overlays', () => {
    const visible = filterRedactedOcrBlocks(
      [
        { text: '身份证号 110101', x: 0.1, y: 0.2, width: 0.4, height: 0.05 },
        { text: '合计金额 ¥500', x: 0.1, y: 0.7, width: 0.4, height: 0.05 },
      ],
      [
        {
          id: 'red-zh',
          type: 'redact',
          x: 0.08,
          y: 0.18,
          width: 0.45,
          height: 0.09,
          color: '#000000',
        },
      ],
    );
    expect(visible.map((b) => b.text)).toEqual(['合计金额 ¥500']);
  });
});
