import React, { useMemo, useState } from 'react';
import { Anchor, Compass, MapPin, Navigation, RotateCcw, Ship, ZoomIn, ZoomOut } from 'lucide-react';
import type { InfodiaReportDoc } from '../types/infodia';
import {
  CHILE_COASTAL_LANDMARKS,
  CHILE_COASTLINE_POINTS,
  CHILE_ISLAND_POLYGONS,
  analyzePamQth,
  formatDms,
  haversineNm,
  type LatLon,
} from '../utils/chileCoastQth';
import { formatDateEs } from '../utils/formatters';
import { getPamBadgeClasses, getPamChartPalette } from '../utils/pamColors';

interface FleetCoastMapPanelProps {
  report: InfodiaReportDoc;
}

type MapPreset = 'auto' | 'biobio' | 'centrosur' | 'chile';

interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

const MAP_W = 860;
const MAP_H = 540;

function padBoundsToAspect(bounds: GeoBounds, width: number, height: number): GeoBounds {
  const meanLat = (bounds.minLat + bounds.maxLat) / 2;
  const cosLat = Math.max(0.4, Math.cos((meanLat * Math.PI) / 180));

  const latSpan = Math.max(0.28, bounds.maxLat - bounds.minLat);
  const lonSpanEff = Math.max(0.28 * cosLat, (bounds.maxLon - bounds.minLon) * cosLat);
  const targetRatio = width / height;
  const currentRatio = lonSpanEff / latSpan;

  let finalLatSpan = latSpan;
  let finalLonSpan = lonSpanEff / cosLat;

  if (currentRatio < targetRatio) {
    finalLonSpan = (latSpan * targetRatio) / cosLat;
  } else {
    finalLatSpan = lonSpanEff / targetRatio;
  }

  const centerLat = (bounds.minLat + bounds.maxLat) / 2;
  const centerLon = (bounds.minLon + bounds.maxLon) / 2;

  return {
    minLat: centerLat - finalLatSpan / 2,
    maxLat: centerLat + finalLatSpan / 2,
    minLon: centerLon - finalLonSpan / 2,
    maxLon: centerLon + finalLonSpan / 2,
  };
}

function projectPoint(pt: LatLon, b: GeoBounds, width = MAP_W, height = MAP_H): { x: number; y: number } {
  const x = ((pt.lon - b.minLon) / (b.maxLon - b.minLon)) * width;
  const y = ((b.maxLat - pt.lat) / (b.maxLat - b.minLat)) * height;
  return { x, y };
}

function gridStepForSpan(spanDeg: number): number {
  if (spanDeg <= 1.2) return 0.25;
  if (spanDeg <= 2.8) return 0.5;
  if (spanDeg <= 6.5) return 1;
  if (spanDeg <= 14) return 2;
  return 5;
}

