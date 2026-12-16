import type { InfodiaReportDoc } from '../types/infodia';

/**
 * Computes a stable, year-scoped Folio code for an INFODIA report.
 * Ordering is strictly per-year ascending by reportDate so adding historical
 * 2025 reports later never alters existing 2026+ folio numbers.
 */
export function computeInfodiaFolioCode(
  report: Pick<InfodiaReportDoc, 'reportId' | 'reportDate' | 'year'>,
  allReports?: InfodiaReportDoc[]
): string {
  const year = report.year || Number((report.reportDate || '').slice(0, 4)) || new Date().getFullYear();

  if (allReports && allReports.length > 0) {
    const sameYearSorted = allReports
      .filter((r) => r.year === year)
      .slice()
      .sort((a, b) => a.reportDate.localeCompare(b.reportDate));

    const idx = sameYearSorted.findIndex(
      (r) => r.reportId === report.reportId || r.reportDate === report.reportDate
    );

    if (idx >= 0) {
      return `${year}-${String(idx + 1).padStart(3, '0')}`;
    }
  }

  // Fallback to day-of-year if full list is unavailable
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(report.reportDate || '');
  if (match) {
    const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    const startOfYear = new Date(Date.UTC(Number(match[1]), 0, 1));
    const dayOfYear = Math.floor((dt.getTime() - startOfYear.getTime()) / 86400000) + 1;
    return `${year}-${String(Math.max(1, dayOfYear)).padStart(3, '0')}`;
  }

  return `${year}-001`;
}

export function formatInfodiaFolioLabel(
  report: Pick<InfodiaReportDoc, 'reportId' | 'reportDate' | 'year'>,
  allReports?: InfodiaReportDoc[]
): string {
  return `FOLIO N° ${computeInfodiaFolioCode(report, allReports)}`;
}
