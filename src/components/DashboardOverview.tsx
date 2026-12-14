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
import { ArrowUpRight, Ship, Anchor, Factory, Snowflake } from 'lucide-react';
import {
  MONTH_SHORT_ES,
  type InfodiaReportDoc,
} from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from '../utils/formatters';
import { getPamBadgeClasses } from '../utils/pamColors';

interface DashboardOverviewProps {
  activeReport: InfodiaReportDoc;
  allReports: InfodiaReportDoc[];
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  onNavigateTab: (tab: 'overview' | 'annual' | 'archive' | 'fleet') => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  activeReport,
  allReports,
  selectedYear,
  selectedMonth,
  onNavigateTab,
}) => {
  const { summary, capturasAnuales, cuotas, pamFleet, descargasPam, resumenAnual } = activeReport;

  // Build 12-month chart data combining Resumen Anual from the active report and/or accumulated reports by year
  const chartData = useMemo(() => {
    const yearsPresent = Array.from(new Set(allReports.map((r) => r.year))).sort();
    const hasMultiYear = yearsPresent.length > 1;

    if (hasMultiYear && selectedYear === 'all') {
      // Compare latest report per month across years (e.g. 2025 vs 2026)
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

    // Single-year monthly breakdown (Industrial vs Artesanal)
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
        foodCorp: acc.foodCorp + d.foodCorp,
        islaQuihua: acc.islaQuihua + d.islaQuihua,
        landes: acc.landes + d.landes,
        congelado: acc.congelado + d.congelado,
        total: acc.total + d.capturaTon,
      }),
      { foodCorp: 0, islaQuihua: 0, landes: 0, congelado: 0, total: 0 }
    );
  }, [descargasPam]);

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
            Panel Operativo de Capturas y Cuotas {activeReport.year}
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

      {/* Bottom Split: Flota PAM Propia Summary + Destino Descargas */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E3A5F]">
            <div>
              <h2 className="text-base font-semibold text-white">
                Estado Flota PAM Propia ({pamFleet.length} naves)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Posición, condición operativa y captura acumulada por embarcación
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('fleet')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Detalle completo
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E3A5F] bg-[#112B4E] text-slate-300">
                  <th className="py-2.5 px-4 font-medium">PAM</th>
                  <th className="py-2.5 px-4 font-medium">Patrón / QTH</th>
                  <th className="py-2.5 px-4 font-medium">Condición</th>
                  <th className="py-2.5 px-4 font-medium text-right">Jurel Mes</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Anual</th>
                  <th className="py-2.5 px-4 font-medium text-right">Mareas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#183153]">
                {pamFleet.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-slate-400">
                      Sin registros de flota PAM en este reporte.
                    </td>
                  </tr>
                ) : (
                  pamFleet.map((v, idx) => (
                    <tr key={`${v.pam}_${idx}`} className="hover:bg-[#112B4E]/60">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[108px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(v.pam)}`}
                        >
                          {v.pam}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        <div>{v.patron || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {v.qth || 'Sin QTH'} {v.etd ? `· ${v.etd}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs">
                        {v.condicion || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-200">
                        {formatTon(v.jurelMensual)}
                      </td>
                      <td className="py-3 px-4 text-right font-oswald text-sm font-medium text-white">
                        {formatTon(v.totalAnual)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        {v.mareasAnuales}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Destino por descarga PAM */}
        <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6">
          <h2 className="text-base font-semibold text-white">
            Destino por Descarga PAM (Mes)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Distribución por planta receptora y proceso congelado
          </p>

          <div className="mt-5 space-y-3 text-xs">
            {[
              { label: 'Isla Quihua', value: destinationTotals.islaQuihua, color: 'bg-slate-200' },
              { label: 'Congelado', value: destinationTotals.congelado, color: 'bg-slate-400' },
              { label: 'Food Corp', value: destinationTotals.foodCorp, color: 'bg-slate-500' },
              { label: 'Landes', value: destinationTotals.landes, color: 'bg-slate-600' },
            ].map((dest) => {
              const pct =
                destinationTotals.total > 0 ? (dest.value / destinationTotals.total) * 100 : 0;
              return (
                <div key={dest.label}>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 font-medium">{dest.label}</span>
                    <span className="font-mono text-white">
                      {formatTon(dest.value)} t ({formatPct(pct, 0)})
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full bg-[#112B4E] rounded-full overflow-hidden">
                    <div
                      className={`h-full ${dest.color} rounded-full`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-4 border-t border-[#183153] space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-400">Total descargado mes</span>
              <span className="font-oswald text-base font-semibold text-white">
                {formatTon(destinationTotals.total)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
              </span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-400">Artesanal Año (Lota / S.Vic / TTP)</span>
              <span className="font-oswald text-sm font-medium text-slate-200">
                {formatInt(activeReport.artesanalesTotales.anoTotal)} <span className="text-xs font-sans font-normal text-slate-400">ton</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
