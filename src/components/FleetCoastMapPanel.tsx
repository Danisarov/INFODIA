import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Compass,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Move,
  Navigation,
  RotateCcw,
  Ship,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CHILE_REGIONS_GEO, type ChileRegionGeo } from '../data/chileRegionsGeo';
import type { InfodiaReportDoc } from '../types/infodia';
import {
  CHILE_COASTAL_LANDMARKS,
  CHILE_ISLAND_POLYGONS,
  analyzePamQth,
  formatDms,
  haversineNm,
  type LatLon,
} from '../utils/chileCoastQth';
import { formatDateEs } from '../utils/formatters';
import { getPamBadgeClasses, getPamChartPalette, normalizePamCanonicalName } from '../utils/pamColors';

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

interface PanOffset {
  dLat: number;
  dLon: number;
}

const DEFAULT_MAP_W = 640;
const DEFAULT_MAP_H = 360;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 12;

/**
 * Distinct natural cartographic tones per Chilean region (desert north -> fertile valleys -> southern forests -> austral fjords)
 */
const REGION_CARTOGRAPHY_PALETTE: Record<number, { fill: string; label: string }> = {
  15: { fill: '#8C6C4E', label: 'Arica y Parinacota' },
  1: { fill: '#9A7854', label: 'Tarapacá' },
  2: { fill: '#826146', label: 'Antofagasta' },
  3: { fill: '#9F8059', label: 'Atacama' },
  4: { fill: '#798153', label: 'Coquimbo' },
  5: { fill: '#5B8058', label: 'Valparaíso' },
  13: { fill: '#7B7653', label: 'Metropolitana' },
  6: { fill: '#63885E', label: "O'Higgins" },
  7: { fill: '#4C7859', label: 'Maule' },
  16: { fill: '#738A53', label: 'Ñuble' },
  8: { fill: '#3B7261', label: 'Biobío' },
  9: { fill: '#5E7F51', label: 'La Araucanía' },
  14: { fill: '#456D66', label: 'Los Ríos' },
  10: { fill: '#3C6554', label: 'Los Lagos' },
  11: { fill: '#4D6B72', label: 'Aysén' },
  12: { fill: '#5B7280', label: 'Magallanes' },
};

// Eastern neighboring continent backdrop (Argentina / Bolivia / Peru) staying strictly east of Chile's coastline
const NEIGHBOR_BACKDROP_POLYGONS: LatLon[][] = [
  [
    { lat: -17.4, lon: -69.5 },
    { lat: -18.5, lon: -69.2 },
    { lat: -20.5, lon: -68.9 },
    { lat: -23.0, lon: -68.3 },
    { lat: -26.0, lon: -68.9 },
    { lat: -29.0, lon: -70.1 },
    { lat: -31.5, lon: -70.6 },
    { lat: -33.5, lon: -70.2 },
    { lat: -35.5, lon: -70.6 },
    { lat: -37.5, lon: -71.4 },
    { lat: -39.5, lon: -71.7 },
    { lat: -41.5, lon: -72.0 },
    { lat: -43.5, lon: -72.0 },
    { lat: -45.5, lon: -71.9 },
    { lat: -48.5, lon: -72.4 },
    { lat: -50.5, lon: -72.4 },
    { lat: -52.2, lon: -70.8 },
    { lat: -52.4, lon: -68.4 },
    { lat: -52.4, lon: -55.0 },
    { lat: -17.4, lon: -55.0 },
  ],
  [
    { lat: -52.65, lon: -68.6 },
    { lat: -54.88, lon: -68.6 },
    { lat: -54.9, lon: -65.1 },
    { lat: -53.8, lon: -67.5 },
  ],
];

// Precompute bounding boxes for fast culling of off-screen regions
const REGION_BBOXES = CHILE_REGIONS_GEO.map((region) => {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const ring of region.rings) {
    for (const [lat, lon] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
  }
  return { region, minLat, maxLat, minLon, maxLon };
});

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function boundsIntersect(a: GeoBounds, b: GeoBounds): boolean {
  return !(a.maxLat < b.minLat || a.minLat > b.maxLat || a.maxLon < b.minLon || a.minLon > b.maxLon);
}

