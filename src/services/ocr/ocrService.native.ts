import { isNativeScannerAvailable, recognizeTextNative } from 'cscanner-mlkit';
import type { OcrLanguage, OcrResult } from '../../types/models';
import { getOcrLanguageOption, normalizeOcrText } from './languages';

export async function recognizeImageText(
  imageUri: string,
  language: OcrLanguage = 'auto',
): Promise<OcrResult> {
  if (!isNativeScannerAvailable()) {
    return {
      fullText: '',
      blocks: [],
    };
  }
  const option = getOcrLanguageOption(language);
  const raw = await recognizeTextNative(imageUri, option.nativeScript);
  return {
    fullText: normalizeOcrText(raw.fullText ?? ''),
    blocks: (raw.blocks ?? [])
      .map((b) => {
        const text = normalizeOcrText(b.text ?? '');
        return {
          ...b,
          text,
          originalText: text,
        };
      })
      .filter((b) => Boolean(b.text)),
  };
}
