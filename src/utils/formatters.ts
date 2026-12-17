import * as XLSX from 'xlsx';
import { MONTH_NAMES_ES, type InfodiaReportDoc } from '../types/infodia';

export function formatTon(value: number | undefined | null, decimals = 3): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatInt(value: number | undefined | null): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('es-CL', {
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatPct(value: number | undefined | null, decimals = 1): string {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num)}%`;
}

export function formatDateEs(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${d} ${MONTH_NAMES_ES[monthIdx]} ${y}`;
}

export function toTimestampMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      return maybe.toMillis();
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return null;
}

export function formatDateTimeEs(value: unknown): string {
  const ms = toTimestampMillis(value);
  if (!ms) return 'Sin registro';
  const d = new Date(ms);
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatShortTimeEs(value: unknown): string {
  const ms = toTimestampMillis(value);
  if (!ms) return '—';
  const d = new Date(ms);
  return new Intl.DateTimeFormat('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function exportReportsToExcel(reports: InfodiaReportDoc[], filenamePrefix = 'INFODIA_Acumulado') {
  const summaryRows = reports.map((r) => ({
    Fecha_INFODIA: r.reportDate,
    Ano: r.year,
    Mes: MONTH_NAMES_ES[r.month - 1] || r.month,
    Dia: r.day,
    Empresa: r.companyName,
    Formato_Origen: r.sourceFormat.toUpperCase(),
    Archivo: r.sourceFileName,
    Industrial_Mes_Ton: r.summary.totalIndustrialMes,
    Artesanal_Mes_Ton: r.summary.totalArtesanalMes,
    Total_Mes_Ton: r.summary.totalGeneralMes,
    Avance_Cuota_Pct: r.summary.avanceCuotaIndustrialPct,
    Industrial_Anual_Ton: r.summary.totalIndustrialAnual,
    Artesanal_Anual_Ton: r.summary.totalArtesanalAnual,
    Total_Anual_Ton: r.summary.totalGeneralAnual,
    Harina_Mes_Ton: r.summary.harinaTonMes,
    Harina_Mes_Pct: r.summary.harinaPctMes,
    Aceite_Mes_Ton: r.summary.aceiteTonMes,
    Aceite_Mes_Pct: r.summary.aceitePctMes,
    Congelado_Mes_Ton: r.summary.congeladoMes,
    Congelado_Anual_Ton: r.summary.congeladoAnual,
    Por_Pescar_Jurel_Ton: r.cuotas.porPescarJurel,
    Por_Pescar_Artesanal_Ton: r.cuotas.porPescarArtesanal,
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Diario');

  if (reports.length > 0) {
    const latest = reports[0];
    if (latest.pamFleet.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(latest.pamFleet),
        `PAM_${latest.reportDate}`
      );
    }
    if (latest.resumenAnual.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(latest.resumenAnual),
        `Anual_${latest.year}`
      );
    }
  }

  XLSX.writeFile(wb, `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
