import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import {
  Anchor,
  ArrowUpRight,
  BarChart3,
  Building2,
  Loader2,
  Printer,
  Search,
  Ship,
} from 'lucide-react';
import { MONTH_NAMES_ES, type InfodiaReportDoc } from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from '../utils/formatters';
import { analyzePamQth } from '../utils/chileCoastQth';
import { computeInfodiaFolioCode, formatInfodiaFolioLabel } from '../utils/folio';
import { generateInfodiaPdfBytes } from '../utils/infodiaPdfGenerator';
import { printPdfBytesBorderless } from '../utils/printPdfDocument';
import {
  ALIMAR_LOGO_SRC,
  groupThirdPartyFleet,
  normalizeFleetText,
  preloadAllBrandLogos,
} from '../utils/pesqueraLogos';
import { getPamBadgeClasses } from '../utils/pamColors';
import { FleetCoastMapPanel } from './FleetCoastMapPanel';

interface InfodiaCorporateSheetProps {
  activeReport: InfodiaReportDoc;
  allReports?: InfodiaReportDoc[];
  onNavigateTab: (tab: 'infodia' | 'annual' | 'archive') => void;
}

function getMinimalistStatusBadgeClass(status: string): string {
  const norm = normalizeFleetText(status);
  if (norm.includes('ZP')) {
    return 'bg-zinc-200 text-zinc-900 border-zinc-300';
  }
  if (norm.includes('ASMAR') || norm.includes('DIQUE')) {
    return 'bg-zinc-700 text-zinc-100 border-zinc-500';
  }
  return 'bg-zinc-800 text-zinc-300 border-zinc-700';
}

const SvgProgressBar: React.FC<{
  percent: number;
  fill: string;
  track?: string;
}> = ({ percent, fill, track = '#27272A' }) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      className="w-full h-1.5 rounded-full overflow-hidden block"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="100" height="4" rx="2" fill={track} />
      <rect x="0" y="0" width={clamped} height="4" rx="2" fill={fill} />
    </svg>
  );
};

