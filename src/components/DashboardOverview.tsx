import React, { useMemo, useState } from 'react';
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
import {
  ArrowUpRight,
  Ship,
  Anchor,
  Factory,
  Snowflake,
  BarChart3,
  PieChart,
  Search,
} from 'lucide-react';
import {
  MONTH_SHORT_ES,
  type InfodiaReportDoc,
} from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from '../utils/formatters';
import { analyzePamQth } from '../utils/chileCoastQth';
import { getPamBadgeClasses, getPamChartPalette } from '../utils/pamColors';
import { BarChart3D, PieChart3D, type Bar3DItem, type Pie3DSlice } from './Charts3D';
import { FleetCoastMapPanel } from './FleetCoastMapPanel';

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
  selectedMonth,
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

  const [companyFilter, setCompanyFilter] = useState<string>('TODAS');
  const [fleetSearch, setFleetSearch] = useState('');

  // Build 12-month chart data combining Resumen Anual from the active report and/or accumulated reports by year
  const chartData = useMemo(() => {
    const yearsPresent = Array.from(new Set(allReports.map((r) => r.year))).sort();
    const hasMultiYear = yearsPresent.length > 1;

    if (hasMultiYear && selectedYear === 'all') {
      const y1 = yearsPresent[0];
      const y2 = yearsPresent[yearsPresent.length - 1];
      return MONTH_SHORT_ES.map((label, idx) => {
        const mNum = idx + 1;
        const r1 = allReports.find((r) => r.year === y1 && r.month === mNum);
        const r2 = allReports.find((r) => r.year === y2 && r.month === mNum);
        const row1 = activeReport.year === y1 ? resumenAnual.find((m) => m.mesNumero === mNum) : undefined;
        const row2 = activeReport.year === y2 ? resumenAnual.find((m) => m.mesNumero === mNum) : undefined;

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
  }, [allReports, activeReport, resumenAnual, selectedYear]);

  const yearsPresent = useMemo(
    () => Array.from(new Set(allReports.map((r) => r.year))).sort(),
    [allReports]
  );
  const showMultiYearChart = yearsPresent.length > 1 && selectedYear === 'all';

  const jurelProgress =
    cuotas.totalJurelCuota > 0
      ? Math.min(100, (capturasAnuales.jurel / cuotas.totalJurelCuota) * 100)
      : summary.avanceCuotaIndustrialPct;

  const asTotalCuota = cuotas.cuotaAsVX + cuotas.cuotaAIIIIV;
  const asCaptured = Math.max(0, asTotalCuota - cuotas.porPescarAs);
  const asProgress = asTotalCuota > 0 ? Math.min(100, (asCaptured / asTotalCuota) * 100) : 0;

  const artProgress =
    cuotas.totalArtesanalSA > 0
      ? Math.min(100, (capturasAnuales.artesanalAS / cuotas.totalArtesanalSA) * 100)
      : 0;

  const destinationTotals = useMemo(() => {
    return descargasPam.reduce(
      (acc, d) => ({
        anunciado: acc.anunciado + d.anunciado,
        foodCorp: acc.foodCorp + d.foodCorp,
        islaQuihua: acc.islaQuihua + d.islaQuihua,
        landes: acc.landes + d.landes,
        congelado: acc.congelado + d.congelado,
        total: acc.total + d.capturaTon,
      }),
      { anunciado: 0, foodCorp: 0, islaQuihua: 0, landes: 0, congelado: 0, total: 0 }
    );
  }, [descargasPam]);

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

  // Additional Chart 1: 3D Pie - Monthly Species Composition
  const monthlySpeciesSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Jurel Industrial',
        value: capturasMes.industrialJurel,
        topColor: '#F1F5F9',
        sideColor: '#94A3B8',
      },
      {
        label: 'Caballa Industrial',
        value: capturasMes.industrialCaballa,
        topColor: '#CBD5E1',
        sideColor: '#64748B',
      },
      {
        label: 'Artesanal Jurel',
        value: capturasMes.artesanalJurel,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
      {
        label: 'Anchoa / S. Común',
        value: capturasMes.artesanalAnchoaSComun,
        topColor: '#64748B',
        sideColor: '#334155',
      },
      {
        label: 'Jibia / Mote / Otros',
        value:
          capturasMes.industrialAsOtros +
          capturasMes.artesanalJibia +
          capturasMes.artesanalMote +
          capturasMes.artesanalFaunaAcompanante,
        topColor: '#475569',
        sideColor: '#1E293B',
      },
    ];
  }, [capturasMes]);

  // Additional Chart 2: 3D Pie - PAM Discharge Destinations
  const destinationPieSlices: Pie3DSlice[] = useMemo(() => {
    return [
      {
        label: 'Isla Quihua',
        value: destinationTotals.islaQuihua,
        topColor: '#F1F5F9',
        sideColor: '#94A3B8',
      },
      {
        label: 'Congelado',
        value: destinationTotals.congelado,
        topColor: '#CBD5E1',
        sideColor: '#64748B',
      },
      {
        label: 'Food Corp',
        value: destinationTotals.foodCorp,
        topColor: '#94A3B8',
        sideColor: '#475569',
      },
      {
        label: 'Landes',
        value: destinationTotals.landes,
        topColor: '#64748B',
        sideColor: '#334155',
      },
    ];
  }, [destinationTotals]);

  // Additional Chart 3: 3D Bar - PAM Vessel Monthly Capture (with exact PAM colors)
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

  // Additional Chart 4: Stacked Bar Chart - Daily Artisanal Landings by Port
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

  // Third-party fleet filters
  const companies = useMemo(() => {
    const set = new Set<string>();
    flotaTerceros.forEach((f) => {
      if (f.empresa) set.add(f.empresa);
    });
    return ['TODAS', ...Array.from(set).sort()];
  }, [flotaTerceros]);

  const filteredTerceros = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    return flotaTerceros.filter((f) => {
      const matchCompany = companyFilter === 'TODAS' || f.empresa === companyFilter;
      const matchQuery =
        !q ||
        f.barco.toLowerCase().includes(q) ||
        f.empresa.toLowerCase().includes(q) ||
        f.estadoPuerto.toLowerCase().includes(q) ||
        f.citOFecha.toLowerCase().includes(q);
      return matchCompany && matchQuery;
    });
  }, [flotaTerceros, companyFilter, fleetSearch]);

  return (
    <div className="space-y-6">
      {/* Context strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-slate-200">{activeReport.companyName}</span>
            <span aria-hidden="true">·</span>
            <span>INFODIA {formatDateEs(activeReport.reportDate)}</span>
            <span aria-hidden="true">·</span>
            <span>Origen {activeReport.sourceFormat.toUpperCase()} ({activeReport.sourceFileName})</span>
            {selectedMonth !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Filtro mes {MONTH_SHORT_ES[selectedMonth - 1]}</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
            Resumen Operativo, Flota y Descargas {activeReport.year}
          </h1>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>
            Avance Cuota Industrial:{' '}
            <strong className="font-mono text-white">
              {formatPct(summary.avanceCuotaIndustrialPct, 0)}
            </strong>
          </span>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Captura Industrial (Mes)</span>
            <Ship className="w-4 h-4 text-slate-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(summary.totalIndustrialMes)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-[#183153] flex items-center justify-between text-xs">
            <span className="text-slate-400">Acumulado año</span>
            <span className="font-oswald text-sm font-medium text-slate-200">
              {formatTon(summary.totalIndustrialAnual)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
            </span>
          </div>
        </div>

        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Captura Artesanal (Mes)</span>
            <Anchor className="w-4 h-4 text-slate-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(summary.totalArtesanalMes)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
          </p>
          <div className="mt-3 pt-3 border-t border-[#183153] flex items-center justify-between text-xs">
            <span className="text-slate-400">Acumulado año</span>
            <span className="font-oswald text-sm font-medium text-slate-200">
              {formatTon(summary.totalArtesanalAnual)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
            </span>
          </div>
        </div>

        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Producción Harina y Aceite (Mes)</span>
            <Factory className="w-4 h-4 text-slate-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(summary.harinaTonMes, 2)} <span className="text-xs font-sans font-normal text-slate-400">ton harina</span>
          </p>
          <div className="mt-3 pt-3 border-t border-[#183153] flex items-center justify-between text-xs">
            <span className="text-slate-400">
              Rend. {formatPct(summary.harinaPctMes)} · Aceite {formatTon(summary.aceiteTonMes, 2)} t
            </span>
            <span className="font-mono font-medium text-slate-200">
              {formatPct(summary.aceitePctMes)}
            </span>
          </div>
        </div>

        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Congelado y Saldo Jurel</span>
            <Snowflake className="w-4 h-4 text-slate-300" />
          </div>
          <p className="mt-2 text-3xl font-semibold font-oswald text-white">
            {formatTon(summary.congeladoMes, 2)} <span className="text-xs font-sans font-normal text-slate-400">ton mes</span>
          </p>
          <div className="mt-3 pt-3 border-t border-[#183153] flex items-center justify-between text-xs">
            <span className="text-slate-400">Por pescar Jurel</span>
            <span className="font-oswald text-sm font-medium text-slate-200">
              {formatTon(cuotas.porPescarJurel)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Analytics Split: Monthly Chart + Quotas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-white">
                {showMultiYearChart
                  ? `Comparativa Mensual Acumulada (${yearsPresent.join(' vs ')})`
                  : `Evolución Mensual Industrial vs Artesanal (${selectedYear === 'all' ? activeReport.year : selectedYear})`}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Toneladas mensuales extraídas del resumen anual y reportes diarios acumulados
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('archive')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Ver matriz histórica
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-52 sm:h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E3A5F" vertical={false} />
                <XAxis
                  dataKey="mes"
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={{ stroke: '#1E3A5F' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                  contentStyle={{
                    backgroundColor: '#071426',
                    borderColor: '#1E3A5F',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#FFFFFF',
                  }}
                  labelStyle={{ color: '#CBD5E1', fontWeight: 600 }}
                  itemStyle={{ color: '#F8FAFC' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#CBD5E1' }} />
                {showMultiYearChart ? (
                  <>
                    <Bar
                      dataKey={`Año ${yearsPresent[0]}`}
                      fill="#64748B"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey={`Año ${yearsPresent[yearsPresent.length - 1]}`}
                      fill="#CBD5E1"
                      radius={[4, 4, 0, 0]}
                    />
                  </>
                ) : (
                  <>
                    <Bar dataKey="Industrial" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Artesanal" fill="#64748B" radius={[4, 4, 0, 0]} />
                  </>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Quotas & Remaining */}
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Cuotas Asignadas y Saldo {activeReport.year}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Estado de cumplimiento respecto al total autorizado
            </p>

            <div className="mt-5 space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Jurel Industrial (LTP + OROP-PS)</span>
                  <span className="font-mono font-semibold text-white">
                    {formatPct(jurelProgress, 1)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-[#112B4E] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-200 rounded-full"
                    style={{ width: `${Math.min(100, jurelProgress)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-xs text-slate-400 font-mono">
                  <span>Capturado: {formatTon(capturasAnuales.jurel, 1)} t</span>
                  <span>Saldo: {formatTon(cuotas.porPescarJurel, 1)} t</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Artesanal S/A (RAE + Cesión + Compra)</span>
                  <span className="font-mono font-semibold text-white">
                    {formatPct(artProgress, 1)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-[#112B4E] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-400 rounded-full"
                    style={{ width: `${Math.min(100, artProgress)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-xs text-slate-400 font-mono">
                  <span>Capturado: {formatTon(capturasAnuales.artesanalAS, 1)} t</span>
                  <span>Saldo: {formatTon(cuotas.porPescarArtesanal, 1)} t</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Cuota A/S V-X y III-IV LTP</span>
                  <span className="font-mono font-semibold text-white">
                    {formatPct(asProgress, 1)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-[#112B4E] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-500 rounded-full"
                    style={{ width: `${Math.min(100, asProgress)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-xs text-slate-400 font-mono">
                  <span>Total cuota: {formatTon(asTotalCuota, 1)} t</span>
                  <span>Por pescar: {formatTon(cuotas.porPescarAs, 1)} t</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#183153] grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block">Total Anual General</span>
              <span className="font-oswald font-semibold text-white text-lg">
                {formatTon(summary.totalGeneralAnual, 1)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Harina / Aceite Año</span>
              <span className="font-oswald font-semibold text-white text-lg">
                {formatInt(summary.harinaTonAno)} / {formatInt(summary.aceiteTonAno)} <span className="text-xs font-sans font-normal text-slate-400">t</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Additional Charts Row 1: 3D Species Mix + 3D Discharge Destination */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-slate-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Composición de Capturas del Mes
              </h2>
              <p className="text-xs text-slate-400">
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

        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <PieChart className="w-4 h-4 text-slate-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Destino por Descarga PAM (Mes)
              </h2>
              <p className="text-xs text-slate-400">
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
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-slate-300" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Captura Mensual por Nave PAM Propia
              </h2>
              <p className="text-xs text-slate-400">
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
                frontColor: '#94A3B8',
                topColor: '#CBD5E1',
                sideColor: '#475569',
              },
            ]}
            unit="ton"
            height={215}
            showLegend={false}
          />
        </div>

        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-slate-300" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Desembarques Artesanales Diarios por Puerto
                </h2>
                <p className="text-xs text-slate-400">
                  Detalle diario del mes entre Lota, San Vicente, TTP y Jibia
                </p>
              </div>
            </div>
            <span className="font-oswald text-sm text-slate-200 shrink-0">
              Mes: {formatTon(artesanalesTotales.mesTotal, 0)} t
            </span>
          </div>

          {artisanalDailyChartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-lg bg-[#091A31] border border-[#1E3A5F] text-xs text-slate-400">
              Sin desembarques artesanales diarios con movimiento en este reporte.
            </div>
          ) : (
            <div className="h-52 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={artisanalDailyChartData}
                  maxBarSize={36}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E3A5F" vertical={false} />
                  <XAxis
                    dataKey="fecha"
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={{ stroke: '#1E3A5F' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [`${formatTon(Number(value), 1)} ton`, '']}
                    contentStyle={{
                      backgroundColor: '#071426',
                      borderColor: '#1E3A5F',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#FFFFFF',
                    }}
                    labelStyle={{ color: '#CBD5E1', fontWeight: 600 }}
                    itemStyle={{ color: '#F8FAFC' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#CBD5E1' }} />
                  <Bar dataKey="Lota" stackId="art" maxBarSize={36} fill="#E2E8F0" />
                  <Bar dataKey="S. Vicente" stackId="art" maxBarSize={36} fill="#94A3B8" />
                  <Bar dataKey="TTP" stackId="art" maxBarSize={36} fill="#64748B" />
                  <Bar dataKey="Jibia" stackId="art" maxBarSize={36} fill="#475569" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Daily Chilean Coast QTH Map & Geo Breakdown */}
      <FleetCoastMapPanel report={activeReport} />

      {/* Integrated Fleet & Landings: Flota PAM Propia Full Table */}
      <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E3A5F] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Flota PAM Propia ({pamFleet.length} naves)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Detalle operativo completo: posición, condición, capturas mensuales, anuales y mareas
            </p>
          </div>
          <span className="font-oswald text-sm text-slate-200">
            Total Anual PAM: {formatTon(pamTotals.totalAno)} ton
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E3A5F] bg-[#112B4E] text-slate-300">
                <th className="py-2.5 px-3 font-medium">PAM</th>
                <th className="py-2.5 px-3 font-medium">Patrón</th>
                <th className="py-2.5 px-3 font-medium">ETD</th>
                <th className="py-2.5 px-3 font-medium">QTH</th>
                <th className="py-2.5 px-3 font-medium">Condición</th>
                <th className="py-2.5 px-3 font-medium text-right">Jurel Mes</th>
                <th className="py-2.5 px-3 font-medium text-right">Cab. Mes</th>
                <th className="py-2.5 px-3 font-medium text-right">Jurel Año</th>
                <th className="py-2.5 px-3 font-medium text-right">Caballa Año</th>
                <th className="py-2.5 px-3 font-medium text-right">Total Anual</th>
                <th className="py-2.5 px-3 font-medium text-right">Mareas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#183153]">
              {pamFleet.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 px-4 text-center text-slate-400">
                    Sin registros de flota PAM en este reporte.
                  </td>
                </tr>
              ) : (
                pamFleet.map((v, i) => {
                  const geo = analyzePamQth(v.pam, v.qth, v.condicion);
                  return (
                    <tr key={`${v.pam}_${i}`} className="hover:bg-[#112B4E]/60">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[106px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(v.pam)}`}
                        >
                          {v.pam}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{v.patron || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">{v.etd || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-200 whitespace-nowrap">
                        <span>{v.qth || '—'}</span>
                        {geo.status === 'coords' && geo.distanceNm !== null ? (
                          <span className="block font-sans text-[10px] text-slate-400">
                            {geo.distanceNm.toFixed(1)} mn · {geo.comuna}
                          </span>
                        ) : geo.status === 'port' ? (
                          <span className="block font-sans text-[10px] text-slate-400">
                            Puerto · {geo.comuna}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 min-w-[200px]">{v.condicion || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(v.jurelMensual)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">{formatTon(v.cabMensual)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(v.jurelAnual)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">{formatTon(v.caballaAnual)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-white">{formatTon(v.totalAnual)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300">{v.mareasAnuales}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {pamFleet.length > 0 && (
              <tfoot>
                <tr className="border-t border-[#1E3A5F] bg-[#112B4E] font-semibold text-white">
                  <td colSpan={5} className="py-2.5 px-3">Total Flota PAM</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.jurelMes)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm text-slate-300">{formatTon(pamTotals.cabMes)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.jurelAno)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm text-slate-300">{formatTon(pamTotals.cabAno)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.totalAno)}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{pamTotals.mareas}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Integrated Destino por Descarga PAM & Descarga Diaria Artesanales */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E3A5F]">
            <h2 className="text-base font-semibold text-white">
              Destino por Descarga PAM
            </h2>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#112B4E] border-b border-[#1E3A5F] text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Barco</th>
                  <th className="py-2.5 px-3 font-medium">Fecha / Hora</th>
                  <th className="py-2.5 px-3 font-medium text-right">Anunc.</th>
                  <th className="py-2.5 px-3 font-medium text-right">Captura</th>
                  <th className="py-2.5 px-3 font-medium text-right">Isla Quihua</th>
                  <th className="py-2.5 px-3 font-medium text-right">Congelado</th>
                  <th className="py-2.5 px-3 font-medium text-right">Otros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#183153]">
                {descargasPam.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 px-4 text-center text-slate-400">
                      Sin descargas PAM registradas en el mes.
                    </td>
                  </tr>
                ) : (
                  descargasPam.map((d, i) => (
                    <tr key={`${d.barco}_${d.fecha}_${i}`} className="hover:bg-[#112B4E]/60">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[100px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(d.barco)}`}
                        >
                          {d.barco}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                        {d.fecha} {d.hora}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">{d.anunciado}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-white">{formatTon(d.capturaTon)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300">{formatTon(d.islaQuihua)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300">{formatTon(d.congelado)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">{formatTon(d.foodCorp + d.landes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {descargasPam.length > 0 && (
                <tfoot>
                  <tr className="border-t border-[#1E3A5F] bg-[#112B4E] font-semibold text-white">
                    <td colSpan={2} className="py-2.5 px-3">Total Descargas</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{destinationTotals.anunciado}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(destinationTotals.total)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(destinationTotals.islaQuihua)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(destinationTotals.congelado)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(destinationTotals.foodCorp + destinationTotals.landes)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Acumulado Mensual Artesanales */}
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E3A5F] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">
              Descarga Diaria Artesanales
            </h2>
            <span className="font-oswald text-sm text-slate-200">
              Mes: {formatTon(artesanalesTotales.mesTotal)} t · Año: {formatTon(artesanalesTotales.anoTotal)} t
            </span>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#112B4E] border-b border-[#1E3A5F] text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Fecha</th>
                  <th className="py-2.5 px-3 font-medium text-right">Lota</th>
                  <th className="py-2.5 px-3 font-medium text-right">S. Vicente</th>
                  <th className="py-2.5 px-3 font-medium text-right">TTP</th>
                  <th className="py-2.5 px-3 font-medium text-right">Jibia</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#183153]">
                {artesanalesDiarios.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-slate-400">
                      Sin registros artesanales diarios en este archivo.
                    </td>
                  </tr>
                ) : (
                  artesanalesDiarios.map((a, idx) => (
                    <tr
                      key={`${a.fecha}_${idx}`}
                      className={a.total > 0 ? 'bg-slate-600/35' : 'hover:bg-[#112B4E]/50'}
                    >
                      <td className="py-2 px-3 font-mono text-slate-300">{a.fecha}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-400">{formatTon(a.lota)}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-400">{formatTon(a.sVicente)}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-200">{formatTon(a.ttp)}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-400">{formatTon(a.jibia)}</td>
                      <td className="py-2 px-3 text-right font-mono font-medium text-white">{formatTon(a.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-[#1E3A5F] bg-[#112B4E] font-semibold text-white">
                  <td className="py-2.5 px-3">Total Año</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(artesanalesTotales.anoLota)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(artesanalesTotales.anoSVicente)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(artesanalesTotales.anoTtp)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(artesanalesTotales.anoJibia)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(artesanalesTotales.anoTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Integrated Flota Terceros / Otras Pesqueras */}
      <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#1E3A5F]">
          <div>
            <h2 className="text-base font-semibold text-white">
              Situación Flota Terceros ({filteredTerceros.length} embarcaciones)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Monitoreo de puerto, descarga, dique y recaladas de flotas pesqueras
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filtrar empresa flota terceros"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-100 focus:outline-none focus:border-slate-400"
            >
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c === 'TODAS' ? 'Todas las empresas' : c}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                placeholder="Buscar barco o estado..."
                className="pl-8 pr-3 py-1.5 text-xs border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-white placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#112B4E] border-b border-[#1E3A5F] text-slate-300">
              <tr>
                <th className="py-2.5 px-4 font-medium">Empresa</th>
                <th className="py-2.5 px-4 font-medium">Embarcación</th>
                <th className="py-2.5 px-4 font-medium">Estado / Puerto</th>
                <th className="py-2.5 px-4 font-medium">CIT / ETA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#183153]">
              {filteredTerceros.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 px-4 text-center text-slate-400">
                    Sin embarcaciones que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                filteredTerceros.map((f, idx) => (
                  <tr key={`${f.empresa}_${f.barco}_${idx}`} className="hover:bg-[#112B4E]/60">
                    <td className="py-2.5 px-4 font-medium text-slate-300">{f.empresa}</td>
                    <td className="py-2.5 px-4 font-semibold text-white">{f.barco}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-300">{f.estadoPuerto || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400">{f.citOFecha || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
