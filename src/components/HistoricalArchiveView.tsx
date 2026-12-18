import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Cloud,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { MONTH_NAMES_ES, type InfodiaReportDoc } from '../types/infodia';
import { formatDateEs, formatPct, formatTon } from '../utils/formatters';
import { computeInfodiaFolioCode } from '../utils/folio';
import { loadInfodiaReportFile } from '../lib/firebase';
import { downloadPublishedInfodia } from '../utils/infodiaPdfGenerator';
import { preloadAllBrandLogos } from '../utils/pesqueraLogos';
import { InfodiaPdfViewerModal } from './InfodiaPdfViewerModal';

interface HistoricalArchiveViewProps {
  workspaceId: string;
  reports: InfodiaReportDoc[];
  allReports?: InfodiaReportDoc[];
  activeReportId: string;
  canEdit: boolean;
  canDelete?: boolean;
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onSelectReport: (reportId: string) => void;
  onDeleteReport: (reportId: string) => Promise<void>;
  onOpenUpload: (year?: number | 'all', source?: 'local' | 'drive') => void;
}

const WEEKDAY_INITIALS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] as const;
const WEEKDAY_NAMES_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const HistoricalArchiveView: React.FC<HistoricalArchiveViewProps> = ({
  workspaceId,
  reports,
  allReports,
  activeReportId,
  canEdit,
  canDelete = false,
  canPrint = true,
  onRecordPrint,
  onSelectReport,
  onDeleteReport,
  onOpenUpload,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [matrixYear, setMatrixYear] = useState<number>(() => {
    return reports[0]?.year || new Date().getFullYear();
  });
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [viewerReport, setViewerReport] = useState<InfodiaReportDoc | null>(null);

  const availableYears = useMemo(() => {
    const set = new Set<number>([2025, 2026, 2027]);
    reports.forEach((r) => set.add(r.year));
    return Array.from(set).sort((a, b) => a - b);
  }, [reports]);

  const reportByDate = useMemo(() => {
    const map = new Map<string, InfodiaReportDoc>();
    reports.forEach((r) => map.set(r.reportDate, r));
    return map;
  }, [reports]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.reportDate.includes(q) ||
        r.sourceFileName.toLowerCase().includes(q) ||
        r.companyName.toLowerCase().includes(q) ||
        MONTH_NAMES_ES[r.month - 1]?.toLowerCase().includes(q)
    );
  }, [reports, searchQuery]);

  const yearSummaryStats = useMemo(() => {
    const byYear = new Map<number, { count: number; latest?: InfodiaReportDoc }>();
    reports.forEach((r) => {
      const curr = byYear.get(r.year) || { count: 0 };
      curr.count += 1;
      if (!curr.latest || r.reportDate > curr.latest.reportDate) {
        curr.latest = r;
      }
      byYear.set(r.year, curr);
    });
    return byYear;
  }, [reports]);

  const handleDelete = async (e: React.MouseEvent, reportId: string) => {
    e.stopPropagation();
    setDeletingId(reportId);
    try {
      await onDeleteReport(reportId);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadReport = async (e: React.MouseEvent, report: InfodiaReportDoc) => {
    e.stopPropagation();
    if (!canPrint) return;
    setDownloadingId(report.reportId);
    try {
      const [originalFile, brandLogos] = await Promise.all([
        loadInfodiaReportFile(workspaceId, report.reportId).catch(() => null),
        preloadAllBrandLogos().catch((): Record<string, string> => ({})),
      ]);
      onRecordPrint?.(
        `${report.reportDate} · ${report.sourceFileName}`,
        'Descargó reporte INFODIA desde Histórico'
      );
      downloadPublishedInfodia(report, originalFile, {
        alimarLogoDataUrl: brandLogos.alimar || null,
        brandLogos,
        allReports: allReports || reports,
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Histórico Acumulado INFODIA (2025 – 2027+)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Explora la cobertura diaria de reportes cargados por año y mes, o carga archivos desde tu PC o Google Drive.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenUpload(matrixYear, 'local')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-zinc-800 border border-zinc-600/70 rounded-lg hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            >
              <Upload className="w-3.5 h-3.5" />
              Cargar INFODIA {matrixYear}
            </button>
            <button
              type="button"
              onClick={() => onOpenUpload(matrixYear, 'drive')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-100 bg-zinc-900/85 border border-zinc-700/80 rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              Importar desde Drive
            </button>
          </div>
        )}
      </div>

      {/* Year coverage cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {availableYears.map((yr) => {
          const stats = yearSummaryStats.get(yr);
          const latest = stats?.latest;
          return (
            <button
              key={yr}
              type="button"
              onClick={() => setMatrixYear(yr)}
              className={`text-left p-5 rounded-xl border transition-colors cursor-pointer backdrop-blur-md ${
                matrixYear === yr
                  ? 'bg-zinc-900/85 border-zinc-400'
                  : 'bg-zinc-950/72 border-zinc-800/80 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Año {yr}</span>
                <span className="font-mono text-xs text-zinc-400">
                  {stats?.count || 0} INFODIA cargados
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-zinc-400 block">Último acumulado</span>
                  <span className="font-oswald text-base font-medium text-white">
                    {latest ? `${formatTon(latest.summary.totalGeneralAnual, 1)} t` : 'Sin datos'}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400 block">Avance industrial</span>
                  <span className="font-mono font-medium text-zinc-200">
                    {latest ? formatPct(latest.summary.avanceCuotaIndustrialPct, 0) : '—'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Annual Coverage Matrix with weekday initials */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-zinc-300" />
            <h2 className="text-base font-semibold text-white">
              Cobertura Diaria {matrixYear}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-zinc-400">
              Iniciales: Lunes (L), Martes (M), Miércoles (X), Jueves (J), Viernes (V), Sábado (S), Domingo (D) · Clic en día celeste para ver PDF original
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-zinc-800/80 text-zinc-400">
                <th className="py-2 pr-3 text-left font-medium w-24">Mes</th>
                {Array.from({ length: 31 }, (_, i) => (
                  <th key={i + 1} className="py-2 px-0.5 text-center font-mono font-normal">
                    {String(i + 1).padStart(2, '0')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {MONTH_NAMES_ES.map((mName, mIdx) => {
                const mNum = mIdx + 1;
                const daysInMonth = new Date(matrixYear, mNum, 0).getDate();
                return (
                  <tr key={mName}>
                    <td className="py-1.5 pr-3 font-medium text-zinc-200 whitespace-nowrap">
                      {mName}
                    </td>
                    {Array.from({ length: 31 }, (_, dIdx) => {
                      const dNum = dIdx + 1;
                      if (dNum > daysInMonth) {
                        return <td key={dNum} className="p-0.5" />;
                      }
                      const dow = new Date(matrixYear, mIdx, dNum).getDay();
                      const dayInitial = WEEKDAY_INITIALS[dow];
                      const dayFullName = WEEKDAY_NAMES_ES[dow];
                      const isWeekend = dow === 0 || dow === 6;
                      const iso = `${matrixYear}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
                      const rep = reportByDate.get(iso);
                      const isActive = rep?.reportId === activeReportId;
                      return (
                        <td key={dNum} className="p-0.5 text-center">
                          {rep ? (
                            <button
                              type="button"
                              onClick={() => setViewerReport(rep)}
                              title={`${dayFullName} ${iso} · ${formatTon(rep.summary.totalGeneralMes, 1)} t · Clic para ver PDF original`}
                              className={`w-full min-w-[24px] h-8 rounded flex flex-col items-center justify-center leading-tight transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-sky-300 text-zinc-950 ring-1 ring-white'
                                  : 'bg-sky-500 text-white hover:bg-sky-400'
                              }`}
                            >
                              <span
                                className={`text-[8px] font-semibold uppercase ${
                                  isActive ? 'text-zinc-950' : 'text-sky-100'
                                }`}
                              >
                                {dayInitial}
                              </span>
                              <span className="font-mono text-[10px] font-semibold">
                                {dNum}
                              </span>
                            </button>
                          ) : (
                            <span
                              title={`${dayFullName} ${iso} · Sin reporte`}
                              className={`w-full min-w-[24px] h-8 rounded inline-flex flex-col items-center justify-center leading-tight ${
                                isWeekend
                                  ? 'bg-black/65 text-zinc-500'
                                  : 'bg-zinc-900/70 text-zinc-400'
                              }`}
                            >
                              <span
                                className={`text-[8px] font-medium uppercase ${
                                  isWeekend ? 'text-zinc-500' : 'text-zinc-400'
                                }`}
                              >
                                {dayInitial}
                              </span>
                              <span className="font-mono text-[10px]">
                                {dNum}
                              </span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Accumulated Daily Ledger */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-zinc-800/80">
          <div>
            <h2 className="text-base font-semibold text-white">
              Archivos INFODIA Acumulados ({filteredList.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Historial cronológico de reportes diarios procesados
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar fecha, mes o archivo..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-800 rounded-lg bg-zinc-900/80 text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
                <th className="py-2.5 px-4 font-medium">Folio / Fecha</th>
                <th className="py-2.5 px-4 font-medium">Archivo</th>
                <th className="py-2.5 px-4 font-medium text-right">Industrial Mes</th>
                <th className="py-2.5 px-4 font-medium text-right">Artesanal Mes</th>
                <th className="py-2.5 px-4 font-medium text-right">Harina Mes</th>
                <th className="py-2.5 px-4 font-medium text-right">Avance Cuota</th>
                <th className="py-2.5 px-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-zinc-400">
                    No hay reportes que coincidan con el filtro actual.
                  </td>
                </tr>
              ) : (
                filteredList.map((r) => {
                  const isActive = r.reportId === activeReportId;
                  const folioCode = computeInfodiaFolioCode(r, allReports || reports);
                  return (
                    <tr
                      key={r.reportId}
                      onClick={() => onSelectReport(r.reportId)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-zinc-800/60' : 'hover:bg-zinc-900/60'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-600 font-mono text-[10px] font-semibold text-zinc-100">
                            N° {folioCode}
                          </span>
                          <span className="font-mono font-medium text-white">{r.reportDate}</span>
                        </div>
                        <span className="block text-[11px] text-zinc-400 mt-0.5">
                          {formatDateEs(r.reportDate)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          {r.sourceFormat === 'pdf' ? (
                            <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : (
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span className="text-zinc-200 truncate max-w-[220px]">
                            {r.sourceFileName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-oswald text-sm text-white">
                        {formatTon(r.summary.totalIndustrialMes)} t
                      </td>
                      <td className="py-3 px-4 text-right font-oswald text-sm text-white">
                        {formatTon(r.summary.totalArtesanalMes)} t
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-300">
                        {formatTon(r.summary.harinaTonMes, 2)} t
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium text-white">
                        {formatPct(r.summary.avanceCuotaIndustrialPct, 0)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewerReport(r);
                            }}
                            title="Visualizar PDF INFODIA"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/80 rounded-md hover:bg-zinc-800 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-zinc-300" />
                            Ver PDF
                          </button>
                          {canPrint && (
                            <button
                              type="button"
                              disabled={downloadingId === r.reportId}
                              onClick={(e) => handleDownloadReport(e, r)}
                              title="Descargar INFODIA publicado"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/80 rounded-md hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                            >
                              {downloadingId === r.reportId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-300" />
                              ) : (
                                <Download className="w-3.5 h-3.5 text-zinc-300" />
                              )}
                              Descargar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectReport(r.reportId);
                            }}
                            className="text-xs font-medium text-zinc-200 hover:text-white underline-offset-2 hover:underline cursor-pointer px-1"
                          >
                            Abrir
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              disabled={deletingId === r.reportId}
                              onClick={(e) => handleDelete(e, r.reportId)}
                              className="p-1 text-zinc-400 hover:text-rose-400 cursor-pointer"
                              aria-label={`Eliminar ${r.reportDate}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <InfodiaPdfViewerModal
        open={Boolean(viewerReport)}
        workspaceId={workspaceId}
        report={viewerReport}
        allReports={allReports || reports}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onClose={() => setViewerReport(null)}
        onOpenInDashboard={onSelectReport}
      />
    </div>
  );
};
