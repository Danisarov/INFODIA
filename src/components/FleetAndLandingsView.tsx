import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { InfodiaReportDoc } from '../types/infodia';
import { formatDateEs, formatTon } from '../utils/formatters';
import { getPamBadgeClasses } from '../utils/pamColors';

interface FleetAndLandingsViewProps {
  report: InfodiaReportDoc;
}

export const FleetAndLandingsView: React.FC<FleetAndLandingsViewProps> = ({ report }) => {
  const [companyFilter, setCompanyFilter] = useState<string>('TODAS');
  const [fleetSearch, setFleetSearch] = useState('');

  const companies = useMemo(() => {
    const set = new Set<string>();
    report.flotaTerceros.forEach((f) => {
      if (f.empresa) set.add(f.empresa);
    });
    return ['TODAS', ...Array.from(set).sort()];
  }, [report.flotaTerceros]);

  const filteredTerceros = useMemo(() => {
    const q = fleetSearch.trim().toLowerCase();
    return report.flotaTerceros.filter((f) => {
      const matchCompany = companyFilter === 'TODAS' || f.empresa === companyFilter;
      const matchQuery =
        !q ||
        f.barco.toLowerCase().includes(q) ||
        f.empresa.toLowerCase().includes(q) ||
        f.estadoPuerto.toLowerCase().includes(q) ||
        f.citOFecha.toLowerCase().includes(q);
      return matchCompany && matchQuery;
    });
  }, [report.flotaTerceros, companyFilter, fleetSearch]);

  const pamTotals = useMemo(() => {
    return report.pamFleet.reduce(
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
  }, [report.pamFleet]);

  const descargasTotals = useMemo(() => {
    return report.descargasPam.reduce(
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
  }, [report.descargasPam]);

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs text-slate-400">
          {report.companyName} · {formatDateEs(report.reportDate)}
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          Detalle Operativo: Flota PAM, Descargas y Flota Externa
        </h1>
      </div>

      {/* Flota PAM Propia */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800/80">
          <h2 className="text-base font-semibold text-white">
            Flota PAM Propia
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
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
            <tbody className="divide-y divide-zinc-800/80">
              {report.pamFleet.map((v, i) => (
                <tr key={`${v.pam}_${i}`} className="hover:bg-zinc-900/60">
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center justify-center min-w-[106px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(v.pam)}`}
                    >
                      {v.pam}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-zinc-300 whitespace-nowrap">{v.patron || '—'}</td>
                  <td className="py-2.5 px-3 font-mono text-zinc-400 whitespace-nowrap">{v.etd || '—'}</td>
                  <td className="py-2.5 px-3 font-mono text-zinc-400 whitespace-nowrap">{v.qth || '—'}</td>
                  <td className="py-2.5 px-3 text-zinc-300 min-w-[200px]">{v.condicion || '—'}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(v.jurelMensual)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{formatTon(v.cabMensual)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-white">{formatTon(v.jurelAnual)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{formatTon(v.caballaAnual)}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-white">{formatTon(v.totalAnual)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{v.mareasAnuales}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-zinc-800/80 bg-zinc-900/80 font-semibold text-white">
                <td colSpan={5} className="py-2.5 px-3">Total Flota PAM</td>
                <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.jurelMes)}</td>
                <td className="py-2.5 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabMes)}</td>
                <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.jurelAno)}</td>
                <td className="py-2.5 px-3 text-right font-oswald text-sm text-zinc-300">{formatTon(pamTotals.cabAno)}</td>
                <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(pamTotals.totalAno)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{pamTotals.mareas}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Destino por descarga PAM & Descarga Diaria Artesanal */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-800/80">
            <h2 className="text-base font-semibold text-white">
              Destino por Descarga PAM
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
                  <th className="py-2.5 px-3 font-medium">Barco</th>
                  <th className="py-2.5 px-3 font-medium">Fecha / Hora</th>
                  <th className="py-2.5 px-3 font-medium text-right">Anunc.</th>
                  <th className="py-2.5 px-3 font-medium text-right">Captura</th>
                  <th className="py-2.5 px-3 font-medium text-right">Isla Quihua</th>
                  <th className="py-2.5 px-3 font-medium text-right">Congelado</th>
                  <th className="py-2.5 px-3 font-medium text-right">Otros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {report.descargasPam.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 px-4 text-center text-zinc-400">
                      Sin descargas PAM registradas en el mes.
                    </td>
                  </tr>
                ) : (
                  report.descargasPam.map((d, i) => (
                    <tr key={`${d.barco}_${d.fecha}_${i}`} className="hover:bg-zinc-900/60">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-center min-w-[100px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(d.barco)}`}
                        >
                          {d.barco}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-zinc-400 whitespace-nowrap">
                        {d.fecha} {d.hora}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{d.anunciado}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-white">{formatTon(d.capturaTon)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{formatTon(d.islaQuihua)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-300">{formatTon(d.congelado)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-zinc-400">{formatTon(d.foodCorp + d.landes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {report.descargasPam.length > 0 && (
                <tfoot>
                  <tr className="border-t border-zinc-800/80 bg-zinc-900/80 font-semibold text-white">
                    <td colSpan={2} className="py-2.5 px-3">Total Descargas</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{descargasTotals.anunciado}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(descargasTotals.capturaTon)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(descargasTotals.islaQuihua)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(descargasTotals.congelado)}</td>
                    <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(descargasTotals.foodCorp + descargasTotals.landes)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Acumulado Mensual Artesanales */}
        <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-800/80 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">
              Descarga Diaria Artesanales
            </h2>
            <span className="font-oswald text-sm text-zinc-200">
              Mes: {formatTon(report.artesanalesTotales.mesTotal)} t · Año: {formatTon(report.artesanalesTotales.anoTotal)} t
            </span>
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-zinc-900/95 border-b border-zinc-800/80 text-zinc-300">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Fecha</th>
                  <th className="py-2.5 px-3 font-medium text-right">Lota</th>
                  <th className="py-2.5 px-3 font-medium text-right">S. Vicente</th>
                  <th className="py-2.5 px-3 font-medium text-right">TTP</th>
                  <th className="py-2.5 px-3 font-medium text-right">Jibia</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {report.artesanalesDiarios.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 px-4 text-center text-zinc-400">
                      Sin registros artesanales diarios en este archivo.
                    </td>
                  </tr>
                ) : (
                  report.artesanalesDiarios.map((a, idx) => (
                    <tr
                      key={`${a.fecha}_${idx}`}
                      className={a.total > 0 ? 'bg-zinc-800/45' : 'hover:bg-zinc-900/50'}
                    >
                      <td className="py-2 px-3 font-mono text-zinc-300">{a.fecha}</td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(a.lota)}</td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(a.sVicente)}</td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-200">{formatTon(a.ttp)}</td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-400">{formatTon(a.jibia)}</td>
                      <td className="py-2 px-3 text-right font-mono font-medium text-white">{formatTon(a.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-zinc-800/80 bg-zinc-900/80 font-semibold text-white">
                  <td className="py-2.5 px-3">Total Año</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(report.artesanalesTotales.anoLota)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(report.artesanalesTotales.anoSVicente)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(report.artesanalesTotales.anoTtp)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(report.artesanalesTotales.anoJibia)}</td>
                  <td className="py-2.5 px-3 text-right font-oswald text-sm">{formatTon(report.artesanalesTotales.anoTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Flota Terceros / Otras Pesqueras */}
      <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-zinc-800/80">
          <div>
            <h2 className="text-base font-semibold text-white">
              Situación Flota Terceros ({filteredTerceros.length} embarcaciones)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Monitoreo de puerto, descarga, dique y recaladas de flotas pesqueras
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-zinc-800 rounded-lg bg-zinc-900/80 text-zinc-100 focus:outline-none focus:border-zinc-500"
            >
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c === 'TODAS' ? 'Todas las empresas' : c}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                placeholder="Buscar barco o estado..."
                className="pl-8 pr-3 py-1.5 text-xs border border-zinc-800 rounded-lg bg-zinc-900/80 text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
                <th className="py-2.5 px-4 font-medium">Empresa</th>
                <th className="py-2.5 px-4 font-medium">Embarcación</th>
                <th className="py-2.5 px-4 font-medium">Estado / Puerto</th>
                <th className="py-2.5 px-4 font-medium">CIT / ETA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {filteredTerceros.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 px-4 text-center text-zinc-400">
                    Sin embarcaciones que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                filteredTerceros.map((f, idx) => (
                  <tr key={`${f.empresa}_${f.barco}_${idx}`} className="hover:bg-zinc-900/60">
                    <td className="py-2.5 px-4 font-medium text-zinc-300">{f.empresa}</td>
                    <td className="py-2.5 px-4 font-semibold text-white">{f.barco}</td>
                    <td className="py-2.5 px-4 font-mono text-zinc-300">{f.estadoPuerto || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-zinc-400">{f.citOFecha || '—'}</td>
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
