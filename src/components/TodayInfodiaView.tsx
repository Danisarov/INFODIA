import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  PieChart,
  Ship,
  Upload,
} from 'lucide-react';
import type { InfodiaReportDoc } from '../types/infodia';
import { formatDateEs, formatTon } from '../utils/formatters';
import { getPamBadgeClasses, getPamChartPalette, normalizePamCanonicalName } from '../utils/pamColors';
import { BarChart3D, PieChart3D, type Bar3DItem, type Pie3DSlice } from './Charts3D';
import { InfodiaPdfViewerModal } from './InfodiaPdfViewerModal';

interface TodayInfodiaViewProps {
  workspaceId: string;
  targetIso: string;
  todayIso: string;
  isViewingToday: boolean;
  allReports: InfodiaReportDoc[];
  canEdit: boolean;
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onOpenUpload: () => void;
  onSelectToday: () => void;
  onSelectReport: (reportId: string) => void;
}

function matchesDayMonth(rawDate: string | undefined | null, isoDate: string): boolean {
  if (!rawDate) return false;
  const trimmed = rawDate.trim();
  if (!trimmed) return false;

  const [, mStr, dStr] = isoDate.split('-');
  const targetDay = Number(dStr);
  const targetMonth = Number(mStr);

  // Check ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed === isoDate;
  }

  // Match DD-MM, DD/MM, DD-MM-YY, DD/MM/YYYY
  const match = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?/);
  if (match) {
    const d = Number(match[1]);
    const m = Number(match[2]);
    if (d === targetDay && m === targetMonth) {
      if (match[3]) {
        const yNum = Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
        return yNum === Number(isoDate.slice(0, 4));
      }
      return true;
    }
  }

  return false;
}

