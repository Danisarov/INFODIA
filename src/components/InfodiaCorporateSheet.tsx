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
  Factory,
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
import { getPamBadgeClasses, normalizePamCanonicalName } from '../utils/pamColors';
import { FleetCoastMapPanel } from './FleetCoastMapPanel';

interface InfodiaCorporateSheetProps {
  activeReport: InfodiaReportDoc;
  allReports?: InfodiaReportDoc[];
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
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
  return 'bg-zinc-800/90 text-zinc-300 border-zinc-700';
}

const SvgProgressBar: React.FC<{
  percent: number;
  fill: string;
  track?: string;
}> = ({ percent, fill, track = 'rgba(39, 39, 42, 0.7)' }) => {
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

const TOOLTIP_CONTENT_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(9, 9, 11, 0.94)',
  borderColor: '#3F3F46',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#FFFFFF',
};

const TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: '#FFFFFF',
  fontWeight: 700,
};

const TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: '#FFFFFF',
};

export const InfodiaCorporateSheet: React.FC<InfodiaCorporateSheetProps> = ({
  activeReport,
  allReports,
  canPrint = true,
  onRecordPrint,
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
    if (printingSheet || !canPrint) return;
    setPrintingSheet(true);
    try {
      const brandLogos = await preloadAllBrandLogos().catch((): Record<string, string> => ({}));
      const pdfBytes = generateInfodiaPdfBytes(activeReport, {
        alimarLogoDataUrl: brandLogos.alimar || null,
        brandLogos,
        allReports,
      });
      onRecordPrint?.(
        `${activeReport.reportDate} (Folio N° ${folioCode})`,
        'Imprimió ficha resumen INFODIA en PDF'
      );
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

  const artesanalSpeciesBars = useMemo(() => {
    const items = [
      { label: 'Anchoa / S. Común', val: capturasAnuales.artesanalAS, mes: capturasMes.artesanalAnchoaSComun, color: '#F59E0B' },
      { label: 'Artesanal Jurel', val: capturasAnuales.artesanalJurel, mes: capturasMes.artesanalJurel, color: '#38BDF8' },
      { label: 'Artesanal Mote', val: capturasAnuales.artesanalMote, mes: capturasMes.artesanalMote, color: '#14B8A6' },
      { label: 'Fauna Acompañante', val: capturasAnuales.artesanalFA, mes: capturasMes.artesanalFaunaAcompanante, color: '#10B981' },
      { label: 'Jibia Artesanal', val: capturasAnuales.jibiaArtesanal, mes: capturasMes.artesanalJibia, color: '#818CF8' },
    ];
    const maxVal = Math.max(1, ...items.map((i) => i.val));
    return items.map((i) => ({ ...i, pct: (i.val / maxVal) * 100 }));
  }, [capturasAnuales, capturasMes]);

  const displayedArtDays = useMemo(() => {
    if (showAllArtDays) return artesanalesDiarios;
    const withMovement = artesanalesDiarios.filter(
      (d) => d.total > 0 || d.lota > 0 || d.sVicente > 0 || d.ttp > 0 || d.jibia > 0
    );
    return withMovement.length > 0 ? withMovement : artesanalesDiarios.slice(0, 10);
  }, [artesanalesDiarios, showAllArtDays]);

  const portTotalsChartData = useMemo(
    () => [
      { puerto: 'Lota', Ano: Number(artesanalesTotales.anoLota.toFixed(1)), Mes: artesanalesTotales.mesLota, color: '#0EA5E9' },
      { puerto: 'S. Vicente', Ano: Number(artesanalesTotales.anoSVicente.toFixed(1)), Mes: artesanalesTotales.mesSVicente, color: '#14B8A6' },
      { puerto: 'TTP', Ano: Number(artesanalesTotales.anoTtp.toFixed(1)), Mes: artesanalesTotales.mesTtp, color: '#F59E0B' },
      { puerto: 'Jibia', Ano: Number(artesanalesTotales.anoJibia.toFixed(1)), Mes: artesanalesTotales.mesJibia, color: '#818CF8' },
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

  const splitIndex = Math.ceil(groupedPesqueras.length / 2);
  const leftPesqueras = useMemo(() => groupedPesqueras.slice(0, splitIndex), [groupedPesqueras, splitIndex]);
  const rightPesqueras = useMemo(() => groupedPesqueras.slice(splitIndex), [groupedPesqueras, splitIndex]);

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

  const renderPesqueraTable = (groups: typeof groupedPesqueras) => (
    <div className="bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead className="bg-zinc-900/60 text-zinc-200 border-b border-zinc-800/80">
            <tr>
              <th className="py-2 px-2.5 text-center font-semibold w-28 border-r border-zinc-800/80">
                Pesquera
              </th>
              <th className="py-2 px-3 text-left font-semibold">
                Embarcación / Sector · CIT
              </th>
              <th className="py-2 px-3 text-right font-semibold">
                Estado
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => {
              if (group.vessels.length === 0) {
                return (
                  <tr key={group.key} className="border-b border-zinc-800/70">
                    <td className="w-28 p-2.5 align-middle text-center bg-black/25 border-r border-zinc-800/80">
                      {group.logoSrc ? (
                        <div className="mx-auto w-22 h-11 bg-white/95 rounded px-1.5 py-1 flex items-center justify-center overflow-hidden">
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
                    <td colSpan={2} className="px-3 py-3 text-zinc-400 italic">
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
                    className={`hover:bg-zinc-800/35 transition-colors ${
                      isLastVessel ? 'border-b border-zinc-700/80' : 'border-b border-zinc-800/60'
                    }`}
                  >
                    {vIdx === 0 && (
                      <td
                        rowSpan={group.vessels.length}
                        className="w-28 p-2.5 align-middle text-center bg-black/25 border-r border-b border-zinc-700/80"
                      >
                        {group.logoSrc ? (
                          <div className="mx-auto w-22 h-11 bg-white/95 rounded px-1.5 py-1 flex items-center justify-center overflow-hidden">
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
                    <td className="px-3 py-1.5 min-w-0">
                      <div className="font-semibold text-white truncate">
                        {v.barco}
                      </div>
                      {v.citOFecha && (
                        <div className="text-[10px] text-zinc-400 truncate font-mono">
                          {v.citOFecha}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono font-semibold ${getMinimalistStatusBadgeClass(v.estadoPuerto)}`}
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
      </div>
    </div>
  );

  return (
    <section
      aria-label="Hoja Ejecutiva Minimalista INFODIA ALIMAR"
      className="space-y-6"
    >
      {/* Corporate Header Bar: translucent black matching dashboard tabs + white gradient fade behind ALIMAR logo */}
      <div className="bg-zinc-950/68 backdrop-blur-md border border-zinc-800/80 rounded-2xl flex flex-wrap items-stretch justify-between gap-4 overflow-hidden shadow-xl">
        <div className="flex items-stretch min-w-0">
          <div className="flex items-center bg-gradient-to-r from-white via-[#ECEEF2]/95 via-50% to-transparent pl-5 sm:pl-7 pr-14 sm:pr-20 py-3.5 shrink-0">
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
                  <span className="text-zinc-400 font-mono">Previo {activeReport.prevDate}</span>
                </>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight mt-0.5 truncate">
              {activeReport.companyName} — {formatDateEs(activeReport.reportDate)}
            </h1>
          </div>
        </div>

        <div className="px-5 py-3 flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Documento
            </span>
            <span className="font-mono text-sm font-bold text-zinc-100 tabular-nums">
              {folioLabel}
            </span>
          </div>
          <div className="border-l border-zinc-800/80 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Total Mes
            </span>
            <span className="font-oswald text-lg font-semibold text-white tabular-nums">
              {formatTon(summary.totalGeneralMes, 1)}{' '}
              <span className="text-[11px] font-sans font-normal text-zinc-400">t</span>
            </span>
          </div>
          <div className="border-l border-zinc-800/80 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Total Anual {activeReport.year}
            </span>
            <span className="font-oswald text-lg font-semibold text-white tabular-nums">
              {formatTon(summary.totalGeneralAnual, 1)}{' '}
              <span className="text-[11px] font-sans font-normal text-zinc-400">t</span>
            </span>
          </div>
          <div className="border-l border-zinc-800/80 pl-4 text-right">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-400">
              Avance Cuota Ind.
            </span>
            <span className="font-oswald text-lg font-semibold text-sky-400 tabular-nums">
              {formatPct(avancePct, 0)}
            </span>
          </div>
          {canPrint && (
            <button
              type="button"
              onClick={handlePrintSheetPdf}
              disabled={printingSheet}
              title="Imprimir INFODIA horizontal sin bordes (2 páginas)"
              className="no-print inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-800/90 border border-zinc-700 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {printingSheet ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-300" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-zinc-300" />
              )}
              {printingSheet ? 'Preparando...' : 'Imprimir'}
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 01 · PESCA FLOTA PROPIA (QUERELEMA, VICHUQUEN II, DON MANUEL, PANILONCO) */}
      {/* ===================================================================== */}
      <div className="space-y-4">
        <div className="bg-zinc-950/65 backdrop-blur-md border border-sky-500/35 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Ship className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
              01 · Pesca Flota Propia ALIMAR
            </h2>
            <span className="text-zinc-600 hidden sm:inline">|</span>
            <span className="text-xs text-zinc-300">
              PAM Querelema · PAM Vichuquén II · PAM Don Manuel · PAM Panilonco
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-300">
            <span>
              Ind. Mes: <strong className="text-white">{formatTon(summary.totalIndustrialMes, 1)} t</strong>
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              Total Anual PAM: <strong className="text-sky-300">{formatTon(pamTotals.totalAno, 1)} t</strong>
            </span>
            <span className="text-zinc-600">·</span>
            <span>{pamTotals.mareas} mareas</span>
          </div>
        </div>

        {/* 1A: Full-Width Flota PAM Propia Situación y Capturas Table */}
        <div className="bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="px-5 py-2.5 bg-zinc-900/55 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
              Situación y Capturas Flota PAM Propia ({pamFleet.length} naves)
            </span>
            <span className="text-[11px] font-mono text-zinc-300">
              Mes: <strong className="text-white">{formatTon(pamTotals.jurelMes + pamTotals.cabMes + pamTotals.otrosMes, 1)} t</strong>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
              <thead>
                <tr className="bg-zinc-900/55 text-zinc-200 border-b border-zinc-800/80">
                  <th className="py-2 px-3 font-semibold">PAM</th>
                  <th className="py-2 px-3 font-semibold">Patrón</th>
                  <th className="py-2 px-3 font-semibold">ETD</th>
                  <th className="py-2 px-3 font-semibold">QTH</th>
                  <th className="py-2 px-3 font-semibold">Condición</th>
                  <th className="py-2 px-3 font-semibold text-right border-l border-zinc-800/80">Jurel Mes</th>
                  <th className="py-2 px-3 font-semibold text-right">Cab. Mes</th>
                  <th className="py-2 px-3 font-semibold text-right">Otros Mes</th>
                  <th className="py-2 px-3 font-semibold text-right border-l border-zinc-800/80">Jurel Año</th>
                  <th className="py-2 px-3 font-semibold text-right">Caballa Año</th>
                  <th className="py-2 px-3 font-semibold text-right">Otros Año</th>
                  <th className="py-2 px-3 font-semibold text-right text-white">Total Anual</th>
                  <th className="py-2 px-3 font-semibold text-right">Mareas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {pamFleet.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-5 px-4 text-center text-zinc-400">
                      Sin registros de flota PAM en este reporte.
                    </td>
                  </tr>
                ) : (
                  pamFleet.map((v, idx) => {
                    const canonicalPam = normalizePamCanonicalName(v.pam);
                    const geo = analyzePamQth(canonicalPam, v.qth, v.condicion);
                    return (
                      <tr key={`${canonicalPam}_${idx}`} className="hover:bg-zinc-800/35 transition-colors">
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center justify-center min-w-[104px] px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(canonicalPam)}`}
                          >
                            {canonicalPam}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-zinc-200 whitespace-nowrap font-medium">{v.patron || '—'}</td>
                        <td className="py-2 px-3 font-mono text-zinc-300 whitespace-nowrap">{v.etd || '—'}</td>
                        <td className="py-2 px-3 font-mono text-zinc-200 whitespace-nowrap">
                          <span>{geo.rawQth || '—'}</span>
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
                        <td className="py-2 px-3 text-zinc-300 min-w-[190px]">{v.condicion || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-100 border-l border-zinc-800/80">{formatTon(v.jurelMensual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(v.cabMensual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(v.otrosMensual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-200 border-l border-zinc-800/80">{formatTon(v.jurelAnual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(v.caballaAnual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(v.otrosAnual)}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-white">{formatTon(v.totalAnual)}</td>
                        <td className="py-2 px-3 text-right font-mono text-zinc-300">{v.mareasAnuales}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {pamFleet.length > 0 && (
                <tfoot>
                  <tr className="bg-zinc-900/55 border-t border-zinc-700/80 font-semibold text-white">
                    <td colSpan={5} className="py-2 px-3 uppercase text-[11px] tracking-wider text-zinc-200">
                      Total Flota PAM Propia
                    </td>
                    <td className="py-2 px-3 text-right font-oswald text-sm border-l border-zinc-800/80">{formatTon(pamTotals.jurelMes)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabMes)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.otrosMes)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm border-l border-zinc-800/80">{formatTon(pamTotals.jurelAno)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabAno)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.otrosAno)}</td>
                    <td className="py-2 px-3 text-right font-oswald text-sm text-white">{formatTon(pamTotals.totalAno)}</td>
                    <td className="py-2 px-3 text-right font-mono">{pamTotals.mareas}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* 1B: Full-Width Interactive Coast QTH Map */}
        <FleetCoastMapPanel report={activeReport} />

        {/* 1C: Destino por Descarga PAM (7 cols) + Producción Industrial & Avance Cuota (5 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Destino por Descarga PAM + Horizontal Distribution Chart */}
          <div className="xl:col-span-7 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  Destino por Descarga PAM ({descargasPam.length} recaladas)
                </span>
                <span className="font-mono text-xs text-zinc-200">
                  Total Mes: <strong className="text-white">{formatTon(destinationTotals.capturaTon, 1)} t</strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-zinc-900/45 text-zinc-200 border-b border-zinc-800/80">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left font-semibold">Barco</th>
                      <th className="py-1.5 px-2 text-left font-semibold">Fecha</th>
                      <th className="py-1.5 px-2 text-left font-semibold">Hora</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Anunc.</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Captura</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Food Corp</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Isla Quihua</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Landes</th>
                      <th className="py-1.5 px-2.5 text-right font-semibold">Congelado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/65">
                    {descargasPam.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-5 px-3 text-center text-zinc-400">
                          Sin descargas PAM registradas en este período.
                        </td>
                      </tr>
                    ) : (
                      descargasPam.map((d, idx) => {
                        const canonicalBarco = normalizePamCanonicalName(d.barco);
                        return (
                        <tr key={`${canonicalBarco}_${d.fecha}_${idx}`} className="hover:bg-zinc-800/35">
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center justify-center min-w-[90px] px-2 py-0.5 rounded text-[10px] font-bold uppercase ${getPamBadgeClasses(canonicalBarco)}`}
                            >
                              {canonicalBarco}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 font-mono text-zinc-300 whitespace-nowrap">{d.fecha}</td>
                          <td className="py-1.5 px-2 font-mono text-zinc-400 whitespace-nowrap">{d.hora}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-400">{formatInt(d.anunciado)}</td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-white">{formatTon(d.capturaTon)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatTon(d.foodCorp)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(d.islaQuihua)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-300">{formatTon(d.landes)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(d.congelado)}</td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                  {descargasPam.length > 0 && (
                    <tfoot>
                      <tr className="bg-zinc-900/55 border-t border-zinc-700/80 font-bold text-white">
                        <td colSpan={3} className="py-1.5 px-2.5">TOTAL</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatInt(destinationTotals.anunciado)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.capturaTon)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.foodCorp)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.islaQuihua)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{formatTon(destinationTotals.landes)}</td>
                        <td className="py-1.5 px-2.5 text-right font-mono">{formatTon(destinationTotals.congelado)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-zinc-800/80 bg-black/25">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-300 mb-2">
                Distribución por Planta / Destino (ton)
              </span>
              <div className="h-32 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={destinationChartData} layout="vertical" margin={{ top: 0, right: 20, left: 6, bottom: 0 }} maxBarSize={16}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(63, 63, 70, 0.55)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#D4D4D8' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="destino" tick={{ fontSize: 11, fill: '#F4F4F5' }} width={76} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: 'rgba(255, 255, 255, 0.06)' }}
                      formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, 'Destino']}
                      contentStyle={TOOLTIP_CONTENT_STYLE}
                      labelStyle={TOOLTIP_LABEL_STYLE}
                      itemStyle={TOOLTIP_ITEM_STYLE}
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

          {/* Capturas Industriales Mes/Año + Rendimiento Planta + Gauge Avance Cuota */}
          <div className="xl:col-span-5 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-1.5">
                  <Factory className="w-3.5 h-3.5 text-sky-400" />
                  Flota Industrial & Rendimiento Planta ({activeMonthName})
                </span>
                <span className="font-oswald text-sm font-semibold text-white">
                  {formatTon(summary.totalIndustrialMes)} t mes
                </span>
              </div>

              <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* Industrial Monthly & Annual Breakdown */}
                <div className="sm:col-span-7 space-y-3">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-800/80 text-zinc-400 text-[10px] uppercase">
                        <th className="py-1 text-left font-semibold">Especie Industrial</th>
                        <th className="py-1 text-right font-semibold">{activeMonthName}</th>
                        <th className="py-1 text-right font-semibold">Año {activeReport.year}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/65">
                      <tr>
                        <td className="py-1.5 text-zinc-200">Jurel Industrial</td>
                        <td className="py-1.5 text-right font-mono text-white">{formatTon(capturasMes.industrialJurel)}</td>
                        <td className="py-1.5 text-right font-mono text-zinc-200">{formatTon(capturasAnuales.jurel)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 text-zinc-300">Caballa</td>
                        <td className="py-1.5 text-right font-mono text-zinc-300">{formatTon(capturasMes.industrialCaballa)}</td>
                        <td className="py-1.5 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.caballa)}</td>
                      </tr>
                      <tr>
                        <td className="py-1.5 text-zinc-300">A/S y otros</td>
                        <td className="py-1.5 text-right font-mono text-zinc-300">{formatTon(capturasMes.industrialAsOtros)}</td>
                        <td className="py-1.5 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.asYOtros)}</td>
                      </tr>
                      <tr className="bg-zinc-900/45 font-semibold">
                        <td className="py-1.5 text-white">Total Industrial</td>
                        <td className="py-1.5 text-right font-mono text-sky-300">{formatTon(summary.totalIndustrialMes)}</td>
                        <td className="py-1.5 text-right font-mono text-white">{formatTon(capturasAnuales.totalIndustrial)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Avance Cuota Industrial Gauge */}
                <div className="sm:col-span-5 bg-black/25 border border-zinc-800/75 rounded-xl p-3.5 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                    Avance Cuota Industrial
                  </span>
                  <div className="relative my-2 w-24 h-24 flex items-center justify-center">
                    <svg viewBox="0 0 80 80" className="w-24 h-24 -rotate-90">
                      <circle
                        cx="40"
                        cy="40"
                        r={gaugeRadius}
                        fill="none"
                        stroke="rgba(63, 63, 70, 0.55)"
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
                      <span className="font-oswald text-xl font-bold text-white">
                        {formatPct(avancePct, 0)}
                      </span>
                      <span className="text-[9px] text-zinc-400">capturado</span>
                    </div>
                  </div>
                  <div className="w-full space-y-1 text-left text-[10px]">
                    <div className="flex justify-between text-zinc-300">
                      <span>Jurel Ind.</span>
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
                </div>
              </div>
            </div>

            {/* Plant Yields: Harina / Aceite / Congelado */}
            <div className="border-t border-zinc-800/80 bg-black/25">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-zinc-900/45 text-zinc-200 border-b border-zinc-800/80">
                    <th className="py-1.5 px-3 text-left font-semibold">Planta · {activeMonthName}</th>
                    <th className="py-1.5 px-2.5 text-right font-semibold">Ton Mes</th>
                    <th className="py-1.5 px-2.5 text-right font-semibold">% Mes</th>
                    <th className="py-1.5 px-2.5 text-right font-semibold">Ton Año</th>
                    <th className="py-1.5 px-3 text-right font-semibold">% Año</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/65">
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-200 font-medium">Total Harina</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(summary.harinaTonMes, 2)}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-zinc-300">{formatPct(summary.harinaPctMes)}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(summary.harinaTonAno, 1)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatPct(summary.harinaPctAno)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-200 font-medium">Total Aceite</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(summary.aceiteTonMes, 2)}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-zinc-300">{formatPct(summary.aceitePctMes)}</td>
                    <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200">{formatTon(summary.aceiteTonAno, 1)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatPct(summary.aceitePctAno)}</td>
                  </tr>
                  <tr className="bg-zinc-900/45 font-medium">
                    <td className="py-1.5 px-3 text-zinc-100">Congelado</td>
                    <td colSpan={2} className="py-1.5 px-2.5 text-right font-mono text-white">
                      {formatTon(summary.congeladoMes, 2)} t mes
                    </td>
                    <td colSpan={2} className="py-1.5 px-3 text-right font-mono text-zinc-200">
                      {formatTon(summary.congeladoAnual, 1)} t año
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 1D: Cuotas Asignadas (5 cols) + Capturas Mix Anual Chart (7 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-5 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                Cuotas Asignadas y Pesca por Capturar {activeReport.year}
              </span>
              <span className="text-[11px] font-mono text-sky-300 font-semibold">
                Avance Ind.: {formatPct(avancePct, 0)}
              </span>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-zinc-800/65">
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Cuota Jurel LTP A+B</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaJurelLtpAB)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Jurel OROP-PS</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.jurelOropPs)}</td>
                  </tr>
                  <tr className="bg-zinc-900/45 font-semibold">
                    <td className="py-1.5 px-3.5 text-zinc-100">Total Jurel</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-white">{formatTon(cuotas.totalJurelCuota)}</td>
                  </tr>
                  <tr className="bg-zinc-800/55 font-bold">
                    <td className="py-1.5 px-3.5 text-white">Por Pescar Jurel</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-sky-300">{formatTon(cuotas.porPescarJurel)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Cuota A/S V-X LTP</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaAsVX)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Cuota A III-IV LTP</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaAIIIIV)}</td>
                  </tr>
                  <tr className="bg-zinc-800/55 font-bold">
                    <td className="py-1.5 px-3.5 text-white">Por Pescar A/S V-X A III-IV</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-amber-300">{formatTon(cuotas.porPescarAs)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Cuota Artesanal RAE</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.cuotaArtesanalRae)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Artesanal Cesión Industria</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.artesanalCesionIndustrial)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3.5 text-zinc-300">Artesanal Compra</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-zinc-200">{formatTon(cuotas.artesanalCompra)}</td>
                  </tr>
                  <tr className="bg-zinc-900/45 font-semibold">
                    <td className="py-1.5 px-3.5 text-zinc-100">Total Artesanal S/A</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-white">{formatTon(cuotas.totalArtesanalSA)}</td>
                  </tr>
                  <tr className="bg-zinc-800/55 font-bold">
                    <td className="py-1.5 px-3.5 text-white">Por Pescar Artesanal</td>
                    <td className="py-1.5 px-3.5 text-right font-mono text-emerald-300">{formatTon(cuotas.porPescarArtesanal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* CAPTURAS {year} Bar+% Chart */}
          <div className="xl:col-span-7 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-100 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-sky-400" />
                  Capturas {activeReport.year} — Mix Anual y Participación
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Comparativa consolidada de especies industriales, congelado y flota artesanal
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-white">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(63, 63, 70, 0.55)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#E4E4E7', fontWeight: 600 }}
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
                    cursor={{ fill: 'rgba(255, 255, 255, 0.06)' }}
                    formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, 'Captura']}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                  />
                  <Bar dataKey="ton" radius={[6, 6, 0, 0]}>
                    {annualCapturasBarData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                    <LabelList
                      dataKey="pctLabel"
                      position="top"
                      fill="#F4F4F5"
                      fontSize={10}
                      fontWeight={700}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-3 pt-3 border-t border-zinc-800/80 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {annualCapturasBarData.map((item) => (
                <div
                  key={item.name}
                  className="rounded-lg bg-black/25 border border-zinc-800/80 px-2 py-1.5"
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

        {/* 1E: Consolidado Anual — Matriz Mensual (7 cols) + Evolución Mensual Industrial vs Artesanal (5 cols) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-7 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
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
                  <thead className="bg-zinc-900/45 text-zinc-200 border-b border-zinc-800/80">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left font-semibold">MES</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Jurel</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Cab.</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Ind. Cong.</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Otros F/A</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Art. Jibia</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Art. Jurel</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Art. Mote</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Art. F/A</th>
                      <th className="py-1.5 px-2.5 text-right font-semibold">Art. S/A</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/65">
                    {resumenAnual.map((r) => (
                      <tr
                        key={r.mesNumero}
                        className={
                          r.mesNumero === activeReport.month
                            ? 'bg-zinc-800/50 font-semibold'
                            : 'hover:bg-zinc-800/35'
                        }
                      >
                        <td className="py-1 px-2.5 text-zinc-200 font-medium">{r.mes}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-white">{formatTon(r.industrialJurel, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-300">{formatTon(r.industrialCaballa, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-200">{formatTon(r.industrialCongProcesado, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.otrosFA, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalJibia, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-200">{formatTon(r.artesanalJurel, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalMote, 1)}</td>
                        <td className="py-1 px-1.5 text-right font-mono text-zinc-400">{formatTon(r.artesanalFA, 1)}</td>
                        <td className="py-1 px-2.5 text-right font-mono text-zinc-200">{formatTon(r.artesanalSA, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-zinc-900/55 border-t border-zinc-700/80 font-bold text-white">
                      <td className="py-1.5 px-2.5">TOTAL</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indJurel, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indCaballa, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.indCong, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.otrosFA, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artJibia, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artJurel, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artMote, 1)}</td>
                      <td className="py-1.5 px-1.5 text-right font-mono">{formatTon(resumenAnualTotals.artFA, 1)}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono">{formatTon(resumenAnualTotals.artSA, 1)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          <div className="xl:col-span-5 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-zinc-100">
                Evolución Mensual Industrial vs Artesanal ({activeReport.year})
              </span>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Comparativa mensual de toneladas capturadas por segmento
              </p>
            </div>

            <div className="h-56 flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={resumenTrendData} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(63, 63, 70, 0.55)" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fontSize: 10, fill: '#D4D4D8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 9, fill: '#A1A1AA' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip
                    formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, '']}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#E4E4E7' }} />
                  <Area type="monotone" dataKey="Industrial" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.22} strokeWidth={2} />
                  <Area type="monotone" dataKey="Artesanal" stroke="#14B8A6" fill="#14B8A6" fillOpacity={0.2} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-zinc-800/80 text-center">
              <div className="rounded-lg bg-black/25 border border-zinc-800/80 px-2.5 py-2">
                <span className="block text-[10px] text-zinc-400">Industrial Año</span>
                <span className="font-mono text-xs font-bold text-sky-300">{formatTon(capturasAnuales.totalIndustrial, 1)} t</span>
              </div>
              <div className="rounded-lg bg-black/25 border border-zinc-800/80 px-2.5 py-2">
                <span className="block text-[10px] text-zinc-400">Artesanal Año</span>
                <span className="font-mono text-xs font-bold text-emerald-300">{formatTon(capturasAnuales.totalArtesanal, 1)} t</span>
              </div>
              <div className="rounded-lg bg-black/25 border border-zinc-800/80 px-2.5 py-2">
                <span className="block text-[10px] text-zinc-400">Total General</span>
                <span className="font-mono text-xs font-bold text-white">{formatTon(capturasAnuales.totalAnual, 1)} t</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 02 · PESCA ARTESANAL (DESEMBARQUES POR PUERTO Y ESPECIES)     */}
      {/* ===================================================================== */}
      <div className="space-y-4 pt-2">
        <div className="bg-zinc-950/65 backdrop-blur-md border border-emerald-500/35 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Anchor className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
              02 · Pesca Artesanal
            </h2>
            <span className="text-zinc-600 hidden sm:inline">|</span>
            <span className="text-xs text-zinc-300">
              Puertos Lota · San Vicente · TTP · Jibia · Especies Artesanales
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-zinc-300">
            <span>
              Artesanal Mes: <strong className="text-white">{formatTon(summary.totalArtesanalMes, 1)} t</strong>
            </span>
            <span className="text-zinc-600">·</span>
            <span>
              Artesanal Año: <strong className="text-emerald-300">{formatTon(capturasAnuales.totalArtesanal, 1)} t</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Left: Capturas Artesanales Mes/Año por Especie + Saldo Cuota Artesanal */}
          <div className="xl:col-span-4 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  Capturas Artesanales ({activeMonthName} / {activeReport.year})
                </span>
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  {formatTon(capturasAnuales.totalArtesanal, 1)} t año
                </span>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-900/45 text-zinc-300 border-b border-zinc-800/80 text-[10px] uppercase">
                    <th className="py-1.5 px-3 text-left font-semibold">Especie</th>
                    <th className="py-1.5 px-3 text-right font-semibold">{activeMonthName} (t)</th>
                    <th className="py-1.5 px-3 text-right font-semibold">Año {activeReport.year} (t)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/65">
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Jibia</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasMes.artesanalJibia)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.jibiaArtesanal)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Jurel</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasMes.artesanalJurel)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.artesanalJurel)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-300">Mote</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasMes.artesanalMote)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.artesanalMote)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-200">Anchoa / S. Común</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasMes.artesanalAnchoaSComun)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasAnuales.artesanalAS)}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-3 text-zinc-200">Fauna Acompañante</td>
                    <td className="py-1.5 px-3 text-right font-mono text-white">{formatTon(capturasMes.artesanalFaunaAcompanante)}</td>
                    <td className="py-1.5 px-3 text-right font-mono text-zinc-300">{formatTon(capturasAnuales.artesanalFA)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-zinc-900/55 border-t border-zinc-700/80 font-bold text-white">
                    <td className="py-2 px-3">TOTAL ARTESANAL</td>
                    <td className="py-2 px-3 text-right font-mono">{formatTon(summary.totalArtesanalMes)}</td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-300">{formatTon(capturasAnuales.totalArtesanal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="p-4 border-t border-zinc-800/80 bg-black/25 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-300">
                <span>Participación Anual por Especie</span>
                <span className="font-mono text-emerald-300">Por Pescar Art.: {formatTon(cuotas.porPescarArtesanal, 1)} t</span>
              </div>
              {artesanalSpeciesBars.map((item) => (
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

          {/* Center: Descarga Diaria Artesanales por Puerto */}
          <div className="xl:col-span-5 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col justify-between">
            <div>
              <div className="bg-zinc-900/55 px-4 py-2.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  Descarga Diaria {activeMonthName} · Puertos Artesanales
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllArtDays((v) => !v)}
                  className="text-[10px] font-semibold px-2.5 py-0.5 rounded bg-zinc-900/75 border border-zinc-700 text-zinc-200 hover:text-white cursor-pointer"
                >
                  {showAllArtDays ? 'Solo con movimiento' : `Ver todos (${artesanalesDiarios.length})`}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-zinc-900/45 text-zinc-200 border-b border-zinc-800/80">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left font-semibold">Fecha</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Lota</th>
                      <th className="py-1.5 px-2 text-right font-semibold">S. Vic.</th>
                      <th className="py-1.5 px-2 text-right font-semibold">TTP</th>
                      <th className="py-1.5 px-2 text-right font-semibold">Jibia</th>
                      <th className="py-1.5 px-2.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/65">
                    {displayedArtDays.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-5 px-3 text-center text-zinc-400">
                          Sin descargas artesanales registradas.
                        </td>
                      </tr>
                    ) : (
                      displayedArtDays.map((a, idx) => (
                        <tr key={`${a.fecha}_${idx}`} className="hover:bg-zinc-800/35">
                          <td className="py-1.5 px-2.5 font-mono text-zinc-300 whitespace-nowrap">{a.fecha}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-400">{formatTon(a.lota)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-400">{formatTon(a.sVicente)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-200">{formatTon(a.ttp)}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-zinc-400">{formatTon(a.jibia)}</td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold text-white">{formatTon(a.total)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-zinc-900/50 border-t border-zinc-700/80 font-semibold text-zinc-200">
                      <td className="py-1.5 px-2.5">TOTAL MES</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesLota, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesSVicente, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesTtp, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.mesJibia, 1)}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono text-white">{formatTon(artesanalesTotales.mesTotal, 1)}</td>
                    </tr>
                    <tr className="bg-zinc-800/60 font-bold text-white border-t border-zinc-700/80">
                      <td className="py-1.5 px-2.5">TOTAL AÑO</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoLota, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoSVicente, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoTtp, 1)}</td>
                      <td className="py-1.5 px-2 text-right font-mono">{formatTon(artesanalesTotales.anoJibia, 1)}</td>
                      <td className="py-1.5 px-2.5 text-right font-mono text-emerald-300">{formatTon(artesanalesTotales.anoTotal, 1)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* Right: Acumulado Anual por Puerto Artesanal */}
          <div className="xl:col-span-3 bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-zinc-100">
                Acumulado Anual por Puerto
              </span>
              <span className="block text-[11px] text-zinc-400 mt-0.5">
                Toneladas acumuladas {activeReport.year}
              </span>
            </div>

            <div className="h-44 flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={portTotalsChartData} maxBarSize={28} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(63, 63, 70, 0.55)" vertical={false} />
                  <XAxis dataKey="puerto" tick={{ fontSize: 10, fill: '#E4E4E7' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 9, fill: '#A1A1AA' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.06)' }}
                    formatter={(v: unknown) => [`${formatTon(Number(v), 1)} t`, 'Año']}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                  />
                  <Bar dataKey="Ano" radius={[4, 4, 0, 0]}>
                    {portTotalsChartData.map((entry) => (
                      <Cell key={entry.puerto} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-zinc-800/80 text-xs">
              {portTotalsChartData.map((p) => (
                <div key={p.puerto} className="rounded-lg bg-black/25 border border-zinc-800/80 px-2.5 py-2">
                  <span className="block text-[10px] text-zinc-400 font-medium">{p.puerto}</span>
                  <span className="font-mono text-xs font-bold text-white block">{formatTon(p.Ano, 1)} t</span>
                  <span className="font-mono text-[10px] text-zinc-400">Mes: {formatTon(p.Mes, 1)} t</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 03 · FLOTA DE OTRAS PESQUERAS (TERCEROS) — AL FINAL SIN SCROLL */}
      {/* ===================================================================== */}
      <div className="space-y-4 pt-2">
        <div className="bg-zinc-950/65 backdrop-blur-md border border-amber-500/35 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
                03 · Flota de Otras Pesqueras (Terceros)
              </h2>
              <span className="text-zinc-600 hidden sm:inline">|</span>
              <span className="text-xs font-mono text-zinc-300">
                {fleetStatusStats.total} embarcaciones · En Zona (ZP): <strong className="text-white">{fleetStatusStats.zp}</strong> · Puerto: <strong className="text-zinc-200">{fleetStatusStats.pto}</strong>
                {fleetStatusStats.dique > 0 ? ` · Dique/ASMAR: ${fleetStatusStats.dique}` : ''}
              </span>
            </div>
            {activeReport.prevDate && (
              <p className="text-[11px] font-mono text-zinc-400">
                Comparativa operativa: Previo {activeReport.prevDate} · Actual {activeReport.reportDate}
              </p>
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={fleetSearch}
              onChange={(e) => setFleetSearch(e.target.value)}
              placeholder="Filtrar nave, pesquera o QTH..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-black/50 border border-zinc-700/80 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400"
            />
          </div>
        </div>

        {groupedPesqueras.length === 0 ? (
          <div className="bg-zinc-950/65 backdrop-blur-md border border-zinc-800/80 rounded-xl py-8 text-center text-xs text-zinc-400">
            Sin embarcaciones de terceros que coincidan con el filtro.
          </div>
        ) : rightPesqueras.length === 0 ? (
          renderPesqueraTable(leftPesqueras)
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {renderPesqueraTable(leftPesqueras)}
            {renderPesqueraTable(rightPesqueras)}
          </div>
        )}
      </div>
    </section>
  );
};
