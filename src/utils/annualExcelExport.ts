import * as XLSX from 'xlsx';
import {
  MONTH_NAMES_ES,
  type InfodiaReportDoc,
} from '../types/infodia';
import { analyzePamQth, normalizePamQthCode } from './chileCoastQth';
import { computeInfodiaFolioCode } from './folio';
import {
  CANONICAL_PAM_ORDER,
  normalizePamCanonicalName,
  sortCanonicalPamNames,
} from './pamColors';

export interface AnnualDatabaseExportOptions {
  focusYear: number;
  selectedYear: number | 'all';
  allReports?: InfodiaReportDoc[];
}

export interface AnnualDatabaseExportResult {
  fileName: string;
  reportCount: number;
  sheetCount: number;
  totalGeneralAnual: number;
  yearsIncluded: number[];
}

function roundNum(value: number | undefined | null, decimals = 3): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function autoSizeWorksheetColumns(ws: XLSX.WorkSheet, rows: Array<Array<string | number | null | undefined>>) {
  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const widths: number[] = new Array(maxCols).fill(11);

  rows.forEach((row, rIdx) => {
    // Ignore top banner rows (rows 0..2) so title banners don't blow up column A width
    if (rIdx < 3) return;
    row.forEach((cell, cIdx) => {
      if (cell === null || cell === undefined) return;
      const text = typeof cell === 'number' ? formatPreviewNum(cell) : String(cell);
      const len = text.length;
      if (len + 3 > widths[cIdx]) {
        widths[cIdx] = Math.min(46, len + 3);
      }
    });
  });

  ws['!cols'] = widths.map((wch) => ({ wch }));
}

function formatPreviewNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function applyNumericFormats(
  ws: XLSX.WorkSheet,
  startRow: number,
  endRow: number,
  colFormats: Record<number, string>
) {
  for (let r = startRow; r <= endRow; r++) {
    for (const [colStr, zFmt] of Object.entries(colFormats)) {
      const c = Number(colStr);
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && cell.t === 'n') {
        cell.z = zFmt;
      }
    }
  }
}

function sumDescargasForReport(report: InfodiaReportDoc) {
  return report.descargasPam.reduce(
    (acc, d) => ({
      anunciado: acc.anunciado + (d.anunciado || 0),
      capturaReal: acc.capturaReal + (d.capturaTon || 0),
      foodCorp: acc.foodCorp + (d.foodCorp || 0),
      islaQuihua: acc.islaQuihua + (d.islaQuihua || 0),
      landes: acc.landes + (d.landes || 0),
      congelado: acc.congelado + (d.congelado || 0),
    }),
    { anunciado: 0, capturaReal: 0, foodCorp: 0, islaQuihua: 0, landes: 0, congelado: 0 }
  );
}

function getLatestArtesanalDia(report: InfodiaReportDoc) {
  if (!report.artesanalesDiarios || report.artesanalesDiarios.length === 0) {
    return { fecha: report.reportDate, lota: 0, sVicente: 0, ttp: 0, jibia: 0, total: 0 };
  }
  const latest = report.artesanalesDiarios[report.artesanalesDiarios.length - 1];
  return {
    fecha: latest.fecha || report.reportDate,
    lota: latest.lota || 0,
    sVicente: latest.sVicente || 0,
    ttp: latest.ttp || 0,
    jibia: latest.jibia || 0,
    total: latest.total || (latest.lota || 0) + (latest.sVicente || 0) + (latest.ttp || 0) + (latest.jibia || 0),
  };
}

function getPamTotalsMap(report: InfodiaReportDoc): Map<string, { mes: number; anual: number; mareas: number }> {
  const map = new Map<string, { mes: number; anual: number; mareas: number }>();
  report.pamFleet.forEach((v) => {
    const canonical = normalizePamCanonicalName(v.pam);
    if (!canonical) return;
    const prev = map.get(canonical) || { mes: 0, anual: 0, mareas: 0 };
    const vMes = (v.jurelMensual || 0) + (v.cabMensual || 0) + (v.otrosMensual || 0);
    map.set(canonical, {
      mes: prev.mes + vMes,
      anual: Math.max(prev.anual, v.totalAnual || 0),
      mareas: Math.max(prev.mareas, v.mareasAnuales || 0),
    });
  });
  return map;
}

