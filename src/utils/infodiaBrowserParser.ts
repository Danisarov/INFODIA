import type { InfodiaReportPayload } from '../types/infodia';
import {
  normalizeInfodiaReport,
  tryParseInfodiaExcelWithXlsx,
  tryParseInfodiaPdfWithPdfJs,
  type PdfJsLike,
} from './infodiaParserCore';

export async function parseInfodiaFileInBrowser(file: File): Promise<InfodiaReportPayload> {
  const lower = file.name.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || file.type.includes('pdf');
  const isExcel =
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsm') ||
    lower.endsWith('.csv') ||
    file.type.includes('spreadsheet') ||
    file.type.includes('excel') ||
    file.type.includes('csv');

  if (!isPdf && !isExcel) {
    throw new Error('Formato no soportado. Sube un archivo PDF (.pdf) o Excel (.xlsx, .xls, .csv).');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (isExcel) {
    const xlsxModule = await import('xlsx');
    const xlsxCandidate = (xlsxModule as unknown as { default?: typeof import('xlsx') }).default;
    const xlsx = (xlsxCandidate && typeof xlsxCandidate.read === 'function'
      ? xlsxCandidate
      : xlsxModule) as typeof import('xlsx');
    const parsed = tryParseInfodiaExcelWithXlsx(xlsx, bytes, file.name);
    if (!parsed) {
      throw new Error('No se encontraron tablas INFODIA reconocibles en este archivo Excel.');
    }
    return normalizeInfodiaReport(parsed, file.name, 'excel');
  }

  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  if (pdfjs.GlobalWorkerOptions && workerMod?.default) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  }

  const parsed = await tryParseInfodiaPdfWithPdfJs(
    pdfjs as unknown as PdfJsLike,
    bytes,
    file.name
  );
  if (!parsed) {
    throw new Error('No se pudo extraer texto estructurado del PDF INFODIA.');
  }
  return normalizeInfodiaReport(parsed, file.name, 'pdf');
}
