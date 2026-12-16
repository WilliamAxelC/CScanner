import type { OcrBlock, OcrLanguage } from '../../types/models';

export type NativeMlkitScript =
  | 'auto'
  | 'latin'
  | 'chinese'
  | 'japanese'
  | 'korean'
  | 'devanagari';

export interface OcrLanguageOption {
  id: OcrLanguage;
  label: string;
  shortLabel: string;
  tesseractLang: string;
  nativeScript: NativeMlkitScript;
}

export const OCR_LANGUAGES: OcrLanguageOption[] = [
  {
    id: 'auto',
    label: 'Auto (EN + 中文)',
    shortLabel: 'Auto',
    tesseractLang: 'chi_sim+eng',
    nativeScript: 'auto',
  },
  {
    id: 'zh-hans',
    label: 'Mandarin Simplified (简体中文)',
    shortLabel: '简体中文',
    tesseractLang: 'chi_sim+eng',
    nativeScript: 'chinese',
  },
  {
    id: 'zh-hant',
    label: 'Mandarin Traditional (繁體中文)',
    shortLabel: '繁體中文',
    tesseractLang: 'chi_tra+eng',
    nativeScript: 'chinese',
  },
  {
    id: 'en',
    label: 'English / Latin',
    shortLabel: 'English',
    tesseractLang: 'eng',
    nativeScript: 'latin',
  },
  {
    id: 'ja',
    label: 'Japanese (日本語)',
    shortLabel: '日本語',
    tesseractLang: 'jpn+eng',
    nativeScript: 'japanese',
  },
  {
    id: 'ko',
    label: 'Korean (한국어)',
    shortLabel: '한국어',
    tesseractLang: 'kor+eng',
    nativeScript: 'korean',
  },
  {
    id: 'hi',
    label: 'Hindi / Devanagari (हिन्दी)',
    shortLabel: 'हिन्दी',
    tesseractLang: 'hin+eng',
    nativeScript: 'devanagari',
  },
  {
    id: 'es',
    label: 'Spanish (Español)',
    shortLabel: 'Español',
    tesseractLang: 'spa+eng',
    nativeScript: 'latin',
  },
  {
    id: 'fr',
    label: 'French (Français)',
    shortLabel: 'Français',
    tesseractLang: 'fra+eng',
    nativeScript: 'latin',
  },
  {
    id: 'de',
    label: 'German (Deutsch)',
    shortLabel: 'Deutsch',
    tesseractLang: 'deu+eng',
    nativeScript: 'latin',
  },
  {
    id: 'id',
    label: 'Indonesian (Bahasa)',
    shortLabel: 'Bahasa',
    tesseractLang: 'ind+eng',
    nativeScript: 'latin',
  },
  {
    id: 'vi',
    label: 'Vietnamese (Tiếng Việt)',
    shortLabel: 'Tiếng Việt',
    tesseractLang: 'vie+eng',
    nativeScript: 'latin',
  },
];

export function getOcrLanguageOption(lang?: OcrLanguage): OcrLanguageOption {
  return OCR_LANGUAGES.find((l) => l.id === lang) ?? OCR_LANGUAGES[0];
}

const CJK_PAIR_SPACE_RE =
  /([\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff])[ \t]+(?=[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff])/g;

/**
 * Normalizes OCR output by stripping trailing spaces per line and collapsing
 * spurious horizontal spaces inserted between adjacent CJK characters.
 */
export function normalizeOcrText(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(CJK_PAIR_SPACE_RE, '$1').trim())
    .join('\n')
    .trim();
}

/**
 * Joins OCR block lines into a normalized plain-text transcript.
 */
export function combineOcrBlocksToText(blocks: OcrBlock[]): string {
  return blocks
    .map((b) => b.text.trim())
    .filter(Boolean)
    .join('\n');
}

function isWideGlyph(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return (
    (cp >= 0x3000 && cp <= 0x9fff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xff00 && cp <= 0xffef)
  );
}

/**
 * Calculates a readable font size that fits inside a normalized box rendered at (boxW, boxH).
 */
export function computeOverlayFontSize(
  text: string,
  boxW: number,
  boxH: number,
): number {
  const safeW = Math.max(8, boxW);
  const safeH = Math.max(8, boxH);
  let fontSize = Math.min(42, Math.max(7, safeH * 0.76));

  let emUnits = 0;
  for (const ch of text) {
    emUnits += isWideGlyph(ch) ? 1.0 : 0.58;
  }
  const estimatedWidth = Math.max(1, emUnits) * fontSize;
  const maxAllowedW = safeW * 0.96;
  if (estimatedWidth > maxAllowedW) {
    fontSize = Math.max(7, fontSize * (maxAllowedW / estimatedWidth));
  }
  return fontSize;
}
