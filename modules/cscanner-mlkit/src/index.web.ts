import { isNativeScannerAvailable } from './index';

export type {
  ComposeExportImageNativeParams,
  PickBackupFileResult,
  ProcessImageNativeParams,
  SaveToDownloadsResult,
  ScanDocumentResult,
  ScannedPageNative,
} from './index';
export { isNativeScannerAvailable };

export async function scanDocumentNative() {
  throw new Error('Native ML Kit scanner is not available on web');
}

export async function recognizeTextNative(_imageUri: string, _language?: string) {
  throw new Error('Native ML Kit OCR is not available on web');
}

export async function processImageNative() {
  throw new Error('Native image processor is not available on web');
}

export async function composeExportImageNative() {
  throw new Error('Native export image composer is not available on web');
}

export async function saveToDownloadsNative() {
  throw new Error('Native Downloads saver is not available on web');
}

export async function pickBackupFileNative() {
  throw new Error('Native backup picker is not available on web');
}

export async function composeIdCardNative() {
  throw new Error('Native ID card composer is not available on web');
}