export function buildAnnualInfodiaWorkbook(
  sourceReports: InfodiaReportDoc[],
  options: AnnualDatabaseExportOptions
): {
  wb: XLSX.WorkBook;
  meta: AnnualDatabaseExportResult;
} {
  const allReferenceReports = options.allReports && options.allReports.length > 0 ? options.allReports : sourceReports;
  const uniqueYearsInInput = Array.from(new Set(sourceReports.map((r) => r.year))).sort((a, b) => a - b);

  // If a specific year is selected OR only one year exists, scope to focusYear;
  // if 'all' is selected across multiple years, include all years chronologically.
  const targetReports = (
    options.selectedYear === 'all' && uniqueYearsInInput.length > 1
      ? sourceReports
      : sourceReports.filter((r) => r.year === options.focusYear)
  )
    .slice()
    .sort((a, b) => a.reportDate.localeCompare(b.reportDate));

  const yearsIncluded = Array.from(new Set(targetReports.map((r) => r.year))).sort((a, b) => a - b);
  const yearTag =
    yearsIncluded.length > 1
      ? `${yearsIncluded[0]}_${yearsIncluded[yearsIncluded.length - 1]}`
      : String(yearsIncluded[0] || options.focusYear);

  const firstReport = targetReports[0];
  const lastReport = targetReports[targetReports.length - 1];
  const companyLabel = lastReport?.companyName || 'ALIMAR S.A.';

  // Group latest report per year for multi-year annual closing sums
  const latestByYear = new Map<number, InfodiaReportDoc>();
  targetReports.forEach((r) => {
    const existing = latestByYear.get(r.year);
    if (!existing || r.reportDate >= existing.reportDate) {
      latestByYear.set(r.year, r);
    }
  });
  const closingAnnualReports = Array.from(latestByYear.values()).sort((a, b) => a.year - b.year);
  const closingTotals = closingAnnualReports.reduce(
    (acc, r) => ({
      totalGeneralAnual: acc.totalGeneralAnual + (r.summary.totalGeneralAnual || 0),
      totalIndustrialAnual: acc.totalIndustrialAnual + (r.summary.totalIndustrialAnual || 0),
      totalArtesanalAnual: acc.totalArtesanalAnual + (r.summary.totalArtesanalAnual || 0),
      harinaTonAno: acc.harinaTonAno + (r.summary.harinaTonAno || 0),
      aceiteTonAno: acc.aceiteTonAno + (r.summary.aceiteTonAno || 0),
      congeladoAnual: acc.congeladoAnual + (r.summary.congeladoAnual || 0),
      indJurel: acc.indJurel + (r.capturasAnuales.jurel || 0),
      indCaballa: acc.indCaballa + (r.capturasAnuales.caballa || 0),
      indAsOtros: acc.indAsOtros + (r.capturasAnuales.asYOtros || 0),
      artJibia: acc.artJibia + (r.capturasAnuales.jibiaArtesanal || 0),
      artJurel: acc.artJurel + (r.capturasAnuales.artesanalJurel || 0),
      artAS: acc.artAS + (r.capturasAnuales.artesanalAS || 0),
      artMote: acc.artMote + (r.capturasAnuales.artesanalMote || 0),
      artFA: acc.artFA + (r.capturasAnuales.artesanalFA || 0),
      anoLota: acc.anoLota + (r.artesanalesTotales.anoLota || 0),
      anoSVicente: acc.anoSVicente + (r.artesanalesTotales.anoSVicente || 0),
      anoTtp: acc.anoTtp + (r.artesanalesTotales.anoTtp || 0),
      anoJibia: acc.anoJibia + (r.artesanalesTotales.anoJibia || 0),
      anoArtTotal: acc.anoArtTotal + (r.artesanalesTotales.anoTotal || 0),
    }),
    {
      totalGeneralAnual: 0,
      totalIndustrialAnual: 0,
      totalArtesanalAnual: 0,
      harinaTonAno: 0,
      aceiteTonAno: 0,
      congeladoAnual: 0,
      indJurel: 0,
      indCaballa: 0,
      indAsOtros: 0,
      artJibia: 0,
      artJurel: 0,
      artAS: 0,
      artMote: 0,
      artFA: 0,
      anoLota: 0,
      anoSVicente: 0,
      anoTtp: 0,
      anoJibia: 0,
      anoArtTotal: 0,
    }
  );

  const wb = XLSX.utils.book_new();

  // =========================================================================
  // SHEET 1: BD_INFODIA_Dia_a_Dia (Consolidated day-by-day database highlighting Fechas, Capturas & Totales)
  // =========================================================================
  const s1Groups: Array<{ label: string; cols: string[] }> = [
    {
      label: 'FECHAS E IDENTIFICACIÓN DEL INFODIA',
      cols: [
        'Fecha_INFODIA',
        'Fecha_Anterior',
        'Dia',
        'Mes_Nombre',
        'Mes_Num',
        'Ano',
        'Folio',
        'Empresa',
        'Formato',
        'Archivo_Origen',
      ],
    },
    {
      label: 'TOTALES GENERALES Y ACUMULADOS (TON)',
      cols: [
        'Total_Mes_General_t',
        'Total_Industrial_Mes_t',
        'Total_Artesanal_Mes_t',
        'Total_Anual_Acumulado_t',
        'Industrial_Anual_t',
        'Artesanal_Anual_t',
        'Avance_Cuota_Ind_Pct',
      ],
    },
    {
      label: 'CAPTURAS DEL MES POR ESPECIE (TON)',
      cols: [
        'Mes_Ind_Jurel_t',
        'Mes_Ind_Caballa_t',
        'Mes_Ind_AS_Otros_t',
        'Mes_Art_Jurel_t',
        'Mes_Art_Jibia_t',
        'Mes_Art_Mote_t',
        'Mes_Art_Anchoa_SComun_t',
        'Mes_Art_FA_t',
      ],
    },
    {
      label: 'CAPTURAS ANUALES ACUMULADAS (TON)',
      cols: [
        'Ano_Ind_Jurel_t',
        'Ano_Ind_Caballa_t',
        'Ano_Ind_AS_Otros_t',
        'Ano_Art_Jibia_t',
        'Ano_Art_Jurel_t',
        'Ano_Art_AS_t',
        'Ano_Art_Mote_t',
        'Ano_Art_FA_t',
      ],
    },
    {
      label: 'PRODUCCIÓN PLANTA (HARINA, ACEITE, CONGELADO)',
      cols: [
        'Harina_Mes_t',
        'Harina_Mes_Pct',
        'Harina_Ano_t',
        'Harina_Ano_Pct',
        'Aceite_Mes_t',
        'Aceite_Mes_Pct',
        'Aceite_Ano_t',
        'Aceite_Ano_Pct',
        'Congelado_Mes_t',
        'Congelado_Ano_t',
      ],
    },
    {
      label: 'CUOTAS Y SALDOS POR PESCAR (TON)',
      cols: [
        'Cuota_Jurel_LTP_AB_t',
        'Jurel_OROP_PS_t',
        'Total_Jurel_Cuota_t',
        'Por_Pescar_Jurel_t',
        'Cuota_AS_VX_t',
        'Cuota_A_IIIIV_t',
        'Por_Pescar_AS_t',
        'Cuota_Art_RAE_t',
        'Art_Cesion_Ind_t',
        'Art_Compra_t',
        'Total_Art_SA_t',
        'Por_Pescar_Artesanal_t',
      ],
    },
    {
      label: 'DESCARGAS DEL DÍA Y ACUMULADO POR PAM PROPIA (TON)',
      cols: [
        'Descarga_PAM_Anunciado_t',
        'Descarga_PAM_Real_t',
        'Descarga_FoodCorp_t',
        'Descarga_IslaQuihua_t',
        'Descarga_Landes_t',
        'Descarga_Congelado_t',
        'Art_Dia_Lota_t',
        'Art_Dia_SVicente_t',
        'Art_Dia_TTP_t',
        'Art_Dia_Jibia_t',
        'Art_Dia_Total_t',
        'Art_Mes_Total_t',
        'Art_Ano_Total_t',
        'PAM_VICHUQUEN_II_Anual_t',
        'PAM_QUERELEMA_Anual_t',
        'PAM_DON_MANUEL_Anual_t',
        'PAM_PANILONCO_Anual_t',
        'Naves_PAM_Reportadas',
        'Naves_Flota_Terceros',
      ],
    },
  ];

  const s1ColHeaders = s1Groups.flatMap((g) => g.cols);
  const s1TotalCols = s1ColHeaders.length;
  const s1GroupHeaderRow: string[] = new Array(s1TotalCols).fill('');
  const s1Merges: XLSX.Range[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(18, s1TotalCols - 1) } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.min(18, s1TotalCols - 1) } },
  ];

  let groupColCursor = 0;
  s1Groups.forEach((g) => {
    s1GroupHeaderRow[groupColCursor] = g.label;
    if (g.cols.length > 1) {
      s1Merges.push({
        s: { r: 3, c: groupColCursor },
        e: { r: 3, c: groupColCursor + g.cols.length - 1 },
      });
    }
    groupColCursor += g.cols.length;
  });

  const s1Rows: Array<Array<string | number>> = [
    [`BASE DE DATOS ANUAL INFODIA · REGISTRO DÍA A DÍA (${yearsIncluded.join(' - ') || options.focusYear})`],
    [
      `${companyLabel} | Reportes consolidados: ${targetReports.length} | Rango de fechas: ${
        firstReport?.reportDate || '—'
      } al ${lastReport?.reportDate || '—'} | Destacando Fechas, Capturas y Totales`,
    ],
    [],
    s1GroupHeaderRow,
    s1ColHeaders,
  ];

  const sumDaily = {
    descAnunciado: 0,
    descReal: 0,
    descFoodCorp: 0,
    descIslaQuihua: 0,
    descLandes: 0,
    descCong: 0,
    artLota: 0,
    artSV: 0,
    artTtp: 0,
    artJibia: 0,
    artTotal: 0,
  };

  targetReports.forEach((r) => {
    const folio = computeInfodiaFolioCode(r, allReferenceReports);
    const descSum = sumDescargasForReport(r);
    const artDia = getLatestArtesanalDia(r);
    const pamMap = getPamTotalsMap(r);

    sumDaily.descAnunciado += descSum.anunciado;
    sumDaily.descReal += descSum.capturaReal;
    sumDaily.descFoodCorp += descSum.foodCorp;
    sumDaily.descIslaQuihua += descSum.islaQuihua;
    sumDaily.descLandes += descSum.landes;
    sumDaily.descCong += descSum.congelado;
    sumDaily.artLota += artDia.lota;
    sumDaily.artSV += artDia.sVicente;
    sumDaily.artTtp += artDia.ttp;
    sumDaily.artJibia += artDia.jibia;
    sumDaily.artTotal += artDia.total;

    s1Rows.push([
      r.reportDate,
      r.prevDate || '',
      r.day,
      MONTH_NAMES_ES[r.month - 1] || String(r.month),
      r.month,
      r.year,
      folio,
      r.companyName,
      r.sourceFormat.toUpperCase(),
      r.sourceFileName,

      roundNum(r.summary.totalGeneralMes),
      roundNum(r.summary.totalIndustrialMes),
      roundNum(r.summary.totalArtesanalMes),
      roundNum(r.summary.totalGeneralAnual),
      roundNum(r.summary.totalIndustrialAnual),
      roundNum(r.summary.totalArtesanalAnual),
      roundNum(r.summary.avanceCuotaIndustrialPct, 2),

      roundNum(r.capturasMes.industrialJurel),
      roundNum(r.capturasMes.industrialCaballa),
      roundNum(r.capturasMes.industrialAsOtros),
      roundNum(r.capturasMes.artesanalJurel),
      roundNum(r.capturasMes.artesanalJibia),
      roundNum(r.capturasMes.artesanalMote),
      roundNum(r.capturasMes.artesanalAnchoaSComun),
      roundNum(r.capturasMes.artesanalFaunaAcompanante),

      roundNum(r.capturasAnuales.jurel),
      roundNum(r.capturasAnuales.caballa),
      roundNum(r.capturasAnuales.asYOtros),
      roundNum(r.capturasAnuales.jibiaArtesanal),
      roundNum(r.capturasAnuales.artesanalJurel),
      roundNum(r.capturasAnuales.artesanalAS),
      roundNum(r.capturasAnuales.artesanalMote),
      roundNum(r.capturasAnuales.artesanalFA),

      roundNum(r.summary.harinaTonMes),
      roundNum(r.summary.harinaPctMes, 2),
      roundNum(r.summary.harinaTonAno),
      roundNum(r.summary.harinaPctAno, 2),
      roundNum(r.summary.aceiteTonMes),
      roundNum(r.summary.aceitePctMes, 2),
      roundNum(r.summary.aceiteTonAno),
      roundNum(r.summary.aceitePctAno, 2),
      roundNum(r.summary.congeladoMes),
      roundNum(r.summary.congeladoAnual),

      roundNum(r.cuotas.cuotaJurelLtpAB),
      roundNum(r.cuotas.jurelOropPs),
      roundNum(r.cuotas.totalJurelCuota),
      roundNum(r.cuotas.porPescarJurel),
      roundNum(r.cuotas.cuotaAsVX),
      roundNum(r.cuotas.cuotaAIIIIV),
      roundNum(r.cuotas.porPescarAs),
      roundNum(r.cuotas.cuotaArtesanalRae),
      roundNum(r.cuotas.artesanalCesionIndustrial),
      roundNum(r.cuotas.artesanalCompra),
      roundNum(r.cuotas.totalArtesanalSA),
      roundNum(r.cuotas.porPescarArtesanal),

      roundNum(descSum.anunciado),
      roundNum(descSum.capturaReal),
      roundNum(descSum.foodCorp),
      roundNum(descSum.islaQuihua),
      roundNum(descSum.landes),
      roundNum(descSum.congelado),
      roundNum(artDia.lota),
      roundNum(artDia.sVicente),
      roundNum(artDia.ttp),
      roundNum(artDia.jibia),
      roundNum(artDia.total),
      roundNum(r.artesanalesTotales.mesTotal),
      roundNum(r.artesanalesTotales.anoTotal),
      roundNum(pamMap.get('VICHUQUEN II')?.anual || 0),
      roundNum(pamMap.get('QUERELEMA')?.anual || 0),
      roundNum(pamMap.get('DON MANUEL')?.anual || 0),
      roundNum(pamMap.get('PANILONCO')?.anual || 0),
      r.pamFleet.length,
      r.flotaTerceros.length,
    ]);
  });

  // Closing totals row for Sheet 1
  if (lastReport) {
    const closingPamMap = new Map<string, number>();
    closingAnnualReports.forEach((cr) => {
      const m = getPamTotalsMap(cr);
      CANONICAL_PAM_ORDER.forEach((pamName) => {
        closingPamMap.set(pamName, (closingPamMap.get(pamName) || 0) + (m.get(pamName)?.anual || 0));
      });
    });

    s1Rows.push([]);
    s1Rows.push([
      'TOTAL / CIERRE ANUAL',
      lastReport.reportDate,
      targetReports.length,
      `${yearsIncluded.join(', ')}`,
      closingAnnualReports.length,
      options.focusYear,
      'CONSOLIDADO',
      companyLabel,
      'XLSX',
      `${targetReports.length} INFODIAS`,

      roundNum(lastReport.summary.totalGeneralMes),
      roundNum(lastReport.summary.totalIndustrialMes),
      roundNum(lastReport.summary.totalArtesanalMes),
      roundNum(closingTotals.totalGeneralAnual),
      roundNum(closingTotals.totalIndustrialAnual),
      roundNum(closingTotals.totalArtesanalAnual),
      roundNum(lastReport.summary.avanceCuotaIndustrialPct, 2),

      roundNum(lastReport.capturasMes.industrialJurel),
      roundNum(lastReport.capturasMes.industrialCaballa),
      roundNum(lastReport.capturasMes.industrialAsOtros),
      roundNum(lastReport.capturasMes.artesanalJurel),
      roundNum(lastReport.capturasMes.artesanalJibia),
      roundNum(lastReport.capturasMes.artesanalMote),
      roundNum(lastReport.capturasMes.artesanalAnchoaSComun),
      roundNum(lastReport.capturasMes.artesanalFaunaAcompanante),

      roundNum(closingTotals.indJurel),
      roundNum(closingTotals.indCaballa),
      roundNum(closingTotals.indAsOtros),
      roundNum(closingTotals.artJibia),
      roundNum(closingTotals.artJurel),
      roundNum(closingTotals.artAS),
      roundNum(closingTotals.artMote),
      roundNum(closingTotals.artFA),

      roundNum(lastReport.summary.harinaTonMes),
      roundNum(lastReport.summary.harinaPctMes, 2),
      roundNum(closingTotals.harinaTonAno),
      roundNum(lastReport.summary.harinaPctAno, 2),
      roundNum(lastReport.summary.aceiteTonMes),
      roundNum(lastReport.summary.aceitePctMes, 2),
      roundNum(closingTotals.aceiteTonAno),
      roundNum(lastReport.summary.aceitePctAno, 2),
      roundNum(lastReport.summary.congeladoMes),
      roundNum(closingTotals.congeladoAnual),

      roundNum(lastReport.cuotas.cuotaJurelLtpAB),
      roundNum(lastReport.cuotas.jurelOropPs),
      roundNum(lastReport.cuotas.totalJurelCuota),
      roundNum(lastReport.cuotas.porPescarJurel),
      roundNum(lastReport.cuotas.cuotaAsVX),
      roundNum(lastReport.cuotas.cuotaAIIIIV),
      roundNum(lastReport.cuotas.porPescarAs),
      roundNum(lastReport.cuotas.cuotaArtesanalRae),
      roundNum(lastReport.cuotas.artesanalCesionIndustrial),
      roundNum(lastReport.cuotas.artesanalCompra),
      roundNum(lastReport.cuotas.totalArtesanalSA),
      roundNum(lastReport.cuotas.porPescarArtesanal),

      roundNum(sumDaily.descAnunciado),
      roundNum(sumDaily.descReal),
      roundNum(sumDaily.descFoodCorp),
      roundNum(sumDaily.descIslaQuihua),
      roundNum(sumDaily.descLandes),
      roundNum(sumDaily.descCong),
      roundNum(sumDaily.artLota),
      roundNum(sumDaily.artSV),
      roundNum(sumDaily.artTtp),
      roundNum(sumDaily.artJibia),
      roundNum(sumDaily.artTotal),
      roundNum(lastReport.artesanalesTotales.mesTotal),
      roundNum(closingTotals.anoArtTotal),
      roundNum(closingPamMap.get('VICHUQUEN II') || 0),
      roundNum(closingPamMap.get('QUERELEMA') || 0),
      roundNum(closingPamMap.get('DON MANUEL') || 0),
      roundNum(closingPamMap.get('PANILONCO') || 0),
      lastReport.pamFleet.length,
      lastReport.flotaTerceros.length,
    ]);
  }

  const ws1 = XLSX.utils.aoa_to_sheet(s1Rows);
  ws1['!merges'] = s1Merges;
  if (targetReports.length > 0) {
    ws1['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 4, c: 0 },
        e: { r: 4 + targetReports.length, c: s1TotalCols - 1 },
      }),
    };
  }
  const s1NumFmt: Record<number, string> = {};
  for (let c = 10; c < s1TotalCols - 2; c++) {
    s1NumFmt[c] = '#,##0.00';
  }
  applyNumericFormats(ws1, 5, s1Rows.length - 1, s1NumFmt);
  autoSizeWorksheetColumns(ws1, s1Rows);
  XLSX.utils.book_append_sheet(wb, ws1, 'BD_INFODIA_Dia_a_Dia');

  // =========================================================================
  // SHEET 2: Totales_Mensuales (Monthly Industrial & Artesanal breakdown per year)
  // =========================================================================
  const s2Rows: Array<Array<string | number>> = [
    [`RESUMEN MENSUAL CONSOLIDADO · CAPTURAS Y TOTALES (${yearTag.replace('_', ' - ')})`],
    ['Desglose enero a diciembre por flota industrial, congelado y artesanal (toneladas)'],
    [],
    [
      'Ano',
      'Mes_Num',
      'Mes',
      'Ind_Jurel_t',
      'Ind_Caballa_t',
      'Ind_Congelado_t',
      'Ind_Otros_FA_t',
      'Total_Industrial_Mes_t',
      'Art_Jibia_t',
      'Art_Jurel_t',
      'Art_Mote_t',
      'Art_FA_t',
      'Art_SA_t',
      'Total_Artesanal_Mes_t',
      'TOTAL_MES_t',
    ],
  ];

  const s2Totals = {
    indJurel: 0,
    indCaballa: 0,
    indCong: 0,
    otrosFA: 0,
    totalInd: 0,
    artJibia: 0,
    artJurel: 0,
    artMote: 0,
    artFA: 0,
    artSA: 0,
    totalArt: 0,
    totalMes: 0,
  };

  closingAnnualReports.forEach((yrReport) => {
    MONTH_NAMES_ES.forEach((mName, idx) => {
      const mNum = idx + 1;
      const fromResumen = yrReport.resumenAnual.find((m) => m.mesNumero === mNum);
      const monthReports = targetReports
        .filter((r) => r.year === yrReport.year && r.month === mNum)
        .sort((a, b) => b.reportDate.localeCompare(a.reportDate));
      const latestMonthRep = monthReports[0];

      const indJurel = fromResumen ? fromResumen.industrialJurel : latestMonthRep?.capturasMes.industrialJurel || 0;
      const indCaballa = fromResumen ? fromResumen.industrialCaballa : latestMonthRep?.capturasMes.industrialCaballa || 0;
      const indCong = fromResumen ? fromResumen.industrialCongProcesado : latestMonthRep?.summary.congeladoMes || 0;
      const otrosFA = fromResumen ? fromResumen.otrosFA : latestMonthRep?.capturasMes.industrialAsOtros || 0;

      const artJibia = fromResumen ? fromResumen.artesanalJibia : latestMonthRep?.capturasMes.artesanalJibia || 0;
      const artJurel = fromResumen ? fromResumen.artesanalJurel : latestMonthRep?.capturasMes.artesanalJurel || 0;
      const artMote = fromResumen ? fromResumen.artesanalMote : latestMonthRep?.capturasMes.artesanalMote || 0;
      const artFA = fromResumen ? fromResumen.artesanalFA : latestMonthRep?.capturasMes.artesanalFaunaAcompanante || 0;
      const artSA = fromResumen ? fromResumen.artesanalSA : latestMonthRep?.capturasMes.artesanalAnchoaSComun || 0;

      const totalInd = indJurel + indCaballa + otrosFA;
      const totalArt = artJibia + artJurel + artMote + artFA + artSA;
      const totalMes = totalInd + totalArt;

      s2Totals.indJurel += indJurel;
      s2Totals.indCaballa += indCaballa;
      s2Totals.indCong += indCong;
      s2Totals.otrosFA += otrosFA;
      s2Totals.totalInd += totalInd;
      s2Totals.artJibia += artJibia;
      s2Totals.artJurel += artJurel;
      s2Totals.artMote += artMote;
      s2Totals.artFA += artFA;
      s2Totals.artSA += artSA;
      s2Totals.totalArt += totalArt;
      s2Totals.totalMes += totalMes;

      s2Rows.push([
        yrReport.year,
        mNum,
        mName,
        roundNum(indJurel),
        roundNum(indCaballa),
        roundNum(indCong),
        roundNum(otrosFA),
        roundNum(totalInd),
        roundNum(artJibia),
        roundNum(artJurel),
        roundNum(artMote),
        roundNum(artFA),
        roundNum(artSA),
        roundNum(totalArt),
        roundNum(totalMes),
      ]);
    });
  });

  s2Rows.push([
    'TOTAL ANUAL',
    '',
    `${closingAnnualReports.length} ${closingAnnualReports.length === 1 ? 'año' : 'años'}`,
    roundNum(s2Totals.indJurel),
    roundNum(s2Totals.indCaballa),
    roundNum(s2Totals.indCong),
    roundNum(s2Totals.otrosFA),
    roundNum(s2Totals.totalInd),
    roundNum(s2Totals.artJibia),
    roundNum(s2Totals.artJurel),
    roundNum(s2Totals.artMote),
    roundNum(s2Totals.artFA),
    roundNum(s2Totals.artSA),
    roundNum(s2Totals.totalArt),
    roundNum(s2Totals.totalMes),
  ]);

  const ws2 = XLSX.utils.aoa_to_sheet(s2Rows);
  ws2['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
  ];
  ws2['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: 3, c: 0 },
      e: { r: s2Rows.length - 2, c: 14 },
    }),
  };
  applyNumericFormats(ws2, 4, s2Rows.length - 1, {
    3: '#,##0.00',
    4: '#,##0.00',
    5: '#,##0.00',
    6: '#,##0.00',
    7: '#,##0.00',
    8: '#,##0.00',
    9: '#,##0.00',
    10: '#,##0.00',
    11: '#,##0.00',
    12: '#,##0.00',
    13: '#,##0.00',
    14: '#,##0.00',
  });
  autoSizeWorksheetColumns(ws2, s2Rows);
  XLSX.utils.book_append_sheet(wb, ws2, 'Totales_Mensuales');

  // =========================================================================
  // SHEET 3: PAM_Dia_a_Dia (Daily positions, QTH & vessel captures)
  // =========================================================================
  const s3Rows: Array<Array<string | number>> = [
    [`FLOTA PAM PROPIA DÍA A DÍA · POSICIONES, SECTOR Y CAPTURAS (${yearTag.replace('_', ' - ')})`],
    ['Posición geográfica corregida a costa chilena, condición operativa y acumulados por nave'],
    [],
    [
      'Fecha_INFODIA',
      'Ano',
      'Mes',
      'Folio',
      'PAM',
      'Patron',
      'ETD',
      'QTH_Corregido',
      'Latitud',
      'Longitud',
      'Dist_Costa_mn',
      'Sector_Costero',
      'Comuna',
      'Region',
      'Condicion',
      'Jurel_Mes_t',
      'Caballa_Mes_t',
      'Otros_Mes_t',
      'Total_Mes_PAM_t',
      'Jurel_Anual_t',
      'Caballa_Anual_t',
      'Otros_Anual_t',
      'Total_Anual_PAM_t',
      'Mareas_Anuales',
    ],
  ];

  let pamRowCount = 0;
  targetReports.forEach((r) => {
    const folio = computeInfodiaFolioCode(r, allReferenceReports);
    r.pamFleet.forEach((v) => {
      const canonicalPam = normalizePamCanonicalName(v.pam);
      const qthFixed = normalizePamQthCode(v.qth, v.condicion);
      const geo = analyzePamQth(canonicalPam, qthFixed, v.condicion);
      const mesTotal = (v.jurelMensual || 0) + (v.cabMensual || 0) + (v.otrosMensual || 0);
      pamRowCount += 1;

      s3Rows.push([
        r.reportDate,
        r.year,
        MONTH_NAMES_ES[r.month - 1] || String(r.month),
        folio,
        canonicalPam,
        v.patron || '',
        v.etd || '',
        qthFixed || v.qth || '',
        geo.lat !== null ? roundNum(geo.lat, 4) : '',
        geo.lon !== null ? roundNum(geo.lon, 4) : '',
        geo.distanceNm !== null ? roundNum(geo.distanceNm, 2) : '',
        geo.sector || '',
        geo.comuna || '',
        geo.region || '',
        v.condicion || '',
        roundNum(v.jurelMensual),
        roundNum(v.cabMensual),
        roundNum(v.otrosMensual),
        roundNum(mesTotal),
        roundNum(v.jurelAnual),
        roundNum(v.caballaAnual),
        roundNum(v.otrosAnual),
        roundNum(v.totalAnual),
        v.mareasAnuales || 0,
      ]);
    });
  });

  // Closing PAM summary section at bottom of Sheet 3
  if (closingAnnualReports.length > 0) {
    const pamClosing = new Map<
      string,
      { jurel: number; caballa: number; otros: number; total: number; mareas: number }
    >();
    closingAnnualReports.forEach((cr) => {
      cr.pamFleet.forEach((v) => {
        const canonical = normalizePamCanonicalName(v.pam);
        if (!canonical) return;
        const prev = pamClosing.get(canonical) || { jurel: 0, caballa: 0, otros: 0, total: 0, mareas: 0 };
        pamClosing.set(canonical, {
          jurel: prev.jurel + (v.jurelAnual || 0),
          caballa: prev.caballa + (v.caballaAnual || 0),
          otros: prev.otros + (v.otrosAnual || 0),
          total: prev.total + (v.totalAnual || 0),
          mareas: prev.mareas + (v.mareasAnuales || 0),
        });
      });
    });

    const orderedPams = sortCanonicalPamNames(pamClosing.keys());
    s3Rows.push([]);
    let fleetJurel = 0;
    let fleetCaballa = 0;
    let fleetOtros = 0;
    let fleetTotal = 0;
    let fleetMareas = 0;

    orderedPams.forEach((pamName) => {
      const stats = pamClosing.get(pamName)!;
      fleetJurel += stats.jurel;
      fleetCaballa += stats.caballa;
      fleetOtros += stats.otros;
      fleetTotal += stats.total;
      fleetMareas += stats.mareas;

      s3Rows.push([
        'CIERRE ANUAL PAM',
        options.focusYear,
        '',
        'RESUMEN',
        pamName,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'Total acumulado por embarcación',
        '',
        '',
        '',
        '',
        roundNum(stats.jurel),
        roundNum(stats.caballa),
        roundNum(stats.otros),
        roundNum(stats.total),
        stats.mareas,
      ]);
    });

    s3Rows.push([
      'TOTAL FLOTA PAM',
      options.focusYear,
      '',
      'RESUMEN',
      `${orderedPams.length} EMBARCACIONES`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Total acumulado Flota Propia',
      '',
      '',
      '',
      '',
      roundNum(fleetJurel),
      roundNum(fleetCaballa),
      roundNum(fleetOtros),
      roundNum(fleetTotal),
      fleetMareas,
    ]);
  }

  const ws3 = XLSX.utils.aoa_to_sheet(s3Rows);
  ws3['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 23 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 23 } },
  ];
  if (pamRowCount > 0) {
    ws3['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 3, c: 0 },
        e: { r: 3 + pamRowCount, c: 23 },
      }),
    };
  }
  applyNumericFormats(ws3, 4, s3Rows.length - 1, {
    15: '#,##0.00',
    16: '#,##0.00',
    17: '#,##0.00',
    18: '#,##0.00',
    19: '#,##0.00',
    20: '#,##0.00',
    21: '#,##0.00',
    22: '#,##0.00',
  });
  autoSizeWorksheetColumns(ws3, s3Rows);
  XLSX.utils.book_append_sheet(wb, ws3, 'PAM_Dia_a_Dia');

  // =========================================================================
  // SHEET 4: Descargas_PAM_Dia_a_Dia
  // =========================================================================
  const s4Rows: Array<Array<string | number>> = [
    [`DESCARGAS FLOTA PAM DÍA A DÍA POR PLANTA (${yearTag.replace('_', ' - ')})`],
    ['Registro completo de descargas anunciadas, captura real y distribución a plantas'],
    [],
    [
      'Fecha_INFODIA',
      'Ano',
      'Mes',
      'Folio',
      'PAM',
      'Fecha_Descarga',
      'Hora',
      'Anunciado_t',
      'Captura_Real_t',
      'Food_Corp_t',
      'Isla_Quihua_t',
      'Landes_t',
      'Congelado_t',
    ],
  ];

  const s4Totals = {
    anunciado: 0,
    captura: 0,
    foodCorp: 0,
    islaQuihua: 0,
    landes: 0,
    congelado: 0,
  };
  let descRowCount = 0;

  targetReports.forEach((r) => {
    const folio = computeInfodiaFolioCode(r, allReferenceReports);
    r.descargasPam.forEach((d) => {
      descRowCount += 1;
      s4Totals.anunciado += d.anunciado || 0;
      s4Totals.captura += d.capturaTon || 0;
      s4Totals.foodCorp += d.foodCorp || 0;
      s4Totals.islaQuihua += d.islaQuihua || 0;
      s4Totals.landes += d.landes || 0;
      s4Totals.congelado += d.congelado || 0;

      s4Rows.push([
        r.reportDate,
        r.year,
        MONTH_NAMES_ES[r.month - 1] || String(r.month),
        folio,
        normalizePamCanonicalName(d.barco) || d.barco || '',
        d.fecha || '',
        d.hora || '',
        roundNum(d.anunciado),
        roundNum(d.capturaTon),
        roundNum(d.foodCorp),
        roundNum(d.islaQuihua),
        roundNum(d.landes),
        roundNum(d.congelado),
      ]);
    });
  });

  s4Rows.push([
    'TOTAL DESCARGAS',
    options.focusYear,
    '',
    `${descRowCount} registros`,
    '',
    '',
    '',
    roundNum(s4Totals.anunciado),
    roundNum(s4Totals.captura),
    roundNum(s4Totals.foodCorp),
    roundNum(s4Totals.islaQuihua),
    roundNum(s4Totals.landes),
    roundNum(s4Totals.congelado),
  ]);

  const ws4 = XLSX.utils.aoa_to_sheet(s4Rows);
  ws4['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
  ];
  if (descRowCount > 0) {
    ws4['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 3, c: 0 },
        e: { r: 3 + descRowCount, c: 12 },
      }),
    };
  }
  applyNumericFormats(ws4, 4, s4Rows.length - 1, {
    7: '#,##0.00',
    8: '#,##0.00',
    9: '#,##0.00',
    10: '#,##0.00',
    11: '#,##0.00',
    12: '#,##0.00',
  });
  autoSizeWorksheetColumns(ws4, s4Rows);
  XLSX.utils.book_append_sheet(wb, ws4, 'Descargas_PAM_Dia_a_Dia');

  // =========================================================================
  // SHEET 5: Artesanales_Dia_a_Dia
  // =========================================================================
  const s5Rows: Array<Array<string | number>> = [
    [`DESEMBARQUES ARTESANALES DÍA A DÍA POR PUERTO (${yearTag.replace('_', ' - ')})`],
    ['Registros diarios reportados por puerto (Lota, San Vicente, TTP, Jibia) y totales acumulados'],
    [],
    [
      'Fecha_INFODIA',
      'Ano',
      'Mes',
      'Folio',
      'Fecha_Registro_Art',
      'Lota_t',
      'San_Vicente_t',
      'TTP_t',
      'Jibia_t',
      'Total_Dia_t',
      'Mes_Acumulado_Total_t',
      'Ano_Acumulado_Total_t',
    ],
  ];

  const s5Totals = { lota: 0, sv: 0, ttp: 0, jibia: 0, total: 0 };
  let artRowCount = 0;

  targetReports.forEach((r) => {
    const folio = computeInfodiaFolioCode(r, allReferenceReports);
    r.artesanalesDiarios.forEach((a) => {
      artRowCount += 1;
      const rowTotal = a.total || (a.lota || 0) + (a.sVicente || 0) + (a.ttp || 0) + (a.jibia || 0);
      s5Totals.lota += a.lota || 0;
      s5Totals.sv += a.sVicente || 0;
      s5Totals.ttp += a.ttp || 0;
      s5Totals.jibia += a.jibia || 0;
      s5Totals.total += rowTotal;

      s5Rows.push([
        r.reportDate,
        r.year,
        MONTH_NAMES_ES[r.month - 1] || String(r.month),
        folio,
        a.fecha || '',
        roundNum(a.lota),
        roundNum(a.sVicente),
        roundNum(a.ttp),
        roundNum(a.jibia),
        roundNum(rowTotal),
        roundNum(r.artesanalesTotales.mesTotal),
        roundNum(r.artesanalesTotales.anoTotal),
      ]);
    });
  });

  s5Rows.push([
    'TOTAL REGISTROS',
    options.focusYear,
    '',
    `${artRowCount} filas`,
    '',
    roundNum(s5Totals.lota),
    roundNum(s5Totals.sv),
    roundNum(s5Totals.ttp),
    roundNum(s5Totals.jibia),
    roundNum(s5Totals.total),
    roundNum(lastReport?.artesanalesTotales.mesTotal || 0),
    roundNum(closingTotals.anoArtTotal),
  ]);

  const ws5 = XLSX.utils.aoa_to_sheet(s5Rows);
  ws5['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
  ];
  if (artRowCount > 0) {
    ws5['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 3, c: 0 },
        e: { r: 3 + artRowCount, c: 11 },
      }),
    };
  }
  applyNumericFormats(ws5, 4, s5Rows.length - 1, {
    5: '#,##0.00',
    6: '#,##0.00',
    7: '#,##0.00',
    8: '#,##0.00',
    9: '#,##0.00',
    10: '#,##0.00',
    11: '#,##0.00',
  });
  autoSizeWorksheetColumns(ws5, s5Rows);
  XLSX.utils.book_append_sheet(wb, ws5, 'Artesanales_Dia_a_Dia');

  // =========================================================================
  // SHEET 6: Flota_Terceros_Dia_a_Dia
  // =========================================================================
  const s6Rows: Array<Array<string | number>> = [
    [`FLOTA DE TERCEROS Y OTRAS PESQUERAS DÍA A DÍA (${yearTag.replace('_', ' - ')})`],
    ['Detalle diario de naves externas, estado de puerto / operación y CIT o fecha'],
    [],
    [
      'Fecha_INFODIA',
      'Ano',
      'Mes',
      'Folio',
      'Pesquera_Empresa',
      'Embarcacion',
      'Estado_o_Puerto',
      'CIT_o_Fecha',
    ],
  ];

  let thirdRowCount = 0;
  targetReports.forEach((r) => {
    const folio = computeInfodiaFolioCode(r, allReferenceReports);
    r.flotaTerceros.forEach((t) => {
      thirdRowCount += 1;
      s6Rows.push([
        r.reportDate,
        r.year,
        MONTH_NAMES_ES[r.month - 1] || String(r.month),
        folio,
        t.empresa || '',
        t.barco || '',
        t.estadoPuerto || '',
        t.citOFecha || '',
      ]);
    });
  });

  const ws6 = XLSX.utils.aoa_to_sheet(s6Rows);
  ws6['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
  ];
  if (thirdRowCount > 0) {
    ws6['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 3, c: 0 },
        e: { r: 3 + thirdRowCount, c: 7 },
      }),
    };
  }
  autoSizeWorksheetColumns(ws6, s6Rows);
  XLSX.utils.book_append_sheet(wb, ws6, 'Flota_Terceros_Dia_a_Dia');

  const fileName = `BD_INFODIA_Anual_${yearTag}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  return {
    wb,
    meta: {
      fileName,
      reportCount: targetReports.length,
      sheetCount: wb.SheetNames.length,
      totalGeneralAnual: closingTotals.totalGeneralAnual,
      yearsIncluded,
    },
  };
}

export function exportAnnualInfodiaDatabase(
  sourceReports: InfodiaReportDoc[],
  options: AnnualDatabaseExportOptions
): AnnualDatabaseExportResult {
  const { wb, meta } = buildAnnualInfodiaWorkbook(sourceReports, options);
  XLSX.writeFile(wb, meta.fileName);
  return meta;
}