export const TodayInfodiaView: React.FC<TodayInfodiaViewProps> = ({
  workspaceId,
  targetIso,
  todayIso,
  isViewingToday,
  allReports,
  canEdit,
  canPrint = true,
  onRecordPrint,
  onOpenUpload,
  onSelectToday,
  onSelectReport,
}) => {
  const [pdfOpen, setPdfOpen] = useState(false);

  const targetReport = useMemo(
    () => allReports.find((r) => r.reportDate === targetIso) || null,
    [allReports, targetIso]
  );

  const latestAvailableReport = allReports[0] || null;

  // Previous report in the same month to compute exact daily capture delta
  const prevSameMonthReport = useMemo(() => {
    if (!targetReport) return null;
    return (
      allReports.find(
        (r) =>
          r.reportDate < targetIso &&
          r.year === targetReport.year &&
          r.month === targetReport.month
      ) || null
    );
  }, [allReports, targetReport, targetIso]);

  // Landings strictly belonging to targetIso inside targetReport
  const dayLandings = useMemo(() => {
    if (!targetReport) return [];
    return targetReport.descargasPam.filter((d) => matchesDayMonth(d.fecha, targetIso));
  }, [targetReport, targetIso]);

  // Artisanal entry strictly belonging to targetIso inside targetReport
  const dayArtesanal = useMemo(() => {
    if (!targetReport) return null;
    return targetReport.artesanalesDiarios.find((a) => matchesDayMonth(a.fecha, targetIso)) || null;
  }, [targetReport, targetIso]);

  const dayLandingTotals = useMemo(() => {
    return dayLandings.reduce(
      (acc, d) => ({
        anunciado: acc.anunciado + d.anunciado,
        capturaTon: acc.capturaTon + d.capturaTon,
        islaQuihua: acc.islaQuihua + d.islaQuihua,
        congelado: acc.congelado + d.congelado,
        foodCorp: acc.foodCorp + d.foodCorp,
        landes: acc.landes + d.landes,
      }),
      {
        anunciado: 0,
        capturaTon: 0,
        islaQuihua: 0,
        congelado: 0,
        foodCorp: 0,
        landes: 0,
      }
    );
  }, [dayLandings]);

  // Daily incremental breakdown
  const dailySegmentSummary = useMemo(() => {
    if (!targetReport) {
      return {
        industrialDia: 0,
        artesanalDia: 0,
        harinaDia: 0,
        congeladoDia: 0,
        totalDia: 0,
        usesDelta: false,
      };
    }

    if (prevSameMonthReport) {
      const indDelta = Math.max(
        0,
        targetReport.summary.totalIndustrialMes - prevSameMonthReport.summary.totalIndustrialMes
      );
      const artDelta = Math.max(
        0,
        targetReport.summary.totalArtesanalMes - prevSameMonthReport.summary.totalArtesanalMes
      );
      const harinaDelta = Math.max(
        0,
        targetReport.summary.harinaTonMes - prevSameMonthReport.summary.harinaTonMes
      );
      const congDelta = Math.max(
        0,
        targetReport.summary.congeladoMes - prevSameMonthReport.summary.congeladoMes
      );
      const indFinal = indDelta || dayLandingTotals.capturaTon;
      const artFinal = artDelta || (dayArtesanal?.total ?? 0);
      return {
        industrialDia: indFinal,
        artesanalDia: artFinal,
        harinaDia: harinaDelta,
        congeladoDia: congDelta || dayLandingTotals.congelado,
        totalDia: indFinal + artFinal,
        usesDelta: true,
      };
    }

    const indDay = dayLandingTotals.capturaTon;
    const artDay = dayArtesanal?.total ?? 0;
    return {
      industrialDia: indDay,
      artesanalDia: artDay,
      harinaDia: 0,
      congeladoDia: dayLandingTotals.congelado,
      totalDia: indDay + artDay,
      usesDelta: false,
    };
  }, [targetReport, prevSameMonthReport, dayLandingTotals, dayArtesanal]);

  // Chart 1 (Day Only): Descargas PAM del Día (Anunciado vs Captura Real)
  const dayLandingsBarItems: Bar3DItem[] = useMemo(() => {
    return dayLandings.map((d) => {
      const canonicalBarco = normalizePamCanonicalName(d.barco);
      return {
        label: canonicalBarco,
        subLabel: `${canonicalBarco} · ${d.fecha}${d.hora ? ` ${d.hora}` : ''}`,
        values: {
          anunciado: d.anunciado,
          captura: d.capturaTon,
        },
        customColors: {
          captura: getPamChartPalette(canonicalBarco),
        },
      };
    });
  }, [dayLandings]);

  // Chart 2 (Day Only): Destino de Descargas del Día (3D Pie)
  const dayDestinationSlices: Pie3DSlice[] = useMemo(() => {
    if (!targetReport) return [];
    return [
      {
        label: 'Isla Quihua',
        value: dayLandingTotals.islaQuihua,
        topColor: '#E2E8F0',
        sideColor: '#94A3B8',
      },
      {
        label: 'Congelado',
        value: dayLandingTotals.congelado,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
      {
        label: 'Food Corp',
        value: dayLandingTotals.foodCorp,
        topColor: '#64748B',
        sideColor: '#334155',
      },
      {
        label: 'Landes',
        value: dayLandingTotals.landes,
        topColor: '#475569',
        sideColor: '#1E293B',
      },
    ];
  }, [targetReport, dayLandingTotals]);

  // Chart 3 (Day Only): Desembarque Artesanal del Día por Puerto (3D Bars)
  const dayArtesanalBarItems: Bar3DItem[] = useMemo(() => {
    if (!dayArtesanal) return [];
    return [
      { label: 'Lota', subLabel: `Lota · ${dayArtesanal.fecha}`, values: { ton: dayArtesanal.lota } },
      { label: 'S. Vicente', subLabel: `San Vicente · ${dayArtesanal.fecha}`, values: { ton: dayArtesanal.sVicente } },
      { label: 'TTP', subLabel: `TTP · ${dayArtesanal.fecha}`, values: { ton: dayArtesanal.ttp } },
      { label: 'Jibia', subLabel: `Jibia · ${dayArtesanal.fecha}`, values: { ton: dayArtesanal.jibia } },
    ];
  }, [dayArtesanal]);

  // Chart 4 (Day Only): Industrial vs Artesanal del Día (3D Pie)
  const dayFleetSplitSlices: Pie3DSlice[] = useMemo(() => {
    if (!targetReport) return [];
    return [
      {
        label: 'Industrial (Día)',
        value: dailySegmentSummary.industrialDia,
        topColor: '#E2E8F0',
        sideColor: '#94A3B8',
      },
      {
        label: 'Artesanal (Día)',
        value: dailySegmentSummary.artesanalDia,
        topColor: '#64748B',
        sideColor: '#334155',
      },
    ];
  }, [targetReport, dailySegmentSummary]);

  const isPublished = Boolean(targetReport);
  const isTodayTarget = targetIso === todayIso;

  return (
    <div className="space-y-6">
      {/* Header + Publication Status Banner */}
      <div className="bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                <CalendarClock className="w-3.5 h-3.5 text-zinc-300" />
                INFODIA · {formatDateEs(targetIso)}
              </span>
              {isPublished ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-950/70 border border-emerald-600/60 text-emerald-200 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isTodayTarget ? 'Publicado hoy' : 'Publicado'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-950/80 border border-amber-500/70 text-amber-200 font-semibold uppercase tracking-wide">
                  <Clock className="w-3.5 h-3.5" />
                  En publicación pendiente
                </span>
              )}
            </div>

            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
              {isPublished
                ? `INFODIA — ${formatDateEs(targetIso)}`
                : `INFODIA (${formatDateEs(targetIso)}) — En publicación pendiente`}
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              {isPublished
                ? `Archivo cargado: ${targetReport?.sourceFileName} · Gráficos diarios de la fecha y resumen operativo integrado.`
                : latestAvailableReport
                ? `Aún no se ha subido el reporte INFODIA de hoy (${formatDateEs(todayIso)}). Puedes revisar abajo el resumen acumulado al ${formatDateEs(latestAvailableReport.reportDate)} o usar los filtros superiores para ver días y meses anteriores.`
                : `Aún no se ha subido el reporte INFODIA correspondiente a hoy (${formatDateEs(todayIso)}).`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {targetReport && (
              <button
                type="button"
                onClick={() => setPdfOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-zinc-300" />
                Ver PDF INFODIA
              </button>
            )}
            {!isPublished && canEdit && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-500/70 rounded-lg hover:bg-zinc-600 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Subir INFODIA de hoy
              </button>
            )}
            {!isViewingToday && (
              <button
                type="button"
                onClick={onSelectToday}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5 text-zinc-300" />
                Volver a Hoy ({formatDateEs(todayIso)})
              </button>
            )}
            {!isPublished && latestAvailableReport && (
              <button
                type="button"
                onClick={() => onSelectReport(latestAvailableReport.reportId)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors cursor-pointer"
              >
                Abrir último INFODIA ({formatDateEs(latestAvailableReport.reportDate)})
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Day-Only KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Descarga PAM del Día</span>
            <Ship className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {isPublished ? formatTon(dayLandingTotals.capturaTon, 1) : '0,0'}{' '}
            <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>{isPublished ? `${dayLandings.length} descargas en fecha` : 'En publicación pendiente'}</span>
            <span className="font-mono text-zinc-300">
              {isPublished ? `Anunc. ${formatTon(dayLandingTotals.anunciado, 0)} t` : '—'}
            </span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Desembarque Artesanal del Día</span>
            <Anchor className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {isPublished ? formatTon(dayArtesanal?.total ?? 0, 1) : '0,0'}{' '}
            <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>{isPublished ? 'Lota / S.Vic / TTP / Jibia' : 'En publicación pendiente'}</span>
            <span className="font-mono text-zinc-300">
              {dayArtesanal ? dayArtesanal.fecha : 'Sin registro en fecha'}
            </span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Captura Total del Día</span>
            <BarChart3 className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {isPublished ? formatTon(dailySegmentSummary.totalDia, 1) : '0,0'}{' '}
            <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>
              {isPublished
                ? dailySegmentSummary.usesDelta
                  ? 'Variación vs día previo'
                  : 'Descargas + artesanal día'
                : 'En publicación pendiente'}
            </span>
            <span className="font-mono text-zinc-300">{targetIso}</span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Estado Flota PAM del Día</span>
            <Ship className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {isPublished ? targetReport?.pamFleet.length ?? 0 : 0}{' '}
            <span className="text-xs font-sans font-normal text-zinc-400">naves reportadas</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>Estado de publicación</span>
            <span className={`font-semibold ${isPublished ? 'text-emerald-300' : 'text-amber-300'}`}>
              {isPublished ? 'Publicado' : 'En publicación pendiente'}
            </span>
          </div>
        </div>
      </div>

      {/* Day-Only Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-zinc-300" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Descargas PAM del Día ({formatDateEs(targetIso)})
                </h2>
                <p className="text-xs text-zinc-400">
                  Comparativo anunciado vs captura real exclusivamente de la fecha seleccionada
                </p>
              </div>
            </div>
          </div>

          {!isPublished ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-dashed border-zinc-700 p-6 text-center">
              <Clock className="w-6 h-6 text-amber-300 mb-2" />
              <p className="text-sm font-medium text-white">En publicación pendiente</p>
              <p className="text-xs text-zinc-400 mt-1 max-w-sm">
                Este gráfico se completará automáticamente en cuanto se cargue el INFODIA del {formatDateEs(targetIso)}.
              </p>
            </div>
          ) : dayLandingsBarItems.length === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-zinc-800/80 p-6 text-center">
              <p className="text-sm font-medium text-zinc-200">
                Sin descargas PAM registradas el {formatDateEs(targetIso)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                El reporte está publicado, sin recaladas de descarga registradas en esta fecha exacta.
              </p>
            </div>
          ) : (
            <BarChart3D
              items={dayLandingsBarItems}
              series={[
                {
                  key: 'anunciado',
                  label: 'Anunciado',
                  frontColor: '#64748B',
                  topColor: '#94A3B8',
                  sideColor: '#475569',
                },
                {
                  key: 'captura',
                  label: 'Captura Real',
                  frontColor: '#CBD5E1',
                  topColor: '#F1F5F9',
                  sideColor: '#94A3B8',
                },
              ]}
              unit="ton"
              height={220}
            />
          )}
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Destino de Descargas del Día ({formatDateEs(targetIso)})
              </h2>
              <p className="text-xs text-zinc-400">
                Distribución porcentual de planta y congelado solo para esta fecha
              </p>
            </div>
          </div>

          {!isPublished ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-dashed border-zinc-700 p-6 text-center">
              <Clock className="w-6 h-6 text-amber-300 mb-2" />
              <p className="text-sm font-medium text-white">En publicación pendiente</p>
              <p className="text-xs text-zinc-400 mt-1">
                Esperando archivo INFODIA del {formatDateEs(targetIso)}.
              </p>
            </div>
          ) : (
            <PieChart3D
              slices={dayDestinationSlices}
              unit="ton"
              emptyText={`Sin descargas PAM con destino registrado para el ${formatDateEs(targetIso)}.`}
            />
          )}
        </div>
      </div>

      {/* Second Row of Day-Only Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Desembarque Artesanal del Día por Puerto
              </h2>
              <p className="text-xs text-zinc-400">
                Toneladas registradas el {formatDateEs(targetIso)} en Lota, San Vicente, TTP y Jibia
              </p>
            </div>
          </div>

          {!isPublished ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-dashed border-zinc-700 p-6 text-center">
              <Clock className="w-6 h-6 text-amber-300 mb-2" />
              <p className="text-sm font-medium text-white">En publicación pendiente</p>
              <p className="text-xs text-zinc-400 mt-1">
                Los datos artesanales del día aparecerán aquí al publicar la fecha.
              </p>
            </div>
          ) : dayArtesanalBarItems.every((i) => i.values.ton <= 0) ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-zinc-800/80 p-6 text-center">
              <p className="text-sm font-medium text-zinc-200">
                Sin desembarque artesanal registrado el {formatDateEs(targetIso)}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                No figuran descargas en Lota, San Vicente, TTP ni Jibia para esta fecha.
              </p>
            </div>
          ) : (
            <BarChart3D
              items={dayArtesanalBarItems}
              series={[
                {
                  key: 'ton',
                  label: 'Toneladas Día',
                  frontColor: '#CBD5E1',
                  topColor: '#F1F5F9',
                  sideColor: '#64748B',
                },
              ]}
              unit="ton"
              height={210}
              showLegend={false}
            />
          )}
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Participación Industrial vs Artesanal ({formatDateEs(targetIso)})
              </h2>
              <p className="text-xs text-zinc-400">
                Proporción capturada exclusivamente en la jornada seleccionada
              </p>
            </div>
          </div>

          {!isPublished ? (
            <div className="h-52 flex flex-col items-center justify-center rounded-lg bg-zinc-900/65 border border-dashed border-zinc-700 p-6 text-center">
              <Clock className="w-6 h-6 text-amber-300 mb-2" />
              <p className="text-sm font-medium text-white">En publicación pendiente</p>
              <p className="text-xs text-zinc-400 mt-1">
                Sin participación calculable hasta recibir el reporte de esta fecha.
              </p>
            </div>
          ) : (
            <PieChart3D
              slices={dayFleetSplitSlices}
              unit="ton"
              emptyText={`Sin capturas registradas exclusivamente para el ${formatDateEs(targetIso)}.`}
            />
          )}
        </div>
      </div>

      {/* Show empty fleet placeholder ONLY if workspace has no accumulated reports yet */}
      {!isPublished && allReports.length === 0 && (
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Situación Operativa Flota PAM · {formatDateEs(targetIso)}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                En publicación pendiente — esperando el primer archivo INFODIA del espacio
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-amber-950/70 border border-amber-600/60 text-amber-200 text-[11px] font-semibold uppercase">
              En publicación pendiente
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-zinc-900/80 text-zinc-300">
                  <th className="py-2.5 px-4 font-medium">PAM</th>
                  <th className="py-2.5 px-4 font-medium">Patrón</th>
                  <th className="py-2.5 px-4 font-medium">ETD</th>
                  <th className="py-2.5 px-4 font-medium">QTH</th>
                  <th className="py-2.5 px-4 font-medium">Condición del Día</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-zinc-400">
                    INFODIA del {formatDateEs(targetIso)} en publicación pendiente.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Keep PAM badge reference cleanly available if needed in standalone mode */}
      {isPublished && allReports.length === 0 && targetReport && (
        <div className="hidden">
          {targetReport.pamFleet.map((v, i) => {
            const canonicalPam = normalizePamCanonicalName(v.pam);
            return (
              <span key={i} className={getPamBadgeClasses(canonicalPam)}>{canonicalPam}</span>
            );
          })}
        </div>
      )}

      <InfodiaPdfViewerModal
        open={pdfOpen}
        workspaceId={workspaceId}
        report={targetReport}
        allReports={allReports}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onClose={() => setPdfOpen(false)}
      />
    </div>
  );
};