function padBoundsToAspect(bounds: GeoBounds, width: number, height: number): GeoBounds {
  const meanLat = (bounds.minLat + bounds.maxLat) / 2;
  const cosLat = Math.max(0.4, Math.cos((meanLat * Math.PI) / 180));

  const latSpan = Math.max(0.24, bounds.maxLat - bounds.minLat);
  const lonSpanEff = Math.max(0.24 * cosLat, (bounds.maxLon - bounds.minLon) * cosLat);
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

function projectPoint(
  pt: LatLon,
  b: GeoBounds,
  width = DEFAULT_MAP_W,
  height = DEFAULT_MAP_H
): { x: number; y: number } {
  const x = ((pt.lon - b.minLon) / (b.maxLon - b.minLon)) * width;
  const y = ((b.maxLat - pt.lat) / (b.maxLat - b.minLat)) * height;
  return { x, y };
}

function ringToSvgPath(
  ring: Array<[number, number]>,
  b: GeoBounds,
  width = DEFAULT_MAP_W,
  height = DEFAULT_MAP_H
): string {
  return (
    ring
      .map(([lat, lon], idx) => {
        const { x, y } = projectPoint({ lat, lon }, b, width, height);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') + ' Z'
  );
}

function gridStepForSpan(spanDeg: number): number {
  if (spanDeg <= 0.45) return 0.1;
  if (spanDeg <= 1.2) return 0.25;
  if (spanDeg <= 2.8) return 0.5;
  if (spanDeg <= 6.5) return 1;
  if (spanDeg <= 14) return 2;
  return 5;
}

function computeVisibleRegionLabelPos(
  region: ChileRegionGeo,
  viewBounds: GeoBounds,
  canvasW: number,
  canvasH: number
): { x: number; y: number } | null {
  const latSpan = viewBounds.maxLat - viewBounds.minLat;
  if (latSpan > 18 && [15, 1, 5, 13, 6, 16, 14].includes(region.codregion)) {
    return null;
  }

  let sumLat = 0;
  let sumLon = 0;
  let count = 0;
  for (const ring of region.rings) {
    for (const [lat, lon] of ring) {
      if (
        lat >= viewBounds.minLat + 0.03 &&
        lat <= viewBounds.maxLat - 0.03 &&
        lon >= viewBounds.minLon + 0.03 &&
        lon <= viewBounds.maxLon - 0.03
      ) {
        sumLat += lat;
        sumLon += lon;
        count++;
      }
    }
  }

  let targetLat = region.labelLatLon[0];
  let targetLon = region.labelLatLon[1];

  if (count >= 6) {
    const avgLat = sumLat / count;
    const avgLon = sumLon / count;
    targetLat = avgLat * 0.72 + region.labelLatLon[0] * 0.28;
    targetLon = Math.max(avgLon, (avgLon + region.labelLatLon[1]) / 2);
  }

  const pt = projectPoint({ lat: targetLat, lon: targetLon }, viewBounds, canvasW, canvasH);
  if (pt.x < 24 || pt.x > canvasW - 64 || pt.y < 16 || pt.y > canvasH - 16) {
    return null;
  }
  return pt;
}

export const FleetCoastMapPanel: React.FC<FleetCoastMapPanelProps> = ({ report }) => {
  const [preset, setPreset] = useState<MapPreset>('auto');
  const [zoomFactor, setZoomFactor] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<PanOffset>({ dLat: 0, dLon: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [selectedPam, setSelectedPam] = useState<string>('');
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: DEFAULT_MAP_W,
    height: DEFAULT_MAP_H,
  });

  const canvasW = canvasSize.width;
  const canvasH = canvasSize.height;

  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPan: PanOffset;
    latPerPx: number;
    lonPerPx: number;
    didDrag: boolean;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);

  // Observe map viewport container so SVG dimensions & geographic aspect adapt seamlessly to any screen size
  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el) return;

    const updateSize = (w: number, h: number) => {
      const nextW = Math.round(w);
      const nextH = Math.round(h);
      if (nextW < 120 || nextH < 120) return;
      setCanvasSize((prev) =>
        Math.abs(prev.width - nextW) >= 2 || Math.abs(prev.height - nextH) >= 2
          ? { width: nextW, height: nextH }
          : prev
      );
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateSize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fleetGeo = useMemo(() => {
    return report.pamFleet.map((v) => {
      const canonicalPam = normalizePamCanonicalName(v.pam);
      const geo = analyzePamQth(canonicalPam, v.qth, v.condicion);
      return {
        vessel: { ...v, pam: canonicalPam, qth: geo.rawQth },
        geo,
      };
    });
  }, [report.pamFleet]);

  // Unique signature of the published INFODIA report + vessel QTH coordinates
  const reportGeoSignature = useMemo(() => {
    const qthSig = report.pamFleet.map((v) => `${v.pam}:${v.qth}:${v.condicion}`).join('|');
    return `${report.reportId || ''}__${report.reportDate}__${qthSig}`;
  }, [report.reportId, report.reportDate, report.pamFleet]);

  // Automatically re-frame and adjust zoom/center whenever the published INFODIA changes
  useEffect(() => {
    setPreset('auto');
    setZoomFactor(1);
    setPanOffset({ dLat: 0, dLon: 0 });
    setSelectedPam('');
  }, [reportGeoSignature]);

  const activeSelection = useMemo(() => {
    if (fleetGeo.length === 0) return null;
    return fleetGeo.find((item) => item.vessel.pam === selectedPam) || fleetGeo[0];
  }, [fleetGeo, selectedPam]);

  const baseBounds = useMemo<GeoBounds>(() => {
    if (preset === 'chile') {
      return padBoundsToAspect(
        { minLat: -55.4, maxLat: -17.8, minLon: -77.5, maxLon: -66.5 },
        canvasW,
        canvasH
      );
    }
    if (preset === 'centrosur') {
      return padBoundsToAspect(
        { minLat: -42.6, maxLat: -32.8, minLon: -76.5, maxLon: -70.6 },
        canvasW,
        canvasH
      );
    }
    if (preset === 'biobio') {
      return padBoundsToAspect(
        { minLat: -37.9, maxLat: -35.95, minLon: -74.35, maxLon: -72.2 },
        canvasW,
        canvasH
      );
    }

    // Auto preset: dynamically compute bounds from this published INFODIA's QTH positions
    const vesselPts: LatLon[] = [];
    const contextPts: LatLon[] = [];

    fleetGeo.forEach(({ geo }) => {
      if (geo.lat !== null && geo.lon !== null) {
        vesselPts.push({ lat: geo.lat, lon: geo.lon });
        contextPts.push({ lat: geo.lat, lon: geo.lon });
      }
      if (geo.nearestCoastPoint) {
        contextPts.push(geo.nearestCoastPoint);
      }
      if (geo.nearestLandmark) {
        contextPts.push({ lat: geo.nearestLandmark.lat, lon: geo.nearestLandmark.lon });
      }
    });

    if (contextPts.length === 0) {
      return padBoundsToAspect(
        { minLat: -37.75, maxLat: -36.05, minLon: -74.2, maxLon: -72.3 },
        canvasW,
        canvasH
      );
    }

    const vMinLat = Math.min(...vesselPts.map((p) => p.lat));
    const vMaxLat = Math.max(...vesselPts.map((p) => p.lat));
    const vSpreadLat = Math.max(0, vMaxLat - vMinLat);

    let minLat = Math.min(...contextPts.map((p) => p.lat));
    let maxLat = Math.max(...contextPts.map((p) => p.lat));
    let minLon = Math.min(...contextPts.map((p) => p.lon));
    let maxLon = Math.max(...contextPts.map((p) => p.lon));

    // Vary framing tightly when fleet is clustered in one bay, or widen cleanly across regions
    const latPad = vSpreadLat < 0.18 ? Math.max(0.18, (maxLat - minLat) * 0.25) : Math.max(0.28, (maxLat - minLat) * 0.28);
    const lonPad = vSpreadLat < 0.18 ? Math.max(0.22, (maxLon - minLon) * 0.25) : Math.max(0.32, (maxLon - minLon) * 0.28);

    minLat -= latPad;
    maxLat += latPad;
    minLon -= lonPad;
    maxLon += lonPad + (vSpreadLat < 0.25 ? 0.14 : 0.22);

    return padBoundsToAspect({ minLat, maxLat, minLon, maxLon }, canvasW, canvasH);
  }, [preset, fleetGeo, canvasW, canvasH]);

  const viewBounds = useMemo<GeoBounds>(() => {
    const baseCenterLat = (baseBounds.minLat + baseBounds.maxLat) / 2;
    const baseCenterLon = (baseBounds.minLon + baseBounds.maxLon) / 2;
    const halfLat = (baseBounds.maxLat - baseBounds.minLat) / (2 * zoomFactor);
    const halfLon = (baseBounds.maxLon - baseBounds.minLon) / (2 * zoomFactor);

    const centerLat = clamp(baseCenterLat + panOffset.dLat, -56.5, -16.5);
    const centerLon = clamp(baseCenterLon + panOffset.dLon, -83.0, -64.0);

    return {
      minLat: centerLat - halfLat,
      maxLat: centerLat + halfLat,
      minLon: centerLon - halfLon,
      maxLon: centerLon + halfLon,
    };
  }, [baseBounds, zoomFactor, panOffset]);

  // Keep latest viewport state in ref for smooth non-passive wheel zoom anchored to cursor
  const navStateRef = useRef({ baseBounds, viewBounds, zoomFactor, panOffset });
  navStateRef.current = { baseBounds, viewBounds, zoomFactor, panOffset };

  const zoomAtNormalizedPoint = useCallback((nx: number, ny: number, scaleDelta: number) => {
    const { baseBounds: bBounds, viewBounds: vBounds, zoomFactor: zPrev } = navStateRef.current;
    const nextZoom = clamp(Number((zPrev * scaleDelta).toFixed(3)), MIN_ZOOM, MAX_ZOOM);
    if (nextZoom === zPrev) return;

    const cursorLat = vBounds.maxLat - ny * (vBounds.maxLat - vBounds.minLat);
    const cursorLon = vBounds.minLon + nx * (vBounds.maxLon - vBounds.minLon);

    const baseLatSpan = bBounds.maxLat - bBounds.minLat;
    const baseLonSpan = bBounds.maxLon - bBounds.minLon;
    const baseCLat = (bBounds.minLat + bBounds.maxLat) / 2;
    const baseCLon = (bBounds.minLon + bBounds.maxLon) / 2;

    const newLatSpan = baseLatSpan / nextZoom;
    const newLonSpan = baseLonSpan / nextZoom;

    const newCLat = clamp(cursorLat - (0.5 - ny) * newLatSpan, -56.5, -16.5);
    const newCLon = clamp(cursorLon - (nx - 0.5) * newLonSpan, -83.0, -64.0);

    setZoomFactor(nextZoom);
    setPanOffset({
      dLat: newCLat - baseCLat,
      dLon: newCLon - baseCLon,
    });
  }, []);

  // Attach non-passive wheel listener directly on the map box so scrolling the mouse zooms the map instead of scrolling the page
  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
      const scaleDelta = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtNormalizedPoint(nx, ny, scaleDelta);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomAtNormalizedPoint]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    suppressClickRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPan: panOffset,
      latPerPx: (viewBounds.maxLat - viewBounds.minLat) / rect.height,
      lonPerPx: (viewBounds.maxLon - viewBounds.minLon) / rect.width,
      didDrag: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;

    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;

    if (!ds.didDrag) {
      if (Math.hypot(dx, dy) < 4) return;
      ds.didDrag = true;
      suppressClickRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture error if pointer ended
      }
    }

    const baseCLat = (baseBounds.minLat + baseBounds.maxLat) / 2;
    const baseCLon = (baseBounds.minLon + baseBounds.maxLon) / 2;

    const nextDLat = clamp(baseCLat + ds.startPan.dLat + dy * ds.latPerPx, -56.5, -16.5) - baseCLat;
    const nextDLon = clamp(baseCLon + ds.startPan.dLon - dx * ds.lonPerPx, -83.0, -64.0) - baseCLon;

    setPanOffset({ dLat: nextDLat, dLon: nextDLon });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    if (ds.didDrag) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release error
      }
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 40);
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    zoomAtNormalizedPoint(nx, ny, 1.65);
  };

  const centerOnLatLon = useCallback(
    (lat: number, lon: number, targetZoom?: number) => {
      const baseCLat = (baseBounds.minLat + baseBounds.maxLat) / 2;
      const baseCLon = (baseBounds.minLon + baseBounds.maxLon) / 2;
      setPanOffset({
        dLat: clamp(lat, -56.5, -16.5) - baseCLat,
        dLon: clamp(lon, -83.0, -64.0) - baseCLon,
      });
      if (targetZoom !== undefined) {
        setZoomFactor(clamp(targetZoom, MIN_ZOOM, MAX_ZOOM));
      }
    },
    [baseBounds]
  );

  const resetToInfodiaView = useCallback(() => {
    setPreset('auto');
    setZoomFactor(1);
    setPanOffset({ dLat: 0, dLon: 0 });
  }, []);

  // Regions visible inside current viewport
  const visibleRegions = useMemo(() => {
    const activeRegionNames = new Set(fleetGeo.map((f) => f.geo.region));
    return REGION_BBOXES.filter((item) => boundsIntersect(item, viewBounds)).map(({ region }) => {
      const d = region.rings.map((ring) => ringToSvgPath(ring, viewBounds, canvasW, canvasH)).join(' ');
      const palette = REGION_CARTOGRAPHY_PALETTE[region.codregion] || {
        fill: region.color,
        label: region.shortName,
      };
      const labelPos = computeVisibleRegionLabelPos(region, viewBounds, canvasW, canvasH);
      const hasFleet =
        activeRegionNames.has(region.name) ||
        activeRegionNames.has(`Región de ${region.shortName}`) ||
        activeRegionNames.has(`Región del ${region.shortName}`);
      return {
        codregion: region.codregion,
        shortName: palette.label,
        fill: palette.fill,
        d,
        labelPos,
        hasFleet,
      };
    });
  }, [viewBounds, fleetGeo, canvasW, canvasH]);

  // Tiny nearshore islands smaller than GeoJSON filter (Quiriquina & Quihua)
  const smallNearshoreIslands = useMemo(() => {
    return CHILE_ISLAND_POLYGONS.filter((isl) =>
      ['Isla Quiriquina', 'Isla Quihua'].includes(isl.name)
    ).map((isl) => {
      const d =
        isl.points
          .map((p, idx) => {
            const { x, y } = projectPoint(p, viewBounds, canvasW, canvasH);
            return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ') + ' Z';
      const fill = isl.name === 'Isla Quiriquina' ? '#3B7261' : '#3C6554';
      return { name: isl.name, d, fill };
    });
  }, [viewBounds, canvasW, canvasH]);

  // Neighboring eastern continental backdrop
  const neighborPaths = useMemo(() => {
    return NEIGHBOR_BACKDROP_POLYGONS.map((poly) =>
      poly
        .map((p, idx) => {
          const { x, y } = projectPoint(p, viewBounds, canvasW, canvasH);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  }, [viewBounds, canvasW, canvasH]);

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
      if (latSpan > 12) {
        return Boolean(
          lm.isPort &&
            [
              'Arica',
              'Iquique',
              'Antofagasta',
              'Coquimbo',
              'Valparaíso',
              'Talcahuano',
              'Puerto Montt',
              'Punta Arenas',
            ].includes(lm.name)
        );
      }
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
      totalWidthNm > 300
        ? 100
        : totalWidthNm > 120
        ? 30
        : totalWidthNm > 50
        ? 15
        : totalWidthNm > 20
        ? 5
        : totalWidthNm > 8
        ? 2
        : 1;
    const maxBarPx = Math.max(54, Math.min(130, canvasW * 0.22));
    const pxWidth = Math.max(28, Math.min(maxBarPx, (targetNm / Math.max(0.5, totalWidthNm)) * canvasW));
    return { targetNm, pxWidth };
  }, [viewBounds, canvasW]);

  // Mini Chile inset projection using real CHILE_REGIONS_GEO silhouettes
  const insetBox = useMemo(() => {
    const compact = canvasW < 400;
    const insetW = compact ? 42 : 52;
    const insetH = compact ? 88 : 112;
    const fullBounds: GeoBounds = { minLat: -55.8, maxLat: -17.5, minLon: -77.0, maxLon: -66.0 };

    const regionSilhouettes = CHILE_REGIONS_GEO.map((r) => ({
      codregion: r.codregion,
      fill: REGION_CARTOGRAPHY_PALETTE[r.codregion]?.fill || r.color,
      d: r.rings
        .slice(0, 4)
        .map((ring) => ringToSvgPath(ring, fullBounds, insetW, insetH))
        .join(' '),
    }));

    const tl = projectPoint({ lat: viewBounds.maxLat, lon: viewBounds.minLon }, fullBounds, insetW, insetH);
    const br = projectPoint({ lat: viewBounds.minLat, lon: viewBounds.maxLon }, fullBounds, insetW, insetH);

    const rx = Math.max(2, Math.min(insetW - 8, tl.x));
    const ry = Math.max(12, Math.min(insetH - 8, tl.y));
    const rw = Math.max(6, Math.min(insetW - rx - 2, br.x - tl.x));
    const rh = Math.max(6, Math.min(insetH - ry - 2, br.y - tl.y));

    return { insetW, insetH, regionSilhouettes, rx, ry, rw, rh };
  }, [viewBounds, canvasW]);

  // Offset overlapping vessel labels cleanly
  const plottedVessels = useMemo(() => {
    const items = fleetGeo
      .filter((item) => item.geo.lat !== null && item.geo.lon !== null)
      .map((item) => {
        const pt = projectPoint(
          { lat: item.geo.lat as number, lon: item.geo.lon as number },
          viewBounds,
          canvasW,
          canvasH
        );
        const coastPt = item.geo.nearestCoastPoint
          ? projectPoint(item.geo.nearestCoastPoint, viewBounds, canvasW, canvasH)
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

    return items.map((item, idx) => {
      let labelDy = -14;
      let markerOffsetX = 0;
      let markerOffsetY = 0;
      for (let j = 0; j < idx; j++) {
        const prev = items[j];
        const dist = Math.hypot(item.px - prev.px, item.py - prev.py);
        if (dist < 14) {
          markerOffsetX = (idx % 2 === 0 ? 1 : -1) * 6.5;
          markerOffsetY = 6.5;
          labelDy = 18;
        } else if (dist < 32) {
          labelDy = 16;
        }
      }
      return { ...item, labelDy, markerOffsetX, markerOffsetY };
    });
  }, [fleetGeo, viewBounds, canvasW, canvasH]);

  const hasPannedOrZoomed =
    preset !== 'auto' || Math.abs(zoomFactor - 1) > 0.05 || Math.abs(panOffset.dLat) > 0.005 || Math.abs(panOffset.dLon) > 0.005;

  return (
    <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-zinc-300" />
            <h2 className="text-base font-semibold text-white">
              Mapa Diario de Ubicación Flota PAM — Borde Costero Chile ({formatDateEs(report.reportDate)})
            </h2>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>QTH a Latitud/Longitud, millas náuticas de la costa, sector, comuna y región</span>
            <span className="text-zinc-500 hidden sm:inline">•</span>
            <span className="inline-flex items-center gap-1 text-zinc-300">
              <Move className="w-3.5 h-3.5" /> Arrastra para desplazar · Rueda o doble clic para zoom
            </span>
          </p>
        </div>

        {/* Regional Zone Presets */}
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
                setPanOffset({ dLat: 0, dLon: 0 });
              }}
              className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                preset === key && !hasPannedOrZoomed
                  ? 'bg-zinc-700 border-zinc-400 text-white font-medium'
                  : preset === key
                  ? 'bg-zinc-800/90 border-zinc-500 text-white font-medium'
                  : 'bg-zinc-900/75 border-zinc-800 text-zinc-300 hover:bg-zinc-800/85'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Interactive Map Canvas + Active Vessel Detail Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 border-b border-zinc-800/80">
        <div
          className={`${isExpanded ? 'lg:col-span-12' : 'lg:col-span-7'} relative bg-black/75 p-2 sm:p-3 flex`}
        >
          <div
            ref={mapBoxRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onDoubleClick={handleDoubleClick}
            className={`relative w-full ${
              isExpanded
                ? 'h-[62vh] min-h-[340px] max-h-[680px]'
                : 'h-[260px] sm:h-[320px] lg:h-full lg:min-h-[330px] lg:max-h-[58vh]'
            } rounded-lg overflow-hidden border border-zinc-800/80 bg-zinc-950 touch-none select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <svg
              viewBox={`0 0 ${canvasW} ${canvasH}`}
              className="w-full h-full block select-none"
              role="img"
              aria-label={`Mapa territorial interactivo de Chile por regiones y ubicación de flota PAM para ${report.reportDate}`}
            >
              <defs>
                {/* Pacific Ocean Bathymetry */}
                <linearGradient id="oceanBathymetry" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#04101F" />
                  <stop offset="42%" stopColor="#071B34" />
                  <stop offset="72%" stopColor="#0B294B" />
                  <stop offset="100%" stopColor="#123A64" />
                </linearGradient>

                {/* West-to-East Andean Relief Shading */}
                <linearGradient id="andesReliefGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0F261D" stopOpacity="0.22" />
                  <stop offset="28%" stopColor="#D6E5D0" stopOpacity="0.06" />
                  <stop offset="68%" stopColor="#D4B483" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#F5EFE6" stopOpacity="0.34" />
                </linearGradient>

                {/* Procedural Topographic Hillshade Texture */}
                <filter id="terrainHillshade" x="0%" y="0%" width="100%" height="100%">
                  <feTurbulence
                    type="fractalNoise"
                    baseFrequency="0.036"
                    numOctaves="4"
                    seed="11"
                    result="noise"
                  />
                  <feDiffuseLighting
                    in="noise"
                    lightingColor="#FFF6E5"
                    surfaceScale="2.8"
                    result="light"
                  >
                    <feDistantLight azimuth="315" elevation="42" />
                  </feDiffuseLighting>
                </filter>

                {/* Soft coastal shelf halo */}
                <filter id="coastShelfGlow" x="-5%" y="-5%" width="110%" height="110%">
                  <feGaussianBlur stdDeviation="3.2" />
                </filter>

                {/* Land elevation shadow */}
                <filter id="landElevationShadow" x="-4%" y="-4%" width="108%" height="108%">
                  <feDropShadow dx="-1.2" dy="1.4" stdDeviation="2.0" floodColor="#020812" floodOpacity="0.65" />
                </filter>

                {/* ClipPath combining all visible Chilean region shapes */}
                <clipPath id="chileTerritoryClip">
                  {visibleRegions.map((reg) => (
                    <path key={`clip_${reg.codregion}`} d={reg.d} />
                  ))}
                  {smallNearshoreIslands.map((isl) => (
                    <path key={`clip_isl_${isl.name}`} d={isl.d} />
                  ))}
                </clipPath>
              </defs>

              {/* Bathymetric Pacific Ocean Background */}
              <rect x={0} y={0} width={canvasW} height={canvasH} fill="url(#oceanBathymetry)" />

              {/* Neighboring Continental Territory */}
              {neighborPaths.map((d, idx) => (
                <path
                  key={`neighbor_${idx}`}
                  d={d}
                  fill="#0B192B"
                  stroke="#172A45"
                  strokeWidth={0.8}
                />
              ))}

              {/* Graticule Grid */}
              {graticule.lats.map((lat) => {
                const { y } = projectPoint({ lat, lon: viewBounds.minLon }, viewBounds, canvasW, canvasH);
                return (
                  <g key={`lat_${lat}`}>
                    <line
                      x1={0}
                      y1={y}
                      x2={canvasW}
                      y2={y}
                      stroke="#143257"
                      strokeWidth={0.75}
                      strokeDasharray="3 3"
                      opacity={0.75}
                    />
                    <text x={6} y={y - 3} fill="#64748B" fontSize={9} fontFamily="monospace">
                      {formatDms(lat, 'N', 'S')}
                    </text>
                  </g>
                );
              })}

              {graticule.lons.map((lon) => {
                const { x } = projectPoint({ lat: viewBounds.minLat, lon }, viewBounds, canvasW, canvasH);
                return (
                  <g key={`lon_${lon}`}>
                    <line
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={canvasH}
                      stroke="#143257"
                      strokeWidth={0.75}
                      strokeDasharray="3 3"
                      opacity={0.75}
                    />
                    <text x={x + 3} y={canvasH - 6} fill="#64748B" fontSize={9} fontFamily="monospace">
                      {formatDms(lon, 'E', 'W')}
                    </text>
                  </g>
                );
              })}

              {/* Ocean Label */}
              <text
                x={20}
                y={28}
                fill="#1D446E"
                fontSize={11.5}
                fontWeight="700"
                letterSpacing="2.2"
              >
                OCÉANO PACÍFICO SUR
              </text>

              {/* Shallow Coastal Shelf Halo */}
              <g filter="url(#coastShelfGlow)" opacity={0.35}>
                {visibleRegions.map((reg) => (
                  <path
                    key={`shelf_${reg.codregion}`}
                    d={reg.d}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth={4}
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Base Colored Regional Polygons of Chile */}
              <g filter="url(#landElevationShadow)">
                {visibleRegions.map((reg) => (
                  <path
                    key={`region_fill_${reg.codregion}`}
                    d={reg.d}
                    fill={reg.fill}
                    stroke="none"
                  />
                ))}
                {smallNearshoreIslands.map((isl) => (
                  <path key={`isl_fill_${isl.name}`} d={isl.d} fill={isl.fill} stroke="none" />
                ))}
              </g>

              {/* Topographic Hillshade & Andean Cordillera Relief Clipped to Chilean Territory */}
              <g clipPath="url(#chileTerritoryClip)" pointerEvents="none">
                <rect
                  x={0}
                  y={0}
                  width={canvasW}
                  height={canvasH}
                  filter="url(#terrainHillshade)"
                  opacity={0.22}
                />
                <rect
                  x={0}
                  y={0}
                  width={canvasW}
                  height={canvasH}
                  fill="url(#andesReliefGrad)"
                />
              </g>

              {/* Crisp Regional Boundaries & Coastline Outlines */}
              {visibleRegions.map((reg) => (
                <path
                  key={`region_border_${reg.codregion}`}
                  d={reg.d}
                  fill="none"
                  stroke={reg.hasFleet ? '#E2E8F0' : '#CBD5E1'}
                  strokeWidth={reg.hasFleet ? 1.15 : 0.8}
                  strokeOpacity={reg.hasFleet ? 0.85 : 0.62}
                  strokeLinejoin="round"
                />
              ))}

              {smallNearshoreIslands.map((isl) => (
                <path
                  key={`isl_border_${isl.name}`}
                  d={isl.d}
                  fill="none"
                  stroke="#CBD5E1"
                  strokeWidth={0.8}
                  strokeOpacity={0.75}
                  strokeLinejoin="round"
                />
              ))}

              {/* Regional Labels */}
              {visibleRegions.map((reg) =>
                reg.labelPos ? (
                  <text
                    key={`reg_lbl_${reg.codregion}`}
                    x={reg.labelPos.x}
                    y={reg.labelPos.y}
                    textAnchor="middle"
                    fill="#F1F5F9"
                    fillOpacity={0.9}
                    stroke="#0A192C"
                    strokeWidth={2.4}
                    paintOrder="stroke"
                    fontSize={9.5}
                    fontWeight="700"
                    letterSpacing="0.9"
                  >
                    {reg.shortName.toUpperCase()}
                  </text>
                ) : null
              )}

              {/* Coastal Cities & Ports */}
              {visibleLandmarks.map((lm) => {
                const { x, y } = projectPoint({ lat: lm.lat, lon: lm.lon }, viewBounds, canvasW, canvasH);
                return (
                  <g key={lm.name}>
                    <circle
                      cx={x}
                      cy={y}
                      r={lm.isPort ? 2.8 : 2}
                      fill={lm.isPort ? '#F8FAFC' : '#CBD5E1'}
                      stroke="#061426"
                      strokeWidth={0.9}
                    />
                    <text
                      x={x + 6}
                      y={y + 3}
                      fill={lm.isPort ? '#F1F5F9' : '#CBD5E1'}
                      stroke="#061426"
                      strokeWidth={2.2}
                      paintOrder="stroke"
                      fontSize={lm.isPort ? 9.5 : 8.5}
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
                      strokeWidth={isSelected ? 1.4 : 0.95}
                      strokeDasharray="3 2.5"
                      opacity={isSelected ? 0.95 : 0.65}
                    />
                    <circle cx={v.coastPx} cy={v.coastPy} r={2} fill={v.palette.topColor} />
                    {isSelected && (
                      <g transform={`translate(${mx}, ${my})`}>
                        <rect
                          x={-24}
                          y={-8}
                          width={48}
                          height={16}
                          rx={3.5}
                          fill="#071426"
                          stroke={v.palette.topColor}
                          strokeWidth={1}
                        />
                        <text
                          x={0}
                          y={3}
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize={8.8}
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
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (suppressClickRef.current) return;
                      setSelectedPam(v.vessel.pam);
                    }}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        cx={0}
                        cy={0}
                        r={12}
                        fill="none"
                        stroke={v.palette.topColor}
                        strokeWidth={1.4}
                        opacity={0.8}
                      />
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={isSelected ? 6.5 : 5.2}
                      fill={v.palette.topColor}
                      stroke="#071426"
                      strokeWidth={1.8}
                    />
                    <g transform={`translate(0, ${v.labelDy})`}>
                      <rect
                        x={-53}
                        y={-9}
                        width={106}
                        height={16.5}
                        rx={3.5}
                        fill={isSelected ? '#0C213D' : '#071426'}
                        stroke={v.palette.topColor}
                        strokeWidth={isSelected ? 1.3 : 0.9}
                        opacity={0.94}
                      />
                      <text
                        x={0}
                        y={2.5}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        fontSize={8.8}
                        fontWeight="700"
                      >
                        {v.vessel.pam} {distLabel ? `· ${distLabel}` : ''}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Scale Bar */}
              <g transform={`translate(12, ${canvasH - 30})`} pointerEvents="none">
                <rect x={-6} y={-12} width={scaleBar.pxWidth + 16} height={24} rx={3.5} fill="#071426" opacity={0.85} />
                <line x1={0} y1={4} x2={scaleBar.pxWidth} y2={4} stroke="#E2E8F0" strokeWidth={1.6} />
                <line x1={0} y1={0} x2={0} y2={8} stroke="#E2E8F0" strokeWidth={1.6} />
                <line x1={scaleBar.pxWidth} y1={0} x2={scaleBar.pxWidth} y2={8} stroke="#E2E8F0" strokeWidth={1.6} />
                <text x={scaleBar.pxWidth / 2} y={-1.5} textAnchor="middle" fill="#E2E8F0" fontSize={8.8} fontFamily="monospace">
                  {scaleBar.targetNm} mn ({Math.round(scaleBar.targetNm * 1.852)} km)
                </text>
              </g>

              {/* Mini-Mapa Inset of Chile with Regional Silhouettes */}
              <g transform={`translate(${canvasW - insetBox.insetW - 10}, 10)`} pointerEvents="none">
                <rect
                  x={0}
                  y={0}
                  width={insetBox.insetW}
                  height={insetBox.insetH}
                  rx={5}
                  fill="#071426"
                  stroke="#1E3A5F"
                  strokeWidth={1}
                  opacity={0.92}
                />
                <text x={insetBox.insetW / 2} y={10.5} textAnchor="middle" fill="#94A3B8" fontSize={8} fontWeight="700">
                  CHILE
                </text>
                {insetBox.regionSilhouettes.map((r) => (
                  <path
                    key={`inset_reg_${r.codregion}`}
                    d={r.d}
                    fill={r.fill}
                    stroke="#94A3B8"
                    strokeWidth={0.35}
                  />
                ))}
                <rect
                  x={insetBox.rx}
                  y={insetBox.ry}
                  width={insetBox.rw}
                  height={insetBox.rh}
                  fill="#F8FAFC"
                  fillOpacity={0.18}
                  stroke="#F8FAFC"
                  strokeWidth={1}
                />
              </g>
            </svg>

            {/* Integrated Floating Map Zoom, Pan & Responsive Screen Fit Controls */}
            <div
              data-map-control="true"
              className="absolute bottom-2.5 right-2.5 flex items-center gap-1 bg-black/85 backdrop-blur-sm border border-zinc-700/80 rounded-lg p-1 shadow-lg"
            >
              <button
                type="button"
                onClick={() => zoomAtNormalizedPoint(0.5, 0.5, 1.35)}
                title="Acercar mapa"
                className="p-1.5 rounded bg-zinc-900/90 hover:bg-zinc-800 text-zinc-100 transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-mono text-xs text-zinc-300 min-w-[38px] text-center">
                {zoomFactor.toFixed(1)}×
              </span>
              <button
                type="button"
                onClick={() => zoomAtNormalizedPoint(0.5, 0.5, 1 / 1.35)}
                title="Alejar mapa"
                className="p-1.5 rounded bg-zinc-900/90 hover:bg-zinc-800 text-zinc-100 transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetToInfodiaView}
                title="Ajustar al INFODIA publicado"
                className="p-1.5 rounded bg-zinc-900/90 hover:bg-zinc-800 text-zinc-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? 'Vista compacta' : 'Ampliar al ancho de pantalla'}
                className="p-1.5 rounded bg-zinc-900/90 hover:bg-zinc-800 text-zinc-100 transition-colors cursor-pointer"
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Selected Vessel Detail Panel */}
        <div
          className={`${isExpanded ? 'lg:col-span-12 border-t border-zinc-800/80' : 'lg:col-span-5'} bg-black/55 p-4 flex flex-col justify-between gap-3`}
        >
          {activeSelection ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-medium">
                  Detalle QTH
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-300">
                    QTH: {activeSelection.geo.rawQth}
                  </span>
                  {activeSelection.geo.lat !== null && activeSelection.geo.lon !== null && (
                    <button
                      type="button"
                      onClick={() =>
                        centerOnLatLon(
                          activeSelection.geo.lat as number,
                          activeSelection.geo.lon as number,
                          Math.max(zoomFactor, 1.8)
                        )
                      }
                      title="Centrar mapa en esta nave"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      <LocateFixed className="w-3 h-3" />
                      Ubicar
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wide ${getPamBadgeClasses(activeSelection.vessel.pam)}`}
                >
                  {activeSelection.vessel.pam}
                </span>
                <span className="text-xs text-zinc-300">
                  Patrón: <strong className="text-white">{activeSelection.vessel.patron || '—'}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-2.5">
                  <span className="text-zinc-400 block text-[11px]">Latitud</span>
                  <span className="font-mono font-semibold text-white mt-0.5 block">
                    {activeSelection.geo.latDms}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {activeSelection.geo.latDecimalText}°
                  </span>
                </div>
                <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-2.5">
                  <span className="text-zinc-400 block text-[11px]">Longitud</span>
                  <span className="font-mono font-semibold text-white mt-0.5 block">
                    {activeSelection.geo.lonDms}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {activeSelection.geo.lonDecimalText}°
                  </span>
                </div>
              </div>

              <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-zinc-300" />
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
                  <div className="text-[11px] text-zinc-300 bg-zinc-800/80 rounded px-2 py-1">
                    Ref. insular: <strong className="text-white">{activeSelection.geo.islandReference}</strong>
                  </div>
                )}

                <div className="pt-1.5 border-t border-zinc-800/80 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Sector:</span>
                    <span className="text-white font-medium text-right">{activeSelection.geo.sector}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Comuna:</span>
                    <span className="text-zinc-200 text-right">{activeSelection.geo.comuna}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-400">Región:</span>
                    <span className="text-zinc-200 text-right">{activeSelection.geo.region}</span>
                  </div>
                </div>
              </div>

              <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">ETD / Zarpe:</span>
                  <span className="font-mono text-zinc-300">{activeSelection.vessel.etd || '—'}</span>
                </div>
                <div className="pt-1 border-t border-zinc-800/80">
                  <span className="text-zinc-400 block text-[11px]">Condición INFODIA:</span>
                  <span className="text-zinc-200 mt-0.5 block leading-snug">
                    {activeSelection.vessel.condicion || '—'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-xs text-zinc-400 py-6">
              <Ship className="w-5 h-5 mb-1.5 text-zinc-400" />
              Sin naves PAM registradas en este reporte.
            </div>
          )}

          {/* Quick Vessel Selector */}
          {fleetGeo.length > 0 && (
            <div className="pt-2 border-t border-zinc-800/80">
              <span className="text-[11px] text-zinc-400 block mb-1.5">
                Seleccionar nave para inspeccionar:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {fleetGeo.map(({ vessel, geo }) => {
                  const active = activeSelection?.vessel.pam === vessel.pam;
                  return (
                    <button
                      key={vessel.pam}
                      type="button"
                      onClick={() => {
                        setSelectedPam(vessel.pam);
                        if (geo.lat !== null && geo.lon !== null) {
                          centerOnLatLon(geo.lat, geo.lon);
                        }
                      }}
                      className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${getPamBadgeClasses(vessel.pam)} ${
                        active ? 'ring-1 ring-white' : 'opacity-80 hover:opacity-100'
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
            <tr className="border-b border-zinc-800/80 bg-zinc-900/75 text-zinc-300">
              <th className="py-2.5 px-3 font-medium">PAM</th>
              <th className="py-2.5 px-3 font-medium">QTH</th>
              <th className="py-2.5 px-3 font-medium">Latitud</th>
              <th className="py-2.5 px-3 font-medium">Longitud</th>
              <th className="py-2.5 px-3 font-medium text-right">Millas de la Costa</th>
              <th className="py-2.5 px-3 font-medium">Sector</th>
              <th className="py-2.5 px-3 font-medium">Comuna</th>
              <th className="py-2.5 px-3 font-medium">Región</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {fleetGeo.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-5 px-3 text-center text-zinc-400">
                  Sin coordenadas QTH registradas para esta fecha.
                </td>
              </tr>
            ) : (
              fleetGeo.map(({ vessel, geo }, idx) => {
                const isSelected = activeSelection?.vessel.pam === vessel.pam;
                return (
                  <tr
                    key={`${vessel.pam}_${idx}`}
                    onClick={() => {
                      setSelectedPam(vessel.pam);
                      if (geo.lat !== null && geo.lon !== null) {
                        centerOnLatLon(geo.lat, geo.lon);
                      }
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-zinc-800/75' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center min-w-[98px] px-2.5 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${getPamBadgeClasses(vessel.pam)}`}
                      >
                        {vessel.pam}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-white whitespace-nowrap">{geo.rawQth}</td>
                    <td className="py-2 px-3 font-mono text-zinc-200 whitespace-nowrap">
                      {geo.latDms}
                      {geo.lat !== null && (
                        <span className="block text-[10.5px] text-zinc-400">{geo.latDecimalText}°</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-200 whitespace-nowrap">
                      {geo.lonDms}
                      {geo.lon !== null && (
                        <span className="block text-[10.5px] text-zinc-400">{geo.lonDecimalText}°</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {geo.status === 'port' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-zinc-300">
                          <Anchor className="w-3.5 h-3.5" />
                          En puerto
                        </span>
                      ) : geo.distanceNm !== null ? (
                        <div>
                          <span className="font-oswald text-sm font-semibold text-white">
                            {geo.distanceNm.toFixed(1)} mn
                          </span>
                          <span className="block text-[10.5px] text-zinc-400">
                            {(geo.distanceNm * 1.852).toFixed(1)} km costa
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 px-3 text-zinc-200 min-w-[160px]">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                        <div>
                          <span>{geo.sector}</span>
                          {geo.islandReference && (
                            <span className="block text-[10.5px] text-zinc-400">
                              {geo.islandReference}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-zinc-300 whitespace-nowrap">{geo.comuna}</td>
                    <td className="py-2 px-3 text-zinc-300 whitespace-nowrap">{geo.region}</td>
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
