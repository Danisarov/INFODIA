import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { ArrowUpRight, BarChart3, PieChart } from 'lucide-react';
import { MONTH_SHORT_ES, type InfodiaReportDoc } from '../types/infodia';
import { formatTon } from '../utils/formatters';
import { getPamChartPalette } from '../utils/pamColors';
import { BarChart3D, PieChart3D, type Bar3DItem, type Pie3DSlice } from './Charts3D';
import { InfodiaCorporateSheet } from './InfodiaCorporateSheet';

interface DashboardOverviewProps {
  activeReport: InfodiaReportDoc;
  allReports: InfodiaReportDoc[];
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onNavigateTab: (tab: 'infodia' | 'annual' | 'archive') => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  activeReport,
  allReports,
  selectedYear,
  canPrint = true,
  onRecordPrint,
  onNavigateTab,
}) => {
  const {
    capturasMes,
    pamFleet,
    descargasPam,
    artesanalesDiarios,
    artesanalesTotales,
    resumenAnual,
  } = activeReport;

  const yearsPresent = useMemo(
    () => Array.from(new Set(allReports.map((r) => r.year))).sort(),
    [allReports]
  );
  const showMultiYearChart = yearsPresent.length > 1 && selectedYear === 'all';

  // Build 12-month comparative chart data when multiple years exist
  const chartData = useMemo(() => {
    if (showMultiYearChart) {
      const y1 = yearsPresent[0];
      const y2 = yearsPresent[yearsPresent.length - 1];
      return MONTH_SHORT_ES.map((label, idx) => {
        const mNum = idx + 1;
        const r1 = allReports.find((r) => r.year === y1 && r.month === mNum);
        const r2 = allReports.find((r) => r.year === y2 && r.month === mNum);
        const row1 =
          activeReport.year === y1 ? resumenAnual.find((m) => m.mesNumero === mNum) : undefined;
        const row2 =
          activeReport.year === y2 ? resumenAnual.find((m) => m.mesNumero === mNum) : undefined;

        const val1 = r1
          ? r1.summary.totalGeneralMes
          : row1
          ? row1.industrialJurel + row1.industrialCaballa + row1.artesanalJurel + row1.artesanalSA
          : 0;
        const val2 = r2
          ? r2.summary.totalGeneralMes
          : row2
          ? row2.industrialJurel + row2.industrialCaballa + row2.artesanalJurel + row2.artesanalSA
          : 0;

        return {
          mes: label,
          [`Año ${y1}`]: Number(val1.toFixed(1)),
          [`Año ${y2}`]: Number(val2.toFixed(1)),
        };
      });
    }

    return MONTH_SHORT_ES.map((label, idx) => {
      const mNum = idx + 1;
      const fromResumen = resumenAnual.find((m) => m.mesNumero === mNum);
      const fromUploaded = allReports.find(
        (r) =>
          (selectedYear === 'all' ? r.year === activeReport.year : r.year === selectedYear) &&
          r.month === mNum
      );

      const industrial = fromResumen
        ? fromResumen.industrialJurel + fromResumen.industrialCaballa + fromResumen.otrosFA
        : fromUploaded
        ? fromUploaded.summary.totalIndustrialMes
        : 0;

      const artesanal = fromResumen
        ? fromResumen.artesanalJibia +
          fromResumen.artesanalJurel +
          fromResumen.artesanalMote +
          fromResumen.artesanalFA +
          fromResumen.artesanalSA
        : fromUploaded
        ? fromUploaded.summary.totalArtesanalMes
        : 0;

      return {
        mes: label,
        Industrial: Number(industrial.toFixed(1)),
        Artesanal: Number(artesanal.toFixed(1)),
      };
    });
  }, [allReports, activeReport, resumenAnual, selectedYear, showMultiYearChart, yearsPresent]);

  const destinationTotals = useMemo(() => {
    return descargasPam.reduce(
      (acc, d) => ({
        foodCorp: acc.foodCorp + d.foodCorp,
        islaQuihua: acc.islaQuihua + d.islaQuihua,
        landes: acc.landes + d.landes,
        congelado: acc.congelado + d.congelado,
      }),
      { foodCorp: 0, islaQuihua: 0, landes: 0, congelado: 0 }
    );
  }, [descargasPam]);

  // 3D Pie: Monthly Species Composition (ALIMAR corporate maritime palette)
  const monthlySpeciesSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Jurel Industrial',
        value: capturasMes.industrialJurel,
        topColor: '#38BDF8',
        sideColor: '#0284C7',
      },
      {
        label: 'Caballa Industrial',
        value: capturasMes.industrialCaballa,
        topColor: '#2DD4BF',
        sideColor: '#0D9488',
      },
      {
        label: 'Artesanal Jurel',
        value: capturasMes.artesanalJurel,
        topColor: '#818CF8',
        sideColor: '#4F46E5',
      },
      {
        label: 'Anchoa / S. Común',
        value: capturasMes.artesanalAnchoaSComun,
        topColor: '#FBBF24',
        sideColor: '#D97706',
      },
      {
        label: 'Jibia / Mote / Otros',
        value:
          capturasMes.industrialAsOtros +
          capturasMes.artesanalJibia +
          capturasMes.artesanalMote +
          capturasMes.artesanalFaunaAcompanante,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
    ];
  }, [capturasMes]);

  // 3D Pie: PAM Discharge Destinations (ALIMAR corporate maritime palette)
  const destinationPieSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Isla Quihua',
        value: destinationTotals.islaQuihua,
        topColor: '#38BDF8',
        sideColor: '#0284C7',
      },
      {
        label: 'Congelado',
        value: destinationTotals.congelado,
        topColor: '#2DD4BF',
        sideColor: '#0D9488',
      },
      {
        label: 'Food Corp',
        value: destinationTotals.foodCorp,
        topColor: '#FBBF24',
        sideColor: '#D97706',
      },
      {
        label: 'Landes',
        value: destinationTotals.landes,
        topColor: '#818CF8',
        sideColor: '#4F46E5',
      },
    ];
  }, [destinationTotals]);

  // 3D Bar: PAM Vessel Monthly Capture (with exact PAM colors)
  const pamMonthly3DBarItems: Bar3DItem[] = useMemo(() => {
    return pamFleet.map((v) => ({
      label: v.pam,
      subLabel: `${v.pam} · Mes: ${formatTon(v.jurelMensual + v.cabMensual + v.otrosMensual, 1)} t · Año: ${formatTon(v.totalAnual, 1)} t`,
      values: {
        mes: v.jurelMensual + v.cabMensual + v.otrosMensual,
      },
      customColors: {
        mes: getPamChartPalette(v.pam),
      },
    }));
  }, [pamFleet]);

  // Stacked Bar Chart: Daily Artisanal Landings by Port
  const artisanalDailyChartData = useMemo(() => {
    return artesanalesDiarios
      .filter((d) => d.total > 0 || d.lota > 0 || d.sVicente > 0 || d.ttp > 0 || d.jibia > 0)
      .map((d) => ({
        fecha: d.fecha,
        Lota: Number(d.lota.toFixed(1)),
        'S. Vicente': Number(d.sVicente.toFixed(1)),
        TTP: Number(d.ttp.toFixed(1)),
        Jibia: Number(d.jibia.toFixed(1)),
      }));
  }, [artesanalesDiarios]);

  return (
    <div className="space-y-4">
      {/* Minimalist Corporate INFODIA Sheet (includes Flota PAM & Coast QTH Map) */}
      <InfodiaCorporateSheet
        activeReport={activeReport}
        allReports={allReports}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onNavigateTab={onNavigateTab}
      />

      {/* Row 1: Compact 3D Pie Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <PieChart className="w-4 h-4 text-zinc-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Composición de Capturas del Mes
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Participación por especie y flota en el mes en curso
              </p>
            </div>
          </div>
          <PieChart3D
            slices={monthlySpeciesSlices}
            unit="ton"
            compact
            emptyText="Sin capturas mensuales registradas para graficar."
          />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2.5">
            <PieChart className="w-4 h-4 text-zinc-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Destino por Descarga PAM (Mes)
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Distribución entre Isla Quihua, Congelado, Food Corp y Landes
              </p>
            </div>
          </div>
          <PieChart3D
            slices={destinationPieSlices}
            unit="ton"
            compact
            emptyText="Sin descargas PAM registradas en el mes."
          />
        </div>
      </div>

      {/* Row 2: All 3 Bar Charts Grouped Together in One Compact Strip */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-0 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80 items-stretch">
          {/* Bar Chart 1: Captura Mensual por Nave PAM Propia (3 cols) */}
          <div className="lg:col-span-3 lg:pr-4 flex flex-col justify-between">
            <div className="flex items-center gap-2 mb-2">
              <BarChart3 className="w-4 h-4 text-zinc-300 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">
                  Captura Mensual PAM
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">
                  Por nave propia (t)
                </p>
              </div>
            </div>
            <BarChart3D
              items={pamMonthly3DBarItems}
              series={[
                {
                  key: 'mes',
                  label: 'Captura Mes',
                  frontColor: '#0EA5E9',
                  topColor: '#38BDF8',
                  sideColor: '#0369A1',
                },
              ]}
              unit="ton"
              height={165}
              showLegend={false}
              compact
            />
          </div>

          {/* Bar Chart 2: Desembarques Artesanales Diarios por Puerto (4 cols) */}
          <div className="lg:col-span-4 pt-4 lg:pt-0 lg:px-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <BarChart3 className="w-4 h-4 text-zinc-300 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-white truncate">
                    Desembarques Artesanales
                  </h2>
                  <p className="text-[11px] text-zinc-400 truncate">
                    Diario por puerto (Lota, S.Vic, TTP, Jibia)
                  </p>
                </div>
              </div>
              <span className="font-oswald text-xs text-zinc-200 whitespace-nowrap shrink-0">
                {formatTon(artesanalesTotales.mesTotal, 0)} t
              </span>
            </div>

            {artisanalDailyChartData.length === 0 ? (
              <div className="h-[168px] flex items-center justify-center rounded-lg bg-zinc-900/50 border border-zinc-800/80 text-xs text-zinc-400 text-center px-3">
                Sin desembarques artesanales con movimiento en este reporte.
              </div>
            ) : (
              <div
                className={`h-[168px] w-full mx-auto ${
                  artisanalDailyChartData.length <= 5 ? 'max-w-[300px]' : ''
                }`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={artisanalDailyChartData}
                    barCategoryGap="16%"
                    maxBarSize={18}
                    margin={{ top: 6, right: 6, left: -14, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                    <XAxis
                      dataKey="fecha"
                      tick={{ fontSize: 10, fill: '#A1A1AA' }}
                      axisLine={{ stroke: '#27272A' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#A1A1AA' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255, 255, 255, 0.06)' }}
                      formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                      contentStyle={{
                        backgroundColor: 'rgba(9, 9, 11, 0.94)',
                        borderColor: '#3F3F46',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#FFFFFF',
                      }}
                      labelStyle={{ color: '#FFFFFF', fontWeight: 600 }}
                      itemStyle={{ color: '#FFFFFF' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '10px', color: '#D4D4D8' }} />
                    <Bar dataKey="Lota" stackId="art" maxBarSize={18} fill="#0EA5E9" />
                    <Bar dataKey="S. Vicente" stackId="art" maxBarSize={18} fill="#14B8A6" />
                    <Bar dataKey="TTP" stackId="art" maxBarSize={18} fill="#F59E0B" />
                    <Bar dataKey="Jibia" stackId="art" maxBarSize={18} fill="#6366F1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Bar Chart 3: Evolución Mensual Industrial vs Artesanal (5 cols) */}
          <div className="lg:col-span-5 pt-4 lg:pt-0 lg:pl-4 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">
                  {showMultiYearChart
                    ? `Comparativa Mensual (${yearsPresent.join(' vs ')})`
                    : `Evolución Mensual Ind. vs Art. (${selectedYear === 'all' ? activeReport.year : selectedYear})`}
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">
                  {showMultiYearChart
                    ? 'Toneladas mensuales comparadas por temporada'
                    : 'Acumulado mensual industrial vs artesanal'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('archive')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Matriz
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>

            <div className="h-[168px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  barGap={2}
                  barCategoryGap="16%"
                  margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fontSize: 10, fill: '#A1A1AA' }}
                    axisLine={{ stroke: '#27272A' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#A1A1AA' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255, 255, 255, 0.06)' }}
                    formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                    contentStyle={{
                      backgroundColor: 'rgba(9, 9, 11, 0.94)',
                      borderColor: '#3F3F46',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#FFFFFF',
                    }}
                    labelStyle={{ color: '#FFFFFF', fontWeight: 600 }}
                    itemStyle={{ color: '#FFFFFF' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '10px', color: '#D4D4D8' }} />
                  {showMultiYearChart ? (
                    <>
                      <Bar
                        dataKey={`Año ${yearsPresent[0]}`}
                        barSize={8}
                        maxBarSize={10}
                        fill="#71717A"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey={`Año ${yearsPresent[yearsPresent.length - 1]}`}
                        barSize={8}
                        maxBarSize={10}
                        fill="#0EA5E9"
                        radius={[3, 3, 0, 0]}
                      />
                    </>
                  ) : (
                    <>
                      <Bar
                        dataKey="Industrial"
                        barSize={8}
                        maxBarSize={10}
                        fill="#0EA5E9"
                        radius={[3, 3, 0, 0]}
                      />
                      <Bar
                        dataKey="Artesanal"
                        barSize={8}
                        maxBarSize={10}
                        fill="#14B8A6"
                        radius={[3, 3, 0, 0]}
                      />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
