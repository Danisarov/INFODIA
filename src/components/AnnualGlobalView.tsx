import React, { useMemo, useState } from 'react';
import { BarChart3, Check, FileSpreadsheet, PieChart, Layers, Ship, Anchor, Factory } from 'lucide-react';
import {
  MONTH_NAMES_ES,
  MONTH_SHORT_ES,
  type InfodiaReportDoc,
} from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from '../utils/formatters';
import { exportAnnualInfodiaDatabase } from '../utils/annualExcelExport';
import { getPamBadgeClasses, getPamChartPalette, normalizePamCanonicalName } from '../utils/pamColors';
import { BarChart3D, PieChart3D, type Bar3DItem, type Pie3DSlice } from './Charts3D';
import { AnnualChileMapPanel } from './AnnualChileMapPanel';

interface AnnualGlobalViewProps {
  workspaceId: string;
  activeReport: InfodiaReportDoc;
  allReports: InfodiaReportDoc[];
  selectedYear: number | 'all';
  canEdit?: boolean;
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onSelectReport?: (reportId: string) => void;
}

export const AnnualGlobalView: React.FC<AnnualGlobalViewProps> = ({
  workspaceId,
  activeReport,
  allReports,
  selectedYear,
  canEdit = false,
  canPrint = true,
  onRecordPrint,
  onSelectReport,
}) => {
  const availableYears = useMemo(
    () => Array.from(new Set(allReports.map((r) => r.year))).sort((a, b) => a - b),
    [allReports]
  );

  const [barMode, setBarMode] = useState<'fleet' | 'years'>('fleet');
  const [exportingDb, setExportingDb] = useState(false);
  const [exportedSuccess, setExportedSuccess] = useState(false);

  // Latest report per year (contains the cumulative annual figures for that year)
  const latestByYear = useMemo(() => {
    const map = new Map<number, InfodiaReportDoc>();
    allReports.forEach((r) => {
      const existing = map.get(r.year);
      if (!existing || r.reportDate > existing.reportDate) {
        map.set(r.year, r);
      }
    });
    return map;
  }, [allReports]);

  // Target report whose annual figures drive the detailed annual view
  const focusReport = useMemo(() => {
    if (selectedYear !== 'all') {
      return latestByYear.get(selectedYear) || activeReport;
    }
    return latestByYear.get(activeReport.year) || activeReport;
  }, [selectedYear, latestByYear, activeReport]);

  // Global aggregate across all years when selectedYear === 'all', or single year when filtered
  const globalTotals = useMemo(() => {
    const targetReports =
      selectedYear === 'all'
        ? Array.from(latestByYear.values())
        : [focusReport];

    return targetReports.reduce(
      (acc, r) => {
        const ind = r.summary.totalIndustrialAnual;
        const art = r.summary.totalArtesanalAnual;
        const gen = r.summary.totalGeneralAnual || ind + art;
        return {
          industrial: acc.industrial + ind,
          artesanal: acc.artesanal + art,
          general: acc.general + gen,
          harina: acc.harina + r.summary.harinaTonAno,
          aceite: acc.aceite + r.summary.aceiteTonAno,
          congelado: acc.congelado + r.summary.congeladoAnual,
          jurelInd: acc.jurelInd + r.capturasAnuales.jurel,
          caballaInd: acc.caballaInd + r.capturasAnuales.caballa,
          otrosInd: acc.otrosInd + r.capturasAnuales.asYOtros,
          artJurel: acc.artJurel + r.capturasAnuales.artesanalJurel,
          artAS: acc.artAS + r.capturasAnuales.artesanalAS,
          artMote: acc.artMote + r.capturasAnuales.artesanalMote,
          artFA: acc.artFA + r.capturasAnuales.artesanalFA,
          artJibia: acc.artJibia + r.capturasAnuales.jibiaArtesanal,
          artLota: acc.artLota + r.artesanalesTotales.anoLota,
          artSVicente: acc.artSVicente + r.artesanalesTotales.anoSVicente,
          artTtp: acc.artTtp + r.artesanalesTotales.anoTtp,
        };
      },
      {
        industrial: 0,
        artesanal: 0,
        general: 0,
        harina: 0,
        aceite: 0,
        congelado: 0,
        jurelInd: 0,
        caballaInd: 0,
        otrosInd: 0,
        artJurel: 0,
        artAS: 0,
        artMote: 0,
        artFA: 0,
        artJibia: 0,
        artLota: 0,
        artSVicente: 0,
        artTtp: 0,
      }
    );
  }, [selectedYear, latestByYear, focusReport]);

  // 12-month consolidated rows for the focused year
  const monthlyRows = useMemo(() => {
    return MONTH_NAMES_ES.map((mName, idx) => {
      const mNum = idx + 1;
      const fromResumen = focusReport.resumenAnual.find((m) => m.mesNumero === mNum);

      // Fallback from uploaded reports for that month if resumenAnual is missing
      const monthReports = allReports.filter(
        (r) => r.year === focusReport.year && r.month === mNum
      );
      const latestMonthRep = monthReports[0];

      const indJurel = fromResumen
        ? fromResumen.industrialJurel
        : latestMonthRep?.capturasMes.industrialJurel || 0;
      const indCaballa = fromResumen
        ? fromResumen.industrialCaballa
        : latestMonthRep?.capturasMes.industrialCaballa || 0;
      const indCong = fromResumen
        ? fromResumen.industrialCongProcesado
        : latestMonthRep?.summary.congeladoMes || 0;
      const otrosFA = fromResumen
        ? fromResumen.otrosFA
        : latestMonthRep?.capturasMes.industrialAsOtros || 0;

      const artJibia = fromResumen
        ? fromResumen.artesanalJibia
        : latestMonthRep?.capturasMes.artesanalJibia || 0;
      const artJurel = fromResumen
        ? fromResumen.artesanalJurel
        : latestMonthRep?.capturasMes.artesanalJurel || 0;
      const artMote = fromResumen
        ? fromResumen.artesanalMote
        : latestMonthRep?.capturasMes.artesanalMote || 0;
      const artFA = fromResumen
        ? fromResumen.artesanalFA
        : latestMonthRep?.capturasMes.artesanalFaunaAcompanante || 0;
      const artSA = fromResumen
        ? fromResumen.artesanalSA
        : latestMonthRep?.capturasMes.artesanalAnchoaSComun || 0;

      const totalInd = indJurel + indCaballa + otrosFA;
      const totalArt = artJibia + artJurel + artMote + artFA + artSA;

      return {
        mes: mName,
        short: MONTH_SHORT_ES[idx],
        mesNumero: mNum,
        indJurel,
        indCaballa,
        indCong,
        otrosFA,
        artJibia,
        artJurel,
        artMote,
        artFA,
        artSA,
        totalInd,
        totalArt,
        totalMes: totalInd + totalArt,
      };
    });
  }, [focusReport, allReports]);

  // 3D Bar Chart #1 items: Monthly Industrial vs Artesanal OR Multi-Year comparison
  const canCompareYears = availableYears.length > 1;
  const effectiveBarMode = canCompareYears ? barMode : 'fleet';

  const monthly3DBarData = useMemo(() => {
    if (effectiveBarMode === 'years' && canCompareYears) {
      const y1 = availableYears[0];
      const y2 = availableYears[availableYears.length - 1];
      const r1 = latestByYear.get(y1);
      const r2 = latestByYear.get(y2);

      const items: Bar3DItem[] = MONTH_SHORT_ES.map((short, idx) => {
        const mNum = idx + 1;
        const row1 = r1?.resumenAnual.find((m) => m.mesNumero === mNum);
        const row2 = r2?.resumenAnual.find((m) => m.mesNumero === mNum);
        const v1 = row1
          ? row1.industrialJurel +
            row1.industrialCaballa +
            row1.otrosFA +
            row1.artesanalJibia +
            row1.artesanalJurel +
            row1.artesanalMote +
            row1.artesanalFA +
            row1.artesanalSA
          : allReports.find((r) => r.year === y1 && r.month === mNum)?.summary.totalGeneralMes || 0;
        const v2 = row2
          ? row2.industrialJurel +
            row2.industrialCaballa +
            row2.otrosFA +
            row2.artesanalJibia +
            row2.artesanalJurel +
            row2.artesanalMote +
            row2.artesanalFA +
            row2.artesanalSA
          : allReports.find((r) => r.year === y2 && r.month === mNum)?.summary.totalGeneralMes || 0;

        return {
          label: short,
          subLabel: `${MONTH_NAMES_ES[idx]} (${y1} vs ${y2})`,
          values: {
            y1: v1,
            y2: v2,
          },
        };
      });

      return {
        items,
        series: [
          {
            key: 'y1',
            label: `Año ${y1}`,
            frontColor: '#64748B',
            topColor: '#94A3B8',
            sideColor: '#475569',
          },
          {
            key: 'y2',
            label: `Año ${y2}`,
            frontColor: '#CBD5E1',
            topColor: '#F1F5F9',
            sideColor: '#94A3B8',
          },
        ],
      };
    }

    return {
      items: monthlyRows.map((row) => ({
        label: row.short,
        subLabel: `${row.mes} ${focusReport.year}`,
        values: {
          industrial: row.totalInd,
          artesanal: row.totalArt,
        },
      })),
      series: [
        {
          key: 'industrial',
          label: 'Flota Industrial',
          frontColor: '#CBD5E1',
          topColor: '#F1F5F9',
          sideColor: '#94A3B8',
        },
        {
          key: 'artesanal',
          label: 'Flota Artesanal',
          frontColor: '#64748B',
          topColor: '#94A3B8',
          sideColor: '#475569',
        },
      ],
    };
  }, [effectiveBarMode, canCompareYears, availableYears, latestByYear, allReports, monthlyRows, focusReport.year]);

  // 3D Bar Chart #2 items: Annual Capture by PAM Vessel (using the 4 exact PAM colors!)
  const pam3DBarItems: Bar3DItem[] = useMemo(() => {
    return focusReport.pamFleet.map((v) => {
      const canonicalPam = normalizePamCanonicalName(v.pam);
      return {
        label: canonicalPam,
        subLabel: `${canonicalPam} · ${v.mareasAnuales} mareas en ${focusReport.year}`,
        values: { total: v.totalAnual },
        customColors: { total: getPamChartPalette(canonicalPam) },
      };
    });
  }, [focusReport]);

  // 3D Pie Chart #1: Global Species Composition (Grays/Silvers/Neutrals — zero celeste)
  const speciesPieSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Jurel Industrial',
        value: globalTotals.jurelInd,
        topColor: '#F1F5F9',
        sideColor: '#94A3B8',
      },
      {
        label: 'Artesanal S/A',
        value: globalTotals.artAS,
        topColor: '#CBD5E1',
        sideColor: '#64748B',
      },
      {
        label: 'Artesanal Jurel',
        value: globalTotals.artJurel,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
      {
        label: 'Caballa Industrial',
        value: globalTotals.caballaInd,
        topColor: '#64748B',
        sideColor: '#334155',
      },
      {
        label: 'Mote / F/A / Jibia',
        value: globalTotals.artMote + globalTotals.artFA + globalTotals.artJibia + globalTotals.otrosInd,
        topColor: '#475569',
        sideColor: '#1E293B',
      },
    ];
  }, [globalTotals]);

  // 3D Pie Chart #2: PAM Fleet Participation (using the 4 exact PAM spreadsheet colors!)
  const pamPieSlices: Pie3DSlice[] = useMemo(() => {
    return focusReport.pamFleet.map((v) => {
      const canonicalPam = normalizePamCanonicalName(v.pam);
      const p = getPamChartPalette(canonicalPam);
      return {
        label: canonicalPam,
        value: v.totalAnual,
        topColor: p.topColor,
        sideColor: p.sideColor,
      };
    });
  }, [focusReport]);

  // 3D Pie Chart #3: Artesanal by Port (Lota / San Vicente / TTP)
  const artesanalPortSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Puerto Lota',
        value: globalTotals.artLota,
        topColor: '#E2E8F0',
        sideColor: '#94A3B8',
      },
      {
        label: 'San Vicente',
        value: globalTotals.artSVicente,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
      {
        label: 'Puerto TTP',
        value: globalTotals.artTtp,
        topColor: '#64748B',
        sideColor: '#334155',
      },
    ];
  }, [globalTotals]);

  const indSharePct = globalTotals.general > 0 ? (globalTotals.industrial / globalTotals.general) * 100 : 0;
  const artSharePct = globalTotals.general > 0 ? (globalTotals.artesanal / globalTotals.general) * 100 : 0;

  const annualReportsInScope = useMemo(() => {
    if (selectedYear === 'all' && availableYears.length > 1) {
      return allReports;
    }
    return allReports.filter((r) => r.year === focusReport.year);
  }, [allReports, availableYears.length, focusReport.year, selectedYear]);

  const exportScopeLabel =
    selectedYear === 'all' && availableYears.length > 1
      ? `${availableYears[0]}–${availableYears[availableYears.length - 1]}`
      : String(focusReport.year);

  const handleExportAnnualDatabase = () => {
    if (!canEdit || exportingDb || annualReportsInScope.length === 0) return;
    setExportingDb(true);
    try {
      const result = exportAnnualInfodiaDatabase(allReports, {
        focusYear: focusReport.year,
        selectedYear,
        allReports,
      });
      onRecordPrint?.(
        `Base de Datos Anual ${exportScopeLabel} (.xlsx)`,
        `Descargó planilla consolidada día a día (${result.reportCount} INFODIAS, ${result.sheetCount} hojas)`
      );
      setExportedSuccess(true);
      setTimeout(() => setExportedSuccess(false), 2600);
    } finally {
      setExportingDb(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">
            {focusReport.companyName} · Consolidado al {formatDateEs(focusReport.reportDate)}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            {selectedYear === 'all' && availableYears.length > 1
              ? `Análisis Global Anual (${availableYears.join(' – ')})`
              : `Análisis Global Anual ${focusReport.year}`}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <button
              type="button"
              disabled={exportingDb || annualReportsInScope.length === 0}
              onClick={handleExportAnnualDatabase}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700/85 hover:bg-emerald-600 border border-emerald-500/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              title="Descargar base de datos completa día a día en hoja de cálculo Excel (Solo Editor y Administrador)"
            >
              {exportedSuccess ? (
                <Check className="w-4 h-4 shrink-0 text-emerald-200" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
              )}
              <span>
                {exportingDb
                  ? 'Generando planilla...'
                  : exportedSuccess
                  ? 'Base de datos descargada'
                  : `Descargar Base de Datos ${exportScopeLabel} (.xlsx)`}
              </span>
            </button>
          )}
          <div className="flex items-center gap-2 text-xs text-zinc-300 bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 px-3 py-2 rounded-lg whitespace-nowrap shrink-0">
            <Layers className="w-3.5 h-3.5 text-zinc-300" />
            <span className="tabular-nums">
              {selectedYear === 'all'
                ? `${latestByYear.size} ${latestByYear.size === 1 ? 'año consolidado' : 'años consolidados'}`
                : `Año base ${focusReport.year}`}{' '}
              · {annualReportsInScope.length} INFODIAS
            </span>
          </div>
        </div>
      </div>

      {/* Global Annual KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Captura Global Acumulada</span>
            <Layers className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(globalTotals.general, 1)} <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>Avance cuota año {focusReport.year}</span>
            <span className="font-mono font-semibold text-zinc-200">
              {formatPct(focusReport.summary.avanceCuotaIndustrialPct, 0)}
            </span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Industrial Anual</span>
            <Ship className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(globalTotals.industrial, 1)} <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>Participación global</span>
            <span className="font-mono font-semibold text-zinc-200">{formatPct(indSharePct, 1)}</span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Artesanal Anual</span>
            <Anchor className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(globalTotals.artesanal, 1)} <span className="text-xs font-sans font-normal text-zinc-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>Participación global</span>
            <span className="font-mono font-semibold text-zinc-200">{formatPct(artSharePct, 1)}</span>
          </div>
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Harina, Aceite y Congelado</span>
            <Factory className="w-4 h-4 text-zinc-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatInt(globalTotals.harina)} <span className="text-xs font-sans font-normal text-zinc-400">ton harina</span>
          </p>
          <div className="mt-3 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400">
            <span>Aceite {formatInt(globalTotals.aceite)} t</span>
            <span className="font-oswald text-sm text-zinc-200">
              Cong. {formatTon(globalTotals.congelado, 0)} t
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Detailed Map of Chile (Relief, Regions, 346 Comunas, Coordinates & Annual PAM Fleet) */}
      <AnnualChileMapPanel
        workspaceId={workspaceId}
        allReports={allReports}
        selectedYear={selectedYear}
        focusYear={focusReport.year}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onSelectReport={onSelectReport}
      />

      {/* 3D Bar Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-zinc-300" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Gráfico de Barras 3D · Evolución Mensual {focusReport.year}
                </h2>
                <p className="text-xs text-zinc-400">
                  Comparativo mensual en volumen isométrico 3D (toneladas)
                </p>
              </div>
            </div>

            {canCompareYears && (
              <div className="flex items-center gap-1 p-1 bg-zinc-900/75 border border-zinc-800/80 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setBarMode('fleet')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    effectiveBarMode === 'fleet'
                      ? 'bg-zinc-700 text-white font-medium'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  Ind. vs Art.
                </button>
                <button
                  type="button"
                  onClick={() => setBarMode('years')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    effectiveBarMode === 'years'
                      ? 'bg-zinc-700 text-white font-medium'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {availableYears[0]} vs {availableYears[availableYears.length - 1]}
                </button>
              </div>
            )}
          </div>

          <BarChart3D
            items={monthly3DBarData.items}
            series={monthly3DBarData.series}
            unit="ton"
            height={220}
          />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Barras 3D · Captura Anual PAM
              </h2>
              <p className="text-xs text-zinc-400">
                Total acumulado {focusReport.year} por embarcación propia
              </p>
            </div>
          </div>

          <BarChart3D
            items={pam3DBarItems}
            series={[
              {
                key: 'total',
                label: 'Total Anual',
                frontColor: '#94A3B8',
                topColor: '#CBD5E1',
                sideColor: '#475569',
              },
            ]}
            unit="ton"
            height={220}
            showLegend={false}
          />
        </div>
      </div>

      {/* 3D Pie Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Composición Global de Capturas
              </h2>
              <p className="text-xs text-zinc-400">
                Participación porcentual por especie y segmento de flota
              </p>
            </div>
          </div>

          <PieChart3D slices={speciesPieSlices} unit="ton" />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Participación Flota PAM {focusReport.year}
              </h2>
              <p className="text-xs text-zinc-400">
                Distribución anual entre naves propias con sus tonos identificatorios
              </p>
            </div>
          </div>

          <PieChart3D slices={pamPieSlices} unit="ton" />
        </div>
      </div>

      {/* Secondary 3D Pie + PAM Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Desembarque Artesanal por Puerto
              </h2>
              <p className="text-xs text-zinc-400">
                Acumulado anual distribuido entre Lota, San Vicente y TTP
              </p>
            </div>
          </div>

          <PieChart3D slices={artesanalPortSlices} unit="ton" />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <h2 className="text-base font-semibold text-white">
            Rendimiento Anual por PAM ({focusReport.year})
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Resumen anual de mareas, jurel, caballa y promedio por marea
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
                  <th className="py-2 px-3 font-medium">PAM</th>
                  <th className="py-2 px-3 font-medium text-right">Mareas</th>
                  <th className="py-2 px-3 font-medium text-right">Prom./Marea</th>
                  <th className="py-2 px-3 font-medium text-right">Total Anual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {focusReport.pamFleet.map((v, i) => {
                  const canonicalPam = normalizePamCanonicalName(v.pam);
                  const avg = v.mareasAnuales > 0 ? v.totalAnual / v.mareasAnuales : 0;
                  return (
                    <tr key={`${canonicalPam}_${i}`} className="hover:bg-zinc-900/60">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[104px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(canonicalPam)}`}
                        >
                          {canonicalPam}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-300">
                        {v.mareasAnuales}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-300">
                        {formatTon(avg, 1)} t
                      </td>
                      <td className="py-2.5 px-3 text-right font-oswald text-sm font-medium text-white">
                        {formatTon(v.totalAnual)} t
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 12-Month Consolidated Annual Ledger */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800/80">
          <h2 className="text-base font-semibold text-white">
            Resumen Mensual Global {focusReport.year}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Desglose completo de enero a diciembre para capturas industriales, congelado y artesanales
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
                <th className="py-2.5 px-3 font-medium">Mes</th>
                <th className="py-2.5 px-3 font-medium text-right">Ind. Jurel</th>
                <th className="py-2.5 px-3 font-medium text-right">Ind. Caballa</th>
                <th className="py-2.5 px-3 font-medium text-right">Ind. Congelado</th>
                <th className="py-2.5 px-3 font-medium text-right">Art. Jurel</th>
                <th className="py-2.5 px-3 font-medium text-right">Art. Mote</th>
                <th className="py-2.5 px-3 font-medium text-right">Art. F/A</th>
                <th className="py-2.5 px-3 font-medium text-right">Art. S/A</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Mes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {monthlyRows.map((r) => (
                <tr
                  key={r.mes}
                  className={r.totalMes > 0 ? 'hover:bg-zinc-900/60' : 'opacity-60'}
                >
                  <td className="py-2.5 px-3 font-medium text-zinc-200">{r.mes}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(r.indJurel, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{formatTon(r.indCaballa, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{formatTon(r.indCong, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(r.artJurel, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{formatTon(r.artMote, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{formatTon(r.artFA, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-200">{formatTon(r.artSA, 1)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm font-semibold text-white">
                    {formatTon(r.totalMes, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-zinc-800/80 bg-zinc-900/80 font-semibold text-white">
                <td className="py-3 px-3">TOTAL {focusReport.year}</td>
                <td className="py-3 px-3 text-right font-oswald text-sm">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.indJurel, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm text-zinc-300">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.indCaballa, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm text-zinc-300">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.indCong, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.artJurel, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm text-zinc-300">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.artMote, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm text-zinc-300">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.artFA, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-sm">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.artSA, 0), 1)}
                </td>
                <td className="py-3 px-3 text-right font-oswald text-base text-white">
                  {formatTon(monthlyRows.reduce((s, r) => s + r.totalMes, 0), 1)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