export const FleetCoastMapPanel: React.FC<FleetCoastMapPanelProps> = ({ report }) => {
  const [preset, setPreset] = useState<MapPreset>('auto');
  const [zoomFactor, setZoomFactor] = useState<number>(1);
  const [selectedPam, setSelectedPam] = useState<string>('');

  const fleetGeo = useMemo(() => {
    return report.pamFleet.map((v) => ({
      vessel: v,
      geo: analyzePamQth(v.pam, v.qth, v.condicion),
    }));
  }, [report.pamFleet]);

  const activeSelection = useMemo(() => {
    if (fleetGeo.length === 0) return null;
    return fleetGeo.find((item) => item.vessel.pam === selectedPam) || fleetGeo[0];
  }, [fleetGeo, selectedPam]);

  const baseBounds = useMemo<GeoBounds>(() => {
    if (preset === 'chile') {
      return padBoundsToAspect(
        { minLat: -55.2, maxLat: -18.0, minLon: -77.5, maxLon: -67.0 },
        MAP_W,
        MAP_H
      );
    }
    if (preset === 'centrosur') {
      return padBoundsToAspect(
        { minLat: -42.6, maxLat: -32.8, minLon: -76.5, maxLon: -70.8 },
        MAP_W,
        MAP_H
      );
    }
    if (preset === 'biobio') {
      return padBoundsToAspect(
        { minLat: -37.85, maxLat: -35.95, minLon: -74.35, maxLon: -72.45 },
        MAP_W,
        MAP_H
      );
    }

    // Auto preset: enclose all plotted vessels + nearest coast points + nearby ports
    const pts: LatLon[] = [];
    fleetGeo.forEach(({ geo }) => {
      if (geo.lat !== null && geo.lon !== null) {
        pts.push({ lat: geo.lat, lon: geo.lon });
      }
      if (geo.nearestCoastPoint) {
        pts.push(geo.nearestCoastPoint);
      }
      if (geo.nearestLandmark) {
        pts.push({ lat: geo.nearestLandmark.lat, lon: geo.nearestLandmark.lon });
      }
    });

    if (pts.length === 0) {
      return padBoundsToAspect(
        { minLat: -37.7, maxLat: -36.1, minLon: -74.2, maxLon: -72.6 },
        MAP_W,
        MAP_H
      );
    }

    let minLat = Math.min(...pts.map((p) => p.lat));
    let maxLat = Math.max(...pts.map((p) => p.lat));
    let minLon = Math.min(...pts.map((p) => p.lon));
    let maxLon = Math.max(...pts.map((p) => p.lon));

    // Ensure enough coastal context around the fleet
    const latPad = Math.max(0.32, (maxLat - minLat) * 0.35);
    const lonPad = Math.max(0.38, (maxLon - minLon) * 0.35);
    minLat -= latPad;
    maxLat += latPad;
    minLon -= lonPad;
    maxLon += lonPad + 0.15;

    return padBoundsToAspect({ minLat, maxLat, minLon, maxLon }, MAP_W, MAP_H);
  }, [preset, fleetGeo]);

  const viewBounds = useMemo<GeoBounds>(() => {
    if (zoomFactor === 1) return baseBounds;
    const cLat = (baseBounds.minLat + baseBounds.maxLat) / 2;
    const cLon = (baseBounds.minLon + baseBounds.maxLon) / 2;
    const halfLat = (baseBounds.maxLat - baseBounds.minLat) / (2 * zoomFactor);
    const halfLon = (baseBounds.maxLon - baseBounds.minLon) / (2 * zoomFactor);
    return {
      minLat: cLat - halfLat,
      maxLat: cLat + halfLat,
      minLon: cLon - halfLon,
      maxLon: cLon + halfLon,
    };
  }, [baseBounds, zoomFactor]);

  // Build filled mainland Chile polygon (extends east to -62° so land sits cleanly on the right)
  const mainlandPolygonPath = useMemo(() => {
    const eastEdgeLon = -62.0;
    const pts = [
      { lat: -17.5, lon: eastEdgeLon },
      ...CHILE_COASTLINE_POINTS,
      { lat: -55.8, lon: eastEdgeLon },
    ];
    return (
      pts
        .map((p, idx) => {
          const { x, y } = projectPoint(p, viewBounds);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  }, [viewBounds]);

  const coastlineStrokePath = useMemo(() => {
    return CHILE_COASTLINE_POINTS.map((p, idx) => {
      const { x, y } = projectPoint(p, viewBounds);
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }, [viewBounds]);

  const islandPaths = useMemo(() => {
    return CHILE_ISLAND_POLYGONS.map((isl) => {
      const d =
        isl.points
          .map((p, idx) => {
            const { x, y } = projectPoint(p, viewBounds);
            return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ') + ' Z';
      return { name: isl.name, d };
    });
  }, [viewBounds]);

  const graticule = useMemo(() => {
    const latSpan = viewBounds.maxLat - viewBounds.minLat;
    const step = gridStepForSpan(latSpan);
    const lats: number[] = [];
    const lons: number[] = [];

    const startLat = Math.ceil(viewBounds.minLat / step) * step;
    for (let lat = startLat; lat <= viewBounds.maxLat; lat += step) {
      lats.push(Number(lat.toFixed(4)));
    }
    const startLon = Math.ceil(viewBounds.minLon / step) * step;
    for (let lon = startLon; lon <= viewBounds.maxLon; lon += step) {
      lons.push(Number(lon.toFixed(4)));
    }
    return { lats, lons };
  }, [viewBounds]);

  // Visible coastal landmarks (avoid overcrowding when zoomed out)
  const visibleLandmarks = useMemo(() => {
    const latSpan = viewBounds.maxLat - viewBounds.minLat;
    return CHILE_COASTAL_LANDMARKS.filter((lm) => {
      const inside =
        lm.lat >= viewBounds.minLat &&
        lm.lat <= viewBounds.maxLat &&
        lm.lon >= viewBounds.minLon &&
        lm.lon <= viewBounds.maxLon;
      if (!inside) return false;
      if (latSpan > 12) return Boolean(lm.isPort && ['Arica', 'Iquique', 'Antofagasta', 'Coquimbo', 'Valparaíso', 'Talcahuano', 'Puerto Montt', 'Punta Arenas'].includes(lm.name));
      if (latSpan > 4.5) return Boolean(lm.isPort);
      return true;
    });
  }, [viewBounds]);

  // Nautical scale bar calculation
  const scaleBar = useMemo(() => {
    const midLat = (viewBounds.minLat + viewBounds.maxLat) / 2;
    const totalWidthNm = haversineNm(
      { lat: midLat, lon: viewBounds.minLon },
      { lat: midLat, lon: viewBounds.maxLon }
    );
    const targetNm =
      totalWidthNm > 300 ? 100 : totalWidthNm > 120 ? 30 : totalWidthNm > 50 ? 15 : totalWidthNm > 20 ? 5 : 2;
    const pxWidth = Math.max(36, Math.min(160, (targetNm / Math.max(1, totalWidthNm)) * MAP_W));
    return { targetNm, pxWidth };
  }, [viewBounds]);

  // Mini Chile inset projection (18°S to 55.5°S, 76°W to 66°W)
  const insetBox = useMemo(() => {
    const insetW = 72;
    const insetH = 158;
    const fullBounds: GeoBounds = { minLat: -55.5, maxLat: -18.0, minLon: -77.0, maxLon: -66.0 };

    const eastEdge = -66.2;
    const coastPts = [
      { lat: -18.0, lon: eastEdge },
      ...CHILE_COASTLINE_POINTS,
      { lat: -55.2, lon: eastEdge },
    ];
    const coastPath =
      coastPts
        .map((p, idx) => {
          const { x, y } = projectPoint(p, fullBounds, insetW, insetH);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const tl = projectPoint({ lat: viewBounds.maxLat, lon: viewBounds.minLon }, fullBounds, insetW, insetH);
    const br = projectPoint({ lat: viewBounds.minLat, lon: viewBounds.maxLon }, fullBounds, insetW, insetH);

    const rx = Math.max(2, Math.min(insetW - 8, tl.x));
    const ry = Math.max(2, Math.min(insetH - 8, tl.y));
    const rw = Math.max(8, Math.min(insetW - rx - 2, br.x - tl.x));
    const rh = Math.max(8, Math.min(insetH - ry - 2, br.y - tl.y));

    return { insetW, insetH, coastPath, rx, ry, rw, rh };
  }, [viewBounds]);

  // Offset overlapping vessel labels cleanly
  const plottedVessels = useMemo(() => {
    const items = fleetGeo
      .filter((item) => item.geo.lat !== null && item.geo.lon !== null)
      .map((item) => {
        const pt = projectPoint(
          { lat: item.geo.lat as number, lon: item.geo.lon as number },
          viewBounds
        );
        const coastPt = item.geo.nearestCoastPoint
          ? projectPoint(item.geo.nearestCoastPoint, viewBounds)
          : null;
        return {
          ...item,
          px: pt.x,
          py: pt.y,
          coastPx: coastPt?.x ?? null,
          coastPy: coastPt?.y ?? null,
          palette: getPamChartPalette(item.vessel.pam),
        };
      });

    // Simple vertical de-confliction for vessels very close together (e.g. 3651-7333 & 3652-7334)
    return items.map((item, idx) => {
      let labelDy = -14;
      let markerOffsetX = 0;
      let markerOffsetY = 0;
      for (let j = 0; j < idx; j++) {
        const prev = items[j];
        const dist = Math.hypot(item.px - prev.px, item.py - prev.py);
        if (dist < 14) {
          markerOffsetX = (idx % 2 === 0 ? 1 : -1) * 7;
          markerOffsetY = 7;
          labelDy = 20;
        } else if (dist < 38) {
          labelDy = 18;
        }
      }
      return { ...item, labelDy, markerOffsetX, markerOffsetY };
    });
  }, [fleetGeo, viewBounds]);

  return (
    <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#1E3A5F] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-slate-300" />
            <h2 className="text-base font-semibold text-white">
              Mapa Diario de Ubicación Flota PAM — Borde Costero Chile ({formatDateEs(report.reportDate)})
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Conversión automática de QTH a Latitud/Longitud, millas náuticas (mn) de la costa, sector, comuna y región
          </p>
        </div>

        {/* Map View Controls */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['auto', 'Zona Flota'],
              ['biobio', 'Biobío / Arauco'],
              ['centrosur', 'Centro-Sur'],
              ['chile', 'Todo Chile'],
            ] as Array<[MapPreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setPreset(key);
                setZoomFactor(1);
              }}
              className={`px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                preset === key
                  ? 'bg-slate-600 border-slate-400 text-white font-medium'
                  : 'bg-[#112B4E] border-[#1E3A5F] text-slate-300 hover:bg-[#173866]'
              }`}
            >
              {label}
            </button>
          ))}

          <div className="flex items-center gap-1 pl-1">
            <button
              type="button"
              onClick={() => setZoomFactor((z) => Math.min(4, Number((z + 0.4).toFixed(1))))}
              title="Acercar mapa"
              className="p-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomFactor((z) => Math.max(0.6, Number((z - 0.4).toFixed(1))))}
              title="Alejar mapa"
              className="p-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPreset('auto');
                setZoomFactor(1);
              }}
              title="Restablecer vista"
              className="p-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Map Canvas + Active Vessel Detail Card */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-0 border-b border-[#1E3A5F]">
        <div className="xl:col-span-2 relative bg-[#071426] p-3 sm:p-4">
          <div className="relative rounded-lg overflow-hidden border border-[#1E3A5F] bg-[#061222]">
            <svg
              viewBox={`0 0 ${MAP_W} ${MAP_H}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Mapa de ubicación de flota PAM en el borde costero de Chile para ${report.reportDate}`}
            >
              {/* Ocean background */}
              <rect x={0} y={0} width={MAP_W} height={MAP_H} fill="#061426" />

              {/* Graticule grid */}
              {graticule.lats.map((lat) => {
                const { y } = projectPoint({ lat, lon: viewBounds.minLon }, viewBounds);
                return (
                  <g key={`lat_${lat}`}>
                    <line
                      x1={0}
                      y1={y}
                      x2={MAP_W}
                      y2={y}
                      stroke="#132D4F"
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                    <text x={8} y={y - 4} fill="#64748B" fontSize={10} fontFamily="monospace">
                      {formatDms(lat, 'N', 'S')}
                    </text>
                  </g>
                );
              })}

              {graticule.lons.map((lon) => {
                const { x } = projectPoint({ lat: viewBounds.minLat, lon }, viewBounds);
                return (
                  <g key={`lon_${lon}`}>
                    <line
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={MAP_H}
                      stroke="#132D4F"
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                    <text x={x + 4} y={MAP_H - 8} fill="#64748B" fontSize={10} fontFamily="monospace">
                      {formatDms(lon, 'E', 'W')}
                    </text>
                  </g>
                );
              })}

              {/* Ocean label */}
              <text
                x={36}
                y={42}
                fill="#1E3A5F"
                fontSize={16}
                fontWeight="700"
                letterSpacing="3"
              >
                OCÉANO PACÍFICO SUR
              </text>

              {/* Continental Chile Landmass */}
              <path
                d={mainlandPolygonPath}
                fill="#132B47"
                stroke="#64748B"
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
              <path
                d={coastlineStrokePath}
                fill="none"
                stroke="#94A3B8"
                strokeWidth={1.8}
                strokeLinejoin="round"
              />

              {/* Chilean Islands */}
              {islandPaths.map((isl) => (
                <path
                  key={isl.name}
                  d={isl.d}
                  fill="#183659"
                  stroke="#94A3B8"
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
              ))}

              {/* Coastal Cities & Ports */}
              {visibleLandmarks.map((lm) => {
                const { x, y } = projectPoint({ lat: lm.lat, lon: lm.lon }, viewBounds);
                return (
                  <g key={lm.name}>
                    <circle
                      cx={x}
                      cy={y}
                      r={lm.isPort ? 3.5 : 2.5}
                      fill={lm.isPort ? '#E2E8F0' : '#94A3B8'}
                      stroke="#071426"
                      strokeWidth={1}
                    />
                    <text
                      x={x + 7}
                      y={y + 3}
                      fill={lm.isPort ? '#E2E8F0' : '#94A3B8'}
                      fontSize={lm.isPort ? 10.5 : 9.5}
                      fontWeight={lm.isPort ? '600' : '400'}
                    >
                      {lm.shortName}
                    </text>
                  </g>
                );
              })}

              {/* Offshore Distance Lines to Nearest Coast */}
              {plottedVessels.map((v) => {
                if (
                  v.coastPx === null ||
                  v.coastPy === null ||
                  v.geo.status !== 'coords' ||
                  !v.geo.distanceNm
                ) {
                  return null;
                }
                const vx = v.px + v.markerOffsetX;
                const vy = v.py + v.markerOffsetY;
                const mx = (vx + v.coastPx) / 2;
                const my = (vy + v.coastPy) / 2;
                const isSelected = activeSelection?.vessel.pam === v.vessel.pam;

                return (
                  <g key={`dist_${v.vessel.pam}`}>
                    <line
                      x1={vx}
                      y1={vy}
                      x2={v.coastPx}
                      y2={v.coastPy}
                      stroke={v.palette.topColor}
                      strokeWidth={isSelected ? 1.8 : 1.1}
                      strokeDasharray="4 3"
                      opacity={isSelected ? 0.95 : 0.6}
                    />
                    <circle cx={v.coastPx} cy={v.coastPy} r={2.5} fill={v.palette.topColor} />
                    {isSelected && (
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect
                          x={-24}
                          y={-9}
                          width={48}
                          height={16}
                          rx={4}
                          fill="#071426"
                          stroke={v.palette.topColor}
                          strokeWidth={1}
                        />
                        <text
                          x={0}
                          y={2.5}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={9.5}
                          fontFamily="monospace"
                          fontWeight="600"
                        >
                          {v.geo.distanceNm.toFixed(1)} mn
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* PAM Vessel Markers */}
              {plottedVessels.map((v) => {
                const vx = v.px + v.markerOffsetX;
                const vy = v.py + v.markerOffsetY;
                const isSelected = activeSelection?.vessel.pam === v.vessel.pam;
                const distLabel =
                  v.geo.status === 'port'
                    ? 'Puerto'
                    : v.geo.distanceNm !== null
                    ? `${v.geo.distanceNm.toFixed(1)} mn`
                    : '';

                return (
                  <g
                    key={v.vessel.pam}
                    transform={`translate(${vx}, ${vy})`}
                    onClick={() => setSelectedPam(v.vessel.pam)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        cx={0}
                        cy={0}
                        r={15}
                        fill="none"
                        stroke={v.palette.topColor}
                        strokeWidth={1.6}
                        opacity={0.75}
                      />
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={isSelected ? 8 : 6.5}
                      fill={v.palette.topColor}
                      stroke="#071426"
                      strokeWidth={2}
                    />
                    <g transform={`translate(0, ${v.labelDy})`}>
                      <rect
                        x={-58}
                        y={-10}
                        width={116}
                        height={18}
                        rx={4}
                        fill={isSelected ? '#0C213D' : '#071426'}
                        stroke={v.palette.topColor}
                        strokeWidth={isSelected ? 1.5 : 1}
                        opacity={0.94}
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={9.5}
                        fontWeight="700"
                      >
                        {v.vessel.pam} {distLabel ? `· ${distLabel}` : ''}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Scale Bar */}
              <g transform="translate(18, 492)">
                <rect x={-6} y={-14} width={scaleBar.pxWidth + 14} height={28} rx={4} fill="#071426" opacity={0.85} />
                <line x1={0} y1={4} x2={scaleBar.pxWidth} y2={4} stroke="#E2E8F0" strokeWidth={2} />
                <line x1={0} y1={0} x2={0} y2={8} stroke="#E2E8F0" strokeWidth={2} />
                <line x1={scaleBar.pxWidth} y1={0} x2={scaleBar.pxWidth} y2={8} stroke="#E2E8F0" strokeWidth={2} />
                <text x={scaleBar.pxWidth / 2} y={-2} textAnchor="middle" fill="#E2E8F0" fontSize={10} fontFamily="monospace">
                  {scaleBar.targetNm} mn ({Math.round(scaleBar.targetNm * 1.852)} km)
                </text>
              </g>

              {/* Mini-Mapa Inset of Chile */}
              <g transform={`translate(${MAP_W - insetBox.insetW - 14}, 14)`}>
                <rect
                  x={0}
                  y={0}
                  width={insetBox.insetW}
                  height={insetBox.insetH}
                  rx={6}
                  fill="#071426"
                  stroke="#1E3A5F"
                  strokeWidth={1.2}
                  opacity={0.92}
                />
                <text x={insetBox.insetW / 2} y={12} textAnchor="middle" fill="#94A3B8" fontSize={8.5} fontWeight="600">
                  CHILE
                </text>
                <path d={insetBox.coastPath} fill="#183659" stroke="#64748B" strokeWidth={0.9} />
                <rect
                  x={insetBox.rx}
                  y={insetBox.ry}
                  width={insetBox.rw}
                  height={insetBox.rh}
                  fill="#E2E8F0"
                  fillOpacity={0.2}
                  stroke="#F8FAFC"
                  strokeWidth={1.2}
                />
              </g>
            </svg>
          </div>
        </div>

        {/* Selected Vessel Detail Panel */}
        <div className="bg-[#0A1B33] p-5 flex flex-col justify-between gap-4">
          {activeSelection ? (
            <div className="space-y-4">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                  Detalle de Posición QTH
                </span>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wide ${getPamBadgeClasses(activeSelection.vessel.pam)}`}
                  >
                    {activeSelection.vessel.pam}
                  </span>
                  <span className="font-mono text-xs text-slate-300">
                    QTH: {activeSelection.geo.rawQth}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-lg p-3">
                  <span className="text-slate-400 block">Latitud</span>
                  <span className="font-mono font-semibold text-white mt-0.5 block">
                    {activeSelection.geo.latDms}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {activeSelection.geo.latDecimalText}°
                  </span>
                </div>
                <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-lg p-3">
                  <span className="text-slate-400 block">Longitud</span>
                  <span className="font-mono font-semibold text-white mt-0.5 block">
                    {activeSelection.geo.lonDms}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {activeSelection.geo.lonDecimalText}°
                  </span>
                </div>
              </div>

              <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-lg p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-slate-300" />
                    Distancia a la costa
                  </span>
                  <span className="font-oswald text-base font-semibold text-white">
                    {activeSelection.geo.status === 'port'
                      ? 'En puerto (0 mn)'
                      : activeSelection.geo.distanceNm !== null
                      ? `${activeSelection.geo.distanceNm.toFixed(1)} mn (${(activeSelection.geo.distanceNm * 1.852).toFixed(1)} km)`
                      : '—'}
                  </span>
                </div>

                {activeSelection.geo.islandReference && (
                  <div className="text-[11px] text-slate-300 bg-[#112B4E] rounded px-2.5 py-1.5">
                    Referencia insular: <strong className="text-white">{activeSelection.geo.islandReference}</strong>
                  </div>
                )}

                <div className="pt-2 border-t border-[#183153] space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Sector:</span>
                    <span className="text-white font-medium text-right">{activeSelection.geo.sector}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Comuna:</span>
                    <span className="text-slate-200 text-right">{activeSelection.geo.comuna}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Región:</span>
                    <span className="text-slate-200 text-right">{activeSelection.geo.region}</span>
                  </div>
                </div>
              </div>

              <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-lg p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Patrón:</span>
                  <span className="text-slate-200 font-medium">{activeSelection.vessel.patron || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">ETD / Zarpe:</span>
                  <span className="font-mono text-slate-300">{activeSelection.vessel.etd || '—'}</span>
                </div>
                <div className="pt-1 border-t border-[#183153]">
                  <span className="text-slate-400 block">Condición INFODIA:</span>
                  <span className="text-slate-200 mt-0.5 block leading-relaxed">
                    {activeSelection.vessel.condicion || '—'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-slate-400 py-8">
              <Ship className="w-6 h-6 mb-2 text-slate-400" />
              Sin naves PAM registradas en este reporte.
            </div>
          )}

          {/* Quick Vessel Selector Pills */}
          {fleetGeo.length > 0 && (
            <div className="pt-3 border-t border-[#183153]">
              <span className="text-[11px] text-slate-400 block mb-2">
                Haz clic en una nave o en el mapa para inspeccionar:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {fleetGeo.map(({ vessel }) => {
                  const active = activeSelection?.vessel.pam === vessel.pam;
                  return (
                    <button
                      key={vessel.pam}
                      type="button"
                      onClick={() => setSelectedPam(vessel.pam)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${getPamBadgeClasses(vessel.pam)} ${
                        active ? 'ring-2 ring-white' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      {vessel.pam}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Full Geo Coordinates & Coastal Sector Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E3A5F] bg-[#112B4E] text-slate-300">
              <th className="py-2.5 px-4 font-medium">PAM</th>
              <th className="py-2.5 px-4 font-medium">QTH</th>
              <th className="py-2.5 px-4 font-medium">Latitud</th>
              <th className="py-2.5 px-4 font-medium">Longitud</th>
              <th className="py-2.5 px-4 font-medium text-right">Millas de la Costa</th>
              <th className="py-2.5 px-4 font-medium">Sector</th>
              <th className="py-2.5 px-4 font-medium">Comuna</th>
              <th className="py-2.5 px-4 font-medium">Región</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#183153]">
            {fleetGeo.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 px-4 text-center text-slate-400">
                  Sin coordenadas QTH registradas para esta fecha.
                </td>
              </tr>
            ) : (
              fleetGeo.map(({ vessel, geo }, idx) => {
                const isSelected = activeSelection?.vessel.pam === vessel.pam;
                return (
                  <tr
                    key={`${vessel.pam}_${idx}`}
                    onClick={() => setSelectedPam(vessel.pam)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#173866]/70' : 'hover:bg-[#112B4E]/60'
                    }`}
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center min-w-[106px] px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(vessel.pam)}`}
                      >
                        {vessel.pam}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-white whitespace-nowrap">{geo.rawQth}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-200 whitespace-nowrap">
                      {geo.latDms}
                      {geo.lat !== null && (
                        <span className="block text-[10px] text-slate-400">{geo.latDecimalText}°</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-200 whitespace-nowrap">
                      {geo.lonDms}
                      {geo.lon !== null && (
                        <span className="block text-[10px] text-slate-400">{geo.lonDecimalText}°</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {geo.status === 'port' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                          <Anchor className="w-3 h-3" />
                          En puerto
                        </span>
                      ) : geo.distanceNm !== null ? (
                        <div>
                          <span className="font-oswald text-sm font-semibold text-white">
                            {geo.distanceNm.toFixed(1)} mn
                          </span>
                          <span className="block text-[10px] text-slate-400">
                            {(geo.distanceNm * 1.852).toFixed(1)} km costa
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200 min-w-[180px]">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <div>
                          <span>{geo.sector}</span>
                          {geo.islandReference && (
                            <span className="block text-[10px] text-slate-400">
                              {geo.islandReference}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">{geo.comuna}</td>
                    <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">{geo.region}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