export const InfodiaCorporateSheet: React.FC<InfodiaCorporateSheetProps> = ({
  activeReport,
  allReports,
  onNavigateTab,
}) => {
  const {
    summary,
    capturasMes,
    capturasAnuales,
    cuotas,
    pamFleet,
    descargasPam,
    artesanalesDiarios,
    artesanalesTotales,
    flotaTerceros,
    resumenAnual,
  } = activeReport;

  const [fleetSearch, setFleetSearch] = useState('');
  const [showAllArtDays, setShowAllArtDays] = useState(false);
  const [printingSheet, setPrintingSheet] = useState(false);

  const activeMonthName = (MONTH_NAMES_ES[activeReport.month - 1] || 'MES').toUpperCase();
  const folioCode = useMemo(
    () => computeInfodiaFolioCode(activeReport, allReports),
    [activeReport, allReports]
  );
  const folioLabel = useMemo(
    () => formatInfodiaFolioLabel(activeReport, allReports),
    [activeReport, allReports]
  );

  const handlePrintSheetPdf = async () => {
    if (printingSheet) return;
    setPrintingSheet(true);
    try {
      const brandLogos = await preloadAllBrandLogos().catch((): Record<string, string> => ({}));
      const pdfBytes = generateInfodiaPdfBytes(activeReport, {
        alimarLogoDataUrl: brandLogos.alimar || null,
        brandLogos,
        allReports,
      });
      await printPdfBytesBorderless(pdfBytes, `INFODIA_${folioCode}_${activeReport.reportDate}`);
    } finally {
      setPrintingSheet(false);
    }
  };

  const pamTotals = useMemo(() => {
    return pamFleet.reduce(
      (acc, v) => ({
        jurelMes: acc.jurelMes + v.jurelMensual,
        cabMes: acc.cabMes + v.cabMensual,
        otrosMes: acc.otrosMes + v.otrosMensual,
        jurelAno: acc.jurelAno + v.jurelAnual,
        cabAno: acc.cabAno + v.caballaAnual,
        otrosAno: acc.otrosAno + v.otrosAnual,
        totalAno: acc.totalAno + v.totalAnual,
        mareas: acc.mareas + v.mareasAnuales,
      }),
      {
        jurelMes: 0,
        cabMes: 0,
        otrosMes: 0,
        jurelAno: 0,
        cabAno: 0,
        otrosAno: 0,
        totalAno: 0,
        mareas: 0,
      }
    );
  }, [pamFleet]);

  const destinationTotals = useMemo(() => {
    return descargasPam.reduce(
      (acc, d) => ({
        anunciado: acc.anunciado + d.anunciado,
        capturaTon: acc.capturaTon + d.capturaTon,
        foodCorp: acc.foodCorp + d.foodCorp,
        islaQuihua: acc.islaQuihua + d.islaQuihua,
        landes: acc.landes + d.landes,
        congelado: acc.congelado + d.congelado,
      }),
      {
        anunciado: 0,
        capturaTon: 0,
        foodCorp: 0,
        islaQuihua: 0,
        landes: 0,
        congelado: 0,
      }
    );
  }, [descargasPam]);

  const destinationChartData = useMemo(() => {
    return [
      { destino: 'Isla Quihua', ton: Number(destinationTotals.islaQuihua.toFixed(1)), color: '#0EA5E9' },
      { destino: 'Congelado', ton: Number(destinationTotals.congelado.toFixed(1)), color: '#14B8A6' },
      { destino: 'Food Corp', ton: Number(destinationTotals.foodCorp.toFixed(1)), color: '#F59E0B' },
      { destino: 'Landes', ton: Number(destinationTotals.landes.toFixed(1)), color: '#818CF8' },
    ];
  }, [destinationTotals]);

  const annualCapturasBarData = useMemo(() => {
    const indDenom = Math.max(1, capturasAnuales.totalIndustrial);
    const artDenom = Math.max(1, capturasAnuales.totalArtesanal);

    return [
      {
        name: 'JR INDUS.',
        ton: Number(capturasAnuales.jurel.toFixed(1)),
        pct: Math.round((capturasAnuales.jurel / indDenom) * 100),
        color: '#0EA5E9',
        pctLabel: `${Math.round((capturasAnuales.jurel / indDenom) * 100)}%`,
      },
      {
        name: 'CB',
        ton: Number(capturasAnuales.caballa.toFixed(1)),
        pct: Math.round((capturasAnuales.caballa / indDenom) * 100),
        color: '#14B8A6',
        pctLabel: `${Math.round((capturasAnuales.caballa / indDenom) * 100)}%`,
      },
      {
        name: 'CONG.',
        ton: Number(summary.congeladoAnual.toFixed(1)),
        pct: Math.round((summary.congeladoAnual / indDenom) * 100),
        color: '#6366F1',
        pctLabel: `${Math.round((summary.congeladoAnual / indDenom) * 100)}%`,
      },
      {
        name: 'JR ART.',
        ton: Number(capturasAnuales.artesanalJurel.toFixed(1)),
        pct: Math.round((capturasAnuales.artesanalJurel / artDenom) * 100),
        color: '#38BDF8',
        pctLabel: `${Math.round((capturasAnuales.artesanalJurel / artDenom) * 100)}%`,
      },
      {
        name: 'A/S ART.',
        ton: Number(capturasAnuales.artesanalAS.toFixed(1)),
        pct: Math.round((capturasAnuales.artesanalAS / artDenom) * 100),
        color: '#F59E0B',
        pctLabel: `${Math.round((capturasAnuales.artesanalAS / artDenom) * 100)}%`,
      },
      {
        name: 'F/A ART.',
        ton: Number((capturasAnuales.artesanalFA + capturasAnuales.artesanalMote).toFixed(1)),
        pct: Math.round(
          ((capturasAnuales.artesanalFA + capturasAnuales.artesanalMote) / artDenom) * 100
        ),
        color: '#10B981',
        pctLabel: `${Math.round(
          ((capturasAnuales.artesanalFA + capturasAnuales.artesanalMote) / artDenom) * 100
        )}%`,
      },
    ];
  }, [capturasAnuales, summary.congeladoAnual]);

  const monthlySpeciesBars = useMemo(() => {
    const items = [
      { label: 'Jurel Ind.', val: capturasMes.industrialJurel, color: '#0EA5E9' },
      { label: 'A/S Art.', val: capturasMes.artesanalAnchoaSComun, color: '#F59E0B' },
      { label: 'F/A Art.', val: capturasMes.artesanalFaunaAcompanante, color: '#10B981' },
      {
        label: 'Otros',
        val:
          capturasMes.industrialCaballa +
          capturasMes.industrialAsOtros +
          capturasMes.artesanalJurel +
          capturasMes.artesanalJibia +
          capturasMes.artesanalMote,
        color: '#818CF8',
      },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.val));
    return items.map((i) => ({ ...i, pct: (i.val / maxVal) * 100 }));
  }, [capturasMes]);

  const displayedArtDays = useMemo(() => {
    if (showAllArtDays) return artesanalesDiarios;
    const withMovement = artesanalesDiarios.filter(
      (d) => d.total > 0 || d.lota > 0 || d.sVicente > 0 || d.ttp > 0 || d.jibia > 0
    );
    return withMovement.length > 0 ? withMovement : artesanalesDiarios.slice(0, 10);
  }, [artesanalesDiarios, showAllArtDays]);

  const portTotalsChartData = useMemo(
    () => [
      { puerto: 'Lota', Ano: Number(artesanalesTotales.anoLota.toFixed(1)), color: '#0EA5E9' },
      { puerto: 'S. Vicente', Ano: Number(artesanalesTotales.anoSVicente.toFixed(1)), color: '#14B8A6' },
      { puerto: 'TTP', Ano: Number(artesanalesTotales.anoTtp.toFixed(1)), color: '#F59E0B' },
      { puerto: 'Jibia', Ano: Number(artesanalesTotales.anoJibia.toFixed(1)), color: '#818CF8' },
    ],
    [artesanalesTotales]
  );

  const resumenTrendData = useMemo(() => {
    return resumenAnual.map((r) => ({
      mes: r.mes.slice(0, 3),
      Industrial: Number((r.industrialJurel + r.industrialCaballa + r.otrosFA).toFixed(1)),
      Artesanal: Number(
        (
          r.artesanalJibia +
          r.artesanalJurel +
          r.artesanalMote +
          r.artesanalFA +
          r.artesanalSA
        ).toFixed(1)
      ),
    }));
  }, [resumenAnual]);

  const resumenAnualTotals = useMemo(() => {
    return resumenAnual.reduce(
      (acc, r) => ({
        indJurel: acc.indJurel + r.industrialJurel,
        indCaballa: acc.indCaballa + r.industrialCaballa,
        indCong: acc.indCong + r.industrialCongProcesado,
        otrosFA: acc.otrosFA + r.otrosFA,
        artJibia: acc.artJibia + r.artesanalJibia,
        artJurel: acc.artJurel + r.artesanalJurel,
        artMote: acc.artMote + r.artesanalMote,
        artFA: acc.artFA + r.artesanalFA,
        artSA: acc.artSA + r.artesanalSA,
      }),
      {
        indJurel: 0,
        indCaballa: 0,
        indCong: 0,
        otrosFA: 0,
        artJibia: 0,
        artJurel: 0,
        artMote: 0,
        artFA: 0,
        artSA: 0,
      }
    );
  }, [resumenAnual]);

  const groupedPesqueras = useMemo(
    () => groupThirdPartyFleet(flotaTerceros, fleetSearch),
    [flotaTerceros, fleetSearch]
  );

  const fleetStatusStats = useMemo(() => {
    let zp = 0;
    let pto = 0;
    let dique = 0;
    for (const v of flotaTerceros) {
      const norm = normalizeFleetText(v.estadoPuerto);
      if (norm.includes('ZP')) zp += 1;
      else if (norm.includes('ASMAR') || norm.includes('DIQUE')) dique += 1;
      else if (norm.includes('PTO') || norm.includes('PUERTO')) pto += 1;
    }
    return { zp, pto, dique, total: flotaTerceros.length };
  }, [flotaTerceros]);

  const avancePct = Math.max(0, Math.min(100, summary.avanceCuotaIndustrialPct || 0));
  const gaugeRadius = 32;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCircumference * (1 - avancePct / 100);

  return (
    <section
      aria-label="Hoja Ejecutiva Minimalista INFODIA ALIMAR"
      className="bg-[#121316] border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl"
    >
      {/* Technological Corporate Header: smooth pure-white gradient fading toward dark charcoal */}
      <div className="bg-[#141519] border-b border-zinc-800 flex flex-wrap items-stretch justify-between gap-4 overflow-hidden">
        <div className="flex items-stretch min-w-0">
          <div className="flex items-center bg-gradient-to-r from-white via-[#ECEEF2] via-45% to-[#141519] pl-5 sm:pl-7 pr-14 sm:pr-20 py-3.5 shrink-0">
            <img
              src={ALIMAR_LOGO_SRC}
              alt="ALIMAR S.A."
              className="h-10 sm:h-11 w-auto object-contain select-none"
            />
          </div>
          <div className="py-3.5 pr-4 flex flex-col justify-center min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              <span>Resumen Operativo Diario</span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-200 font-mono">INFODIA {activeReport.reportDate}</span>
              {activeReport.prevDate && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-500 font-mono">Previo {activeReport.prevDate}</span>
                </>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight mt-0.5 truncate">
              {activeReport.companyName} — {formatDateEs(activeReport.reportDate)}
            </h1>
          </div>
        </div>

        {/* Minimalist Architectural KPI & Folio Strip */}
        <div className="px-5 py-3 flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Documento
            </span>
            <span className="font-mono text-sm font-bold text-zinc-100 tabular-nums">
              {folioLabel}
            </span>
          </div>
          <div className="border-l border-zinc-800 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Total Mes
            </span>
            <span className="font-oswald text-lg font-semibold text-white tabular-nums">
              {formatTon(summary.totalGeneralMes, 1)}{' '}
              <span className="text-[11px] font-sans font-normal text-zinc-400">t</span>
            </span>
          </div>
          <div className="border-l border-zinc-800 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Total Anual {activeReport.year}
            </span>
            <span className="font-oswald text-lg font-semibold text-white tabular-nums">
              {formatTon(summary.totalGeneralAnual, 1)}{' '}
              <span className="text-[11px] font-sans font-normal text-zinc-400">t</span>
            </span>
          </div>
          <div className="border-l border-zinc-800 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Avance Cuota Ind.
            </span>
            <span className="font-oswald text-lg font-semibold text-sky-400 tabular-nums">
              {formatPct(avancePct, 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={handlePrintSheetPdf}
            disabled={printingSheet}
            title="Imprimir INFODIA horizontal sin bordes (2 páginas)"
            className="no-print inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {printingSheet ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-300" />
            ) : (
              <Printer className="w-3.5 h-3.5 text-zinc-300" />
            )}
            {printingSheet ? 'Preparando...' : 'Imprimir'}
          </button>
        </div>
      </div>

      {/* Section 1: Flota PAM Propia — Situación y Capturas + Mapa Costa QTH abajo */}
      <div className="border-b border-zinc-800 bg-[#141519]">
        <div className="px-5 py-2.5 bg-[#1D1F24] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ship className="w-4 h-4 text-zinc-300" />
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-zinc-100">
              Flota PAM Propia — Situación y Capturas ({pamFleet.length} naves)
            </h2>
          </div>
          <span className="text-xs text-zinc-300 font-mono">
            Total Anual PAM: <strong className="text-white">{formatTon(pamTotals.totalAno, 1)} t</strong> · {pamTotals.mareas} mareas
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
            <thead>
              <tr className="bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                <th className="py-2 px-2.5 font-semibold">PAM</th>
                <th className="py-2 px-2.5 font-semibold">Patrón</th>
                <th className="py-2 px-2.5 font-semibold">ETD</th>
                <th className="py-2 px-2.5 font-semibold">QTH</th>
                <th className="py-2 px-2.5 font-semibold">Condición</th>
                <th className="py-2 px-2.5 font-semibold text-right border-l border-zinc-700">Jurel Mes</th>
                <th className="py-2 px-2.5 font-semibold text-right">Cab. Mes</th>
                <th className="py-2 px-2.5 font-semibold text-right">Otros Mes</th>
                <th className="py-2 px-2.5 font-semibold text-right border-l border-zinc-700">Jurel Año</th>
                <th className="py-2 px-2.5 font-semibold text-right">Caballa Año</th>
                <th className="py-2 px-2.5 font-semibold text-right">Otros Año</th>
                <th className="py-2 px-2.5 font-semibold text-right text-white">Total Anual</th>
                <th className="py-2 px-2.5 font-semibold text-right">Mareas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
              {pamFleet.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-4 px-4 text-center text-zinc-500">
                    Sin registros de flota PAM en este reporte.
                  </td>
                </tr>
              ) : (
                pamFleet.map((v, idx) => {
                  const geo = analyzePamQth(v.pam, v.qth, v.condicion);
                  return (
                    <tr key={`${v.pam}_${idx}`} className="hover:bg-zinc-800/40 transition-colors">
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[98px] px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(v.pam)}`}
                        >
                          {v.pam}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-zinc-200 whitespace-nowrap font-medium">{v.patron || '—'}</td>
                      <td className="py-2 px-2.5 font-mono text-zinc-300 whitespace-nowrap">{v.etd || '—'}</td>
                      <td className="py-2 px-2.5 font-mono text-zinc-200 whitespace-nowrap">
                        <span>{v.qth || '—'}</span>
                        {geo.status === 'coords' && geo.distanceNm !== null ? (
                          <span className="block font-sans text-[10px] text-zinc-400">
                            {geo.distanceNm.toFixed(1)} mn · {geo.comuna}
                          </span>
                        ) : geo.status === 'port' ? (
                          <span className="block font-sans text-[10px] text-zinc-400">
                            Puerto · {geo.comuna}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-2.5 text-zinc-300 min-w-[190px]">{v.condicion || '—'}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-100 border-l border-zinc-800">{formatTon(v.jurelMensual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-400">{formatTon(v.cabMensual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-400">{formatTon(v.otrosMensual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-200 border-l border-zinc-800">{formatTon(v.jurelAnual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-400">{formatTon(v.caballaAnual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-400">{formatTon(v.otrosAnual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono font-semibold text-white">{formatTon(v.totalAnual)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-zinc-300">{v.mareasAnuales}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {pamFleet.length > 0 && (
              <tfoot>
                <tr className="bg-[#23252B] border-t border-zinc-700 font-semibold text-white">
                  <td colSpan={5} className="py-2 px-2.5 uppercase text-[11px] tracking-wider text-zinc-200">
                    Total Flota PAM Propia
                  </td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm border-l border-zinc-700">{formatTon(pamTotals.jurelMes)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabMes)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.otrosMes)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm border-l border-zinc-700">{formatTon(pamTotals.jurelAno)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabAno)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.otrosAno)}</td>
                  <td className="py-2 px-2.5 text-right font-oswald text-sm text-white">{formatTon(pamTotals.totalAno)}</td>
                  <td className="py-2 px-2.5 text-right font-mono">{pamTotals.mareas}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Coast QTH Map embedded right at the lower side of Flota PAM Propia */}
        <div className="p-4 border-t border-zinc-800 bg-[#121316]">
          <FleetCoastMapPanel report={activeReport} />
        </div>
      </div>

      {/* Main Sheet Body (9 cols) + Lateral Fishing Companies Sidebar (3 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12">
        {/* LEFT/CENTER MAIN SHEET (9 cols) */}
        <div className="xl:col-span-9 p-4 sm:p-5 space-y-5 xl:border-r xl:border-zinc-800">
          {/* Row A: Capturas del Mes + Plant Yields | CAPTURAS {year} Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Capturas Mes & Plant Yields */}
            <div className="lg:col-span-5 bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Capturas {activeMonthName}
                  </span>
                  <span className="font-oswald text-sm font-semibold text-white">
                    {formatTon(summary.totalGeneralMes)} t
                  </span>
                </div>

                <div className="p-3 space-y-3 text-xs">
                  {/* Industrial Block */}
                  <div className="rounded-lg border border-zinc-800 bg-[#18191D] overflow-hidden">
                    <div className="px-2.5 py-1 bg-[#23252B] text-[10px] font-bold uppercase tracking-wider text-zinc-200 flex justify-between border-b border-zinc-800">
                      <span>Flota Industrial</span>
                      <span className="font-mono">{formatTon(summary.totalIndustrialMes)} t</span>
                    </div>
                    <div className="divide-y divide-zinc-800">
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Jurel</span>
                        <span className="font-mono text-white">{formatTon(capturasMes.industrialJurel)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Caballa</span>
                        <span className="font-mono text-zinc-300">{formatTon(capturasMes.industrialCaballa)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">A/S y otros</span>
                        <span className="font-mono text-zinc-300">{formatTon(capturasMes.industrialAsOtros)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Artesanal Block */}
                  <div className="rounded-lg border border-zinc-800 bg-[#18191D] overflow-hidden">
                    <div className="px-2.5 py-1 bg-[#23252B] text-[10px] font-bold uppercase tracking-wider text-zinc-200 flex justify-between border-b border-zinc-800">
                      <span>Flota Artesanal</span>
                      <span className="font-mono">{formatTon(summary.totalArtesanalMes)} t</span>
                    </div>
                    <div className="divide-y divide-zinc-800">
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Jibia</span>
                        <span className="font-mono text-zinc-300">{formatTon(capturasMes.artesanalJibia)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Jurel</span>
                        <span className="font-mono text-zinc-300">{formatTon(capturasMes.artesanalJurel)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Mote</span>
                        <span className="font-mono text-zinc-300">{formatTon(capturasMes.artesanalMote)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Anchoa / S. Común</span>
                        <span className="font-mono text-white">{formatTon(capturasMes.artesanalAnchoaSComun)}</span>
                      </div>
                      <div className="px-2.5 py-1 flex justify-between">
                        <span className="text-zinc-300">Fauna Acompañante</span>
                        <span className="font-mono text-white">{formatTon(capturasMes.artesanalFaunaAcompanante)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Mini mix bar visual */}
                  <div className="space-y-1.5 pt-0.5">
                    {monthlySpeciesBars.map((item) => (
                      <div key={item.label} className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>{item.label}</span>
                          <span className="font-mono text-zinc-200">{formatTon(item.val, 1)} t</span>
                        </div>
                        <SvgProgressBar percent={item.pct} fill={item.color} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Plant Yield Table: Harina / Aceite / Congelado */}
              <div className="border-t border-zinc-800 bg-[#15161A]">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                      <th className="py-1.5 px-2 text-left font-semibold">{activeMonthName}</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Ton Mes</th>
                      <th className="py-1.5 px-2 text-right font-semibold">% Mes</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Ton Año</th>
                      <th className="py-1.5 px-2 text-right font-semibold">% Año</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    <tr>
                      <td className="py-1.5 px-2 text-zinc-200 font-medium">Total Harina</td>
                      <td className="py-1.5 px-2 text-right font-mono text-white">{formatTon(summary.harinaTonMes, 2)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatPct(summary.harinaPctMes)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(summary.harinaTonAno, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatPct(summary.harinaPctAno)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-2 text-zinc-200 font-medium">Total Aceite</td>
                      <td className="py-1.5 px-2 text-right font-mono text-white">{formatTon(summary.aceiteTonMes, 2)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatPct(summary.aceitePctMes)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(summary.aceiteTonAno, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatPct(summary.aceitePctAno)}</td>
                    </tr>
                    <tr className="bg-[#1D1F24]">
                      <td className="py-1.5 px-2 text-zinc-100 font-medium">Congelado</td>
                      <td colSpan={2} className="py-1.5 px-2 text-right font-mono text-white">
                        {formatTon(summary.congeladoMes, 2)} t mes
                      </td>
                      <td colSpan={2} className="py-1.5 px-2 text-right font-mono text-zinc-200">
                        {formatTon(summary.congeladoAnual, 1)} t año
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* CAPTURAS {year} Bar+% Chart */}
            <div className="lg:col-span-7 bg-[#16171B] border border-zinc-800 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-zinc-300" />
                    Capturas {activeReport.year} — Mix Anual y Participación
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Comparativa minimalista de especies industriales, congelado y flota artesanal
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 font-mono text-xs font-semibold">
                  ANUAL: {formatTon(capturasAnuales.totalAnual, 1)} t
                </span>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={annualCapturasBarData}
                    margin={{ top: 22, right: 8, left: 0, bottom: 4 }}
                    maxBarSize={44}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#D4D4D8', fontWeight: 600 }}
                      axisLine={{ stroke: '#3F3F46' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#A1A1AA' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                    />
                    <Tooltip
                      formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, 'Captura']}
                      contentStyle={{
                        backgroundColor: '#18181B',
                        borderColor: '#3F3F46',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#FFFFFF',
                      }}
                      labelStyle={{ color: '#E4E4E7', fontWeight: 700 }}
                    />
                    <Bar dataKey="ton" radius={[6, 6, 0, 0]}>
                      {annualCapturasBarData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                      <LabelList
                        dataKey="pctLabel"
                        position="top"
                        fill="#E4E4E7"
                        fontSize={10}
                        fontWeight={700}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-3 pt-3 border-t border-zinc-800 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                {annualCapturasBarData.map((item) => (
                  <div
                    key={item.name}
                    className="rounded-lg bg-[#1B1C21] border border-zinc-800 px-2 py-1.5"
                  >
                    <span className="block text-[9px] font-semibold text-zinc-400 truncate">
                      {item.name}
                    </span>
                    <span className="font-mono text-xs font-bold text-white block">
                      {formatInt(item.ton)} t
                    </span>
                    <span className="font-mono text-[10px] text-zinc-300">{item.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Row B: Capturas {year} Table | Cuotas Asignadas & Avance Cuota Industrial */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Capturas {year} */}
            <div className="lg:col-span-5 bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  Capturas {activeReport.year}
                </span>
                <span className="text-[11px] text-zinc-300 font-mono">Acumulado (ton)</span>
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Jurel Industrial</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.jurel)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Caballa</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.caballa)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">A/S y otros</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.asYOtros)}</td>
                  </tr>
                  <tr className="bg-[#1D1F24] font-semibold">
                    <td className="py-1.5 px-3 text-zinc-100">Total Industrial</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.totalIndustrial)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Jibia Artesanal</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.jibiaArtesanal)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Artesanal Jurel</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.artesanalJurel)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Artesanal A/S*</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.artesanalAS)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Artesanal Mote</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.artesanalMote)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Artesanal F/A</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.artesanalFA)}</td>
                  </tr>
                  <tr className="bg-[#1D1F24] font-semibold">
                    <td className="py-1.5 px-3 text-zinc-100">Total Artesanal</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.totalArtesanal)}</td>
                  </tr>
                  <tr className="bg-[#272A31] font-bold border-t border-zinc-700">
                    <td className="py-2 px-3 text-white uppercase tracking-wide">ANUAL</td>
                    <td className="py-2 px-3 text-right font-oswald text-base text-white">{formatTon(capturasAnuales.totalAnual)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Cuotas Asignadas y Pesca por Capturar + Avance Cuota Industrial */}
            <div className="lg:col-span-7 bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  Cuotas Asignadas y Pesca por Capturar {activeReport.year}
                </span>
                <span className="text-[11px] font-mono text-zinc-200 font-semibold">
                  Avance Ind.: {formatPct(avancePct, 0)}
                </span>
              </div>

              <div className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-8 overflow-hidden rounded-lg border border-zinc-800">
                  <table className="w-full text-xs border-collapse">
                    <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Cuota Jurel LTP A+B</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaJurelLtpAB)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Jurel OROP-PS</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.jurelOropPs)}</td>
                      </tr>
                      <tr className="bg-[#1D1F24] font-semibold">
                        <td className="py-1.5 px-2.5 text-zinc-100">Total Jurel</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(cuotas.totalJurelCuota)}</td>
                      </tr>
                      <tr className="bg-[#272A31] font-bold">
                        <td className="py-1.5 px-2.5 text-zinc-100">Por Pescar Jurel</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(cuotas.porPescarJurel)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Cuota A/S V-X LTP</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaAsVX)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Cuota A III-IV LTP</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaAIIIIV)}</td>
                      </tr>
                      <tr className="bg-[#272A31] font-bold">
                        <td className="py-1.5 px-2.5 text-zinc-100">Por Pescar A/S V-X A III-IV</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(cuotas.porPescarAs)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Cuota Artesanal RAE</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaArtesanalRae)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Artesanal Cesión Industria</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.artesanalCesionIndustrial)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 px-2.5 text-zinc-300">Artesanal Compra</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(cuotas.artesanalCompra)}</td>
                      </tr>
                      <tr className="bg-[#1D1F24] font-semibold">
                        <td className="py-1.5 px-2.5 text-zinc-100">Total Artesanal S/A</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(cuotas.totalArtesanalSA)}</td>
                      </tr>
                      <tr className="bg-[#272A31] font-bold">
                        <td className="py-1.5 px-2.5 text-zinc-100">Por Pescar Artesanal</td>
                        <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(cuotas.porPescarArtesanal)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Avance Cuota Industrial Minimalist Gauge */}
                <div className="md:col-span-4 bg-[#18191D] border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center text-center h-full">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                    Avance Cuota Industrial
                  </span>
                  <div className="relative my-3 w-28 h-28 flex items-center justify-center">
                    <svg viewBox="0 0 80 80" className="w-28 h-28 -rotate-90">
                      <circle
                        cx="40"
                        cy="40"
                        r={gaugeRadius}
                        fill="none"
                        stroke="#27272A"
                        strokeWidth="7"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r={gaugeRadius}
                        fill="none"
                        stroke="#0EA5E9"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-oswald text-2xl font-bold text-white">
                        {formatPct(avancePct, 0)}
                      </span>
                      <span className="text-[10px] text-zinc-400">capturado</span>
                    </div>
                  </div>
                  <div className="w-full space-y-2 text-left text-[11px] pt-2 border-t border-zinc-800">
                    <div>
                      <div className="flex justify-between text-zinc-400">
                        <span>Jurel</span>
                        <span className="font-mono text-white">{formatInt(capturasAnuales.jurel)} t</span>
                      </div>
                      <SvgProgressBar
                        percent={
                          cuotas.totalJurelCuota > 0
                            ? (capturasAnuales.jurel / cuotas.totalJurelCuota) * 100
                            : avancePct
                        }
                        fill="#0EA5E9"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-zinc-400">
                        <span>Art. S/A</span>
                        <span className="font-mono text-white">{formatInt(capturasAnuales.artesanalAS)} t</span>
                      </div>
                      <SvgProgressBar
                        percent={
                          cuotas.totalArtesanalSA > 0
                            ? (capturasAnuales.artesanalAS / cuotas.totalArtesanalSA) * 100
                            : 0
                        }
                        fill="#14B8A6"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Row C: Descarga Diaria Artesanales | Destino por Descarga PAM + Resumen Anual */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Descarga Diaria {Mes} / Acumulado Mensual Artesanales */}
            <div className="lg:col-span-5 bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Anchor className="w-3.5 h-3.5 text-zinc-300" />
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                      Descarga Diaria {activeMonthName} · Artesanales
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllArtDays((v) => !v)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
                  >
                    {showAllArtDays ? 'Solo con movimiento' : `Ver todos (${artesanalesDiarios.length})`}
                  </button>
                </div>

                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="sticky top-0 bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                      <tr>
                        <th className="py-1.5 px-2 text-left font-semibold">Fecha</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Lota</th>
                        <th className="py-1.5 px-2 text-right font-semibold">S. Vic.</th>
                        <th className="py-1.5 px-2 text-right font-semibold">TTP</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Jibia</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
                      {displayedArtDays.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 px-3 text-center text-zinc-500">
                            Sin descargas artesanales registradas.
                          </td>
                        </tr>
                      ) : (
                        displayedArtDays.map((a, idx) => (
                          <tr key={`${a.fecha}_${idx}`} className="hover:bg-zinc-800/40">
                            <td className="py-1 px-2 font-mono text-zinc-300 whitespace-nowrap">{a.fecha}</td>
                            <td className="py-1 px-2 text-right font-mono text-zinc-400">{formatTon(a.lota)}</td>
                            <td className="py-1 px-2 text-right font-mono text-zinc-400">{formatTon(a.sVicente)}</td>
                            <td className="py-1 px-2 text-right font-mono text-zinc-200">{formatTon(a.ttp)}</td>
                            <td className="py-1 px-2 text-right font-mono text-zinc-400">{formatTon(a.jibia)}</td>
                            <td className="py-1 px-2 text-right font-mono font-semibold text-white">{formatTon(a.total)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#1D1F24] border-t border-zinc-700 font-semibold text-zinc-200">
                        <td className="py-1.5 px-2">TOTAL MES</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesLota, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesSVicente, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesTtp, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesJibia, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono text-white">{formatTon(artesanalesTotales.mesTotal, 1)}</td>
                      </tr>
                      <tr className="bg-[#272A31] font-bold text-white border-t border-zinc-700">
                        <td className="py-1.5 px-2">TOTAL AÑO</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoLota, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoSVicente, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoTtp, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoJibia, 1)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoTotal, 1)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Port Comparison Chart */}
              <div className="p-3 border-t border-zinc-800 bg-[#18191D]">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Acumulado Anual por Puerto Artesanal (ton)
                </span>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={portTotalsChartData} maxBarSize={26} margin={{ top: 4, right: 6, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                      <XAxis dataKey="puerto" tick={{ fontSize: 10, fill: '#D4D4D8' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 9, fill: '#A1A1AA' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                      <Tooltip
                        formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, 'Año']}
                        contentStyle={{ backgroundColor: '#18181B', borderColor: '#3F3F46', borderRadius: '8px', fontSize: '11px', color: '#fff' }}
                      />
                      <Bar dataKey="Ano" radius={[4, 4, 0, 0]}>
                        {portTotalsChartData.map((entry) => (
                          <Cell key={entry.puerto} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Right: Destino por Descarga PAM + Resumen Anual */}
            <div className="lg:col-span-7 space-y-4">
              {/* Destino por Descarga PAM */}
              <div className="bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden">
                <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Destino por Descarga PAM
                  </span>
                  <span className="font-mono text-xs text-zinc-200">
                    Total Mes: <strong className="text-white">{formatTon(destinationTotals.capturaTon, 1)} t</strong>
                  </span>
                </div>
                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="sticky top-0 bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                      <tr>
                        <th className="py-1.5 px-2 text-left font-semibold">Barco</th>
                        <th className="py-1.5 px-2 text-left font-semibold">Fecha</th>
                        <th className="py-1.5 px-2 text-left font-semibold">Hora</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Anunc.</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Captura</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Food Corp</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Isla Quihua</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Landes</th>
                        <th className="py-1.5 px-2 text-right font-semibold">Congelado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
                      {descargasPam.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-4 px-3 text-center text-zinc-500">
                            Sin descargas PAM registradas en este período.
                          </td>
                        </tr>
                      ) : (
                        descargasPam.map((d, idx) => (
                          <tr key={`${d.barco}_${d.fecha}_${idx}`} className="hover:bg-zinc-800/40">
                            <td className="py-1.5 px-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center justify-center min-w-[90px] px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getPamBadgeClasses(d.barco)}`}
                              >
                                {d.barco}
                              </span>
                            </td>
                            <td className="py-1.5 px-2 font-mono text-zinc-300 whitespace-nowrap">{d.fecha}</td>
                            <td className="py-1.5 px-2 font-mono text-zinc-400 whitespace-nowrap">{d.hora}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-zinc-400">{formatInt(d.anunciado)}</td>
                            <td className="py-1.5 px-2 text-right font-mono font-semibold text-white">{formatTon(d.capturaTon)}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatTon(d.foodCorp)}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(d.islaQuihua)}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatTon(d.landes)}</td>
                            <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(d.congelado)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {descargasPam.length > 0 && (
                      <tfoot>
                        <tr className="bg-[#23252B] border-t border-zinc-700 font-bold text-white">
                          <td colSpan={3} className="py-1.5 px-2">TOTAL</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatInt(destinationTotals.anunciado)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.capturaTon)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.foodCorp)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.islaQuihua)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.landes)}</td>
                          <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.congelado)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                {/* Destination distribution chart */}
                <div className="p-3 border-t border-zinc-800 bg-[#18191D]">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    Distribución por Planta / Destino (ton)
                  </span>
                  <div className="h-24 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={destinationChartData} layout="vertical" margin={{ top: 0, right: 16, left: 6, bottom: 0 }} maxBarSize={14}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#27272A" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 9, fill: '#A1A1AA' }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="destino" tick={{ fontSize: 10, fill: '#D4D4D8' }} width={70} axisLine={false} tickLine={false} />
                        <Tooltip
                          formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, 'Destino']}
                          contentStyle={{ backgroundColor: '#18181B', borderColor: '#3F3F46', borderRadius: '8px', fontSize: '11px', color: '#fff' }}
                        />
                        <Bar dataKey="ton" radius={[0, 4, 4, 0]}>
                          {destinationChartData.map((d) => (
                            <Cell key={d.destino} fill={d.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Resumen {year} Mensual + Trend Area Chart */}
              <div className="bg-[#16171B] border border-zinc-800 rounded-xl overflow-hidden">
                <div className="bg-[#23252B] px-3.5 py-2 border-b border-zinc-700 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                    Resumen Anual {activeReport.year} (Matriz Mensual)
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('annual')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white cursor-pointer"
                  >
                    Ver análisis anual
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead className="bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                      <tr>
                        <th className="py-1.5 px-2 text-left font-semibold">MES</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Jurel</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Cab.</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Cong.</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Otros F/A</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Art. Jibia</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Art. Jurel</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Art. Mote</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Art. F/A</th>
                        <th className="py-1.5 px-1.5 text-right font-semibold">Art. S/A</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800 bg-[#15161A]">
                      {resumenAnual.map((r) => (
                        <tr
                          key={r.mesNumero}
                          className={
                            r.mesNumero === activeReport.month
                              ? 'bg-[#202228] font-semibold'
                              : 'hover:bg-zinc-800/40'
                          }
                        >
                          <td className="py-1 px-2 text-zinc-200 font-medium">{r.mes}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-white">{formatTon(r.industrialJurel, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-300">{formatTon(r.industrialCaballa, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-200">{formatTon(r.industrialCongProcesado, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.otrosFA, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalJibia, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-200">{formatTon(r.artesanalJurel, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalMote, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalFA, 1)}</td>
                          <td className="py-1 px-1.5 text-right font-mono text-zinc-200">{formatTon(r.artesanalSA, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#23252B] border-t border-zinc-700 font-bold text-white">
                        <td className="py-1.5 px-2">TOTAL</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indJurel, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indCaballa, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indCong, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.otrosFA, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artJibia, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artJurel, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artMote, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artFA, 1)}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artSA, 1)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Monochrome Minimalist Evolution Area Chart */}
                <div className="p-3 border-t border-zinc-800 bg-[#18191D]">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                    Evolución Mensual Industrial vs Artesanal ({activeReport.year})
                  </span>
                  <div className="h-32 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={resumenTrendData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                        <XAxis dataKey="mes" tick={{ fontSize: 10, fill: '#A1A1AA' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 9, fill: '#A1A1AA' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                        <Tooltip
                          formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, '']}
                          contentStyle={{ backgroundColor: '#18181B', borderColor: '#3F3F46', borderRadius: '8px', fontSize: '11px', color: '#fff' }}
                        />
                        <Legend wrapperStyle={{ fontSize: '10px', color: '#D4D4D8' }} />
                        <Area type="monotone" dataKey="Industrial" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.22} strokeWidth={2} />
                        <Area type="monotone" dataKey="Artesanal" stroke="#14B8A6" fill="#14B8A6" fillOpacity={0.2} strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT LATERAL PANEL (3 cols): Otras Pesqueras with Authentic Logos */}
        <aside className="xl:col-span-3 bg-[#101114] flex flex-col">
          <div className="bg-[#1D1F24] px-4 py-3 border-b border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-zinc-300" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                  Flota Terceros ({fleetStatusStats.total})
                </h2>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <span className="px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-900 font-semibold">
                  ZP {fleetStatusStats.zp}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                  PTO {fleetStatusStats.pto}
                </span>
                {fleetStatusStats.dique > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-zinc-700 text-zinc-100 border border-zinc-600">
                    DIQ {fleetStatusStats.dique}
                  </span>
                )}
              </div>
            </div>

            {activeReport.prevDate && (
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] font-mono text-center">
                <div className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-zinc-400">
                  Prev: {activeReport.prevDate}
                </div>
                <div className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-zinc-200">
                  Hoy: {activeReport.reportDate}
                </div>
              </div>
            )}

            <div className="relative mt-2.5">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                placeholder="Filtrar nave, pesquera o QTH..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400"
              />
            </div>
          </div>

          <div className="overflow-y-auto xl:max-h-[1240px] flex-1">
            {groupedPesqueras.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                Sin embarcaciones de terceros que coincidan con el filtro.
              </div>
            ) : (
              <table className="w-full border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-[#23252B] text-zinc-200 border-b border-zinc-700">
                  <tr>
                    <th className="py-1.5 px-2 text-center font-semibold w-24 border-r border-zinc-700">
                      Pesquera
                    </th>
                    <th className="py-1.5 px-2.5 text-left font-semibold">
                      Embarcación / CIT
                    </th>
                    <th className="py-1.5 px-2 text-right font-semibold">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-[#15161A]">
                  {groupedPesqueras.map((group) => {
                    if (group.vessels.length === 0) {
                      return (
                        <tr key={group.key} className="border-b border-zinc-800">
                          <td className="w-24 p-2 align-middle text-center bg-[#181A1F] border-r border-zinc-800">
                            {group.logoSrc ? (
                              <div className="mx-auto w-20 h-10 bg-white/95 rounded px-1.5 py-1 flex items-center justify-center overflow-hidden">
                                <img
                                  src={group.logoSrc}
                                  alt={group.label}
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                            ) : (
                              <span className="text-[10px] font-bold text-zinc-200 uppercase">
                                {group.label}
                              </span>
                            )}
                            <span className="block mt-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400 leading-tight">
                              {group.label}
                            </span>
                          </td>
                          <td colSpan={2} className="px-2.5 py-3 text-zinc-500 italic">
                            Sin reporte en esta fecha
                          </td>
                        </tr>
                      );
                    }

                    return group.vessels.map((v, vIdx) => {
                      const isLastVessel = vIdx === group.vessels.length - 1;
                      return (
                        <tr
                          key={`${group.key}_${v.barco}_${vIdx}`}
                          className={`hover:bg-zinc-800/40 ${
                            isLastVessel ? 'border-b border-zinc-700' : 'border-b border-zinc-800/70'
                          }`}
                        >
                          {vIdx === 0 && (
                            <td
                              rowSpan={group.vessels.length}
                              className="w-24 p-2 align-middle text-center bg-[#181A1F] border-r border-b border-zinc-700"
                            >
                              {group.logoSrc ? (
                                <div className="mx-auto w-20 h-11 bg-white/95 rounded px-1.5 py-1 flex items-center justify-center overflow-hidden">
                                  <img
                                    src={group.logoSrc}
                                    alt={group.label}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                              ) : (
                                <span className="text-[10px] font-bold text-zinc-200 uppercase">
                                  {group.label}
                                </span>
                              )}
                              <span className="block mt-1 text-[9px] font-semibold uppercase tracking-wide text-zinc-400 leading-tight">
                                {group.label}
                              </span>
                            </td>
                          )}
                          <td className="px-2.5 py-1.5 min-w-0">
                            <div className="font-semibold text-white truncate">
                              {v.barco}
                            </div>
                            {v.citOFecha && (
                              <div className="text-[10px] text-zinc-400 truncate font-mono">
                                {v.citOFecha}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold ${getMinimalistStatusBadgeClass(v.estadoPuerto)}`}
                            >
                              {v.estadoPuerto || '—'}
                            </span>
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
};
