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
  onNavigateTab: (tab: 'infodia' | 'annual' | 'archive') => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  activeReport,
  allReports,
  selectedYear,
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
    <div className="space-y-6">
      {/* Minimalist Corporate INFODIA Sheet (includes Flota PAM & Coast QTH Map) */}
      <InfodiaCorporateSheet
        activeReport={activeReport}
        allReports={allReports}
        onNavigateTab={onNavigateTab}
      />

      {/* Additional Charts Row 1: 3D Species Mix + 3D Discharge Destination */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Composición de Capturas del Mes
              </h2>
              <p className="text-xs text-zinc-400">
                Participación porcentual por especie y flota en el mes en curso
              </p>
            </div>
          </div>
          <PieChart3D
            slices={monthlySpeciesSlices}
            unit="ton"
            emptyText="Sin capturas mensuales registradas para graficar."
          />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Destino por Descarga PAM (Mes)
              </h2>
              <p className="text-xs text-zinc-400">
                Distribución porcentual entre Isla Quihua, Congelado, Food Corp y Landes
              </p>
            </div>
          </div>
          <PieChart3D
            slices={destinationPieSlices}
            unit="ton"
            emptyText="Sin descargas PAM registradas en el mes."
          />
        </div>
      </div>

      {/* Additional Charts Row 2: 3D Bar PAM Monthly + Artisanal Daily Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-zinc-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Captura Mensual por Nave PAM Propia
              </h2>
              <p className="text-xs text-zinc-400">
                Toneladas del mes por embarcación con sus colores identificatorios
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
            height={215}
            showLegend={false}
          />
        </div>

        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-zinc-300" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Desembarques Artesanales Diarios por Puerto
                </h2>
                <p className="text-xs text-zinc-400">
                  Detalle diario del mes entre Lota, San Vicente, TTP y Jibia
                </p>
              </div>
            </div>
            <span className="font-oswald text-sm text-zinc-200 shrink-0">
              Mes: {formatTon(artesanalesTotales.mesTotal, 0)} t
            </span>
          </div>

          {artisanalDailyChartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-lg bg-zinc-900/65 border border-zinc-800/80 text-xs text-zinc-400">
              Sin desembarques artesanales diarios con movimiento en este reporte.
            </div>
          ) : (
            <div className="h-52 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={artisanalDailyChartData}
                  maxBarSize={22}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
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
                    formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                    contentStyle={{
                      backgroundColor: 'rgba(9, 9, 11, 0.94)',
                      borderColor: '#3F3F46',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#FFFFFF',
                    }}
                    labelStyle={{ color: '#E4E4E7', fontWeight: 600 }}
                    itemStyle={{ color: '#F8FAFC' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#D4D4D8' }} />
                  <Bar dataKey="Lota" stackId="art" maxBarSize={22} fill="#0EA5E9" />
                  <Bar dataKey="S. Vicente" stackId="art" maxBarSize={22} fill="#14B8A6" />
                  <Bar dataKey="TTP" stackId="art" maxBarSize={22} fill="#F59E0B" />
                  <Bar dataKey="Jibia" stackId="art" maxBarSize={22} fill="#6366F1" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Monthly Evolution or Multi-Year Comparison Chart */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-white">
              {showMultiYearChart
                ? `Comparativa Mensual Acumulada (${yearsPresent.join(' vs ')})`
                : `Evolución Mensual Industrial vs Artesanal (${selectedYear === 'all' ? activeReport.year : selectedYear})`}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {showMultiYearChart
                ? 'Toneladas mensuales comparadas entre temporadas publicadas'
                : 'Toneladas mensuales extraídas del resumen anual y reportes diarios acumulados'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('archive')}
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
          >
            Ver matriz histórica
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="h-52 sm:h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              barGap={3}
              barCategoryGap="30%"
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
              <XAxis
                dataKey="mes"
                tick={{ fontSize: 11, fill: '#A1A1AA' }}
                axisLine={{ stroke: '#27272A' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#A1A1AA' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${Math.round(v / 1000)}k`}
              />
              <Tooltip
                formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                contentStyle={{
                  backgroundColor: 'rgba(9, 9, 11, 0.94)',
                  borderColor: '#3F3F46',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#FFFFFF',
                }}
                labelStyle={{ color: '#E4E4E7', fontWeight: 600 }}
                itemStyle={{ color: '#F8FAFC' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', color: '#D4D4D8' }} />
              {showMultiYearChart ? (
                <>
                  <Bar
                    dataKey={`Año ${yearsPresent[0]}`}
                    barSize={10}
                    maxBarSize={12}
                    fill="#71717A"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey={`Año ${yearsPresent[yearsPresent.length - 1]}`}
                    barSize={10}
                    maxBarSize={12}
                    fill="#0EA5E9"
                    radius={[3, 3, 0, 0]}
                  />
                </>
              ) : (
                <>
                  <Bar
                    dataKey="Industrial"
                    barSize={10}
                    maxBarSize={12}
                    fill="#0EA5E9"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="Artesanal"
                    barSize={10}
                    maxBarSize={12}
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
  );
};
