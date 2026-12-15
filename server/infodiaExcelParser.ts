import { createRequire } from 'module';
import {
  inferDateFromFileName,
  normalizeInfodiaReport,
  parseDateIso,
  parseInfodiaGrid,
  tryParseInfodiaExcelWithXlsx,
  tryParseInfodiaPdfWithPdfJs,
  type PdfJsLike,
} from '../src/utils/infodiaParserCore.ts';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx') as typeof import('xlsx');

export { inferDateFromFileName, normalizeInfodiaReport, parseInfodiaGrid };

export function parseDateIsoWithXlsx(val: unknown): string | null {
  return parseDateIso(val, XLSX);
}

export function tryParseInfodiaExcel(buffer: Buffer, fileName: string): Record<string, unknown> | null {
  const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return tryParseInfodiaExcelWithXlsx(XLSX, bytes, fileName);
}

export async function tryParseInfodiaPdf(buffer: Buffer, fileName: string): Promise<Record<string, unknown> | null> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return tryParseInfodiaPdfWithPdfJs(pdfjs as unknown as PdfJsLike, bytes, fileName);
}
