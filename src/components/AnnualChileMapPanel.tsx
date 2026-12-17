import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Anchor,
  Compass,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Route,
  Search,
  Ship,
} from 'lucide-react';
import { CHILE_REGIONS_GEO } from '../data/chileRegionsGeo';
import { MONTH_NAMES_ES, type InfodiaReportDoc, type PamVessel } from '../types/infodia';
import {
  analyzePamQth,
  formatDms,
  normalizePamQthCode,
  type QthAnalysisResult,
} from '../utils/chileCoastQth';
import { computeInfodiaFolioCode, formatInfodiaFolioLabel } from '../utils/folio';
import { formatDateEs, formatInt, formatPct, formatTon } from '../utils/formatters';
import {
  getPamBadgeClasses,
  getPamChartPalette,
  normalizePamCanonicalName,
  sortCanonicalPamNames,
} from '../utils/pamColors';
import { AnnualInfodiaReportModal } from './AnnualInfodiaReportModal';
import { InfodiaPdfViewerModal } from './InfodiaPdfViewerModal';

interface AnnualChileMapPanelProps {
  workspaceId: string;
  allReports: InfodiaReportDoc[];
  selectedYear: number | 'all';
  focusYear: number;
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onSelectReport?: (reportId: string) => void;
}

type BaseMapMode = 'relief_color' | 'topo' | 'satellite' | 'vector';
type ZonePreset = 'chile' | 'norte' | 'centrosur' | 'biobio' | 'loslagos' | 'fleet';
type DetailSectionTab = 'summary' | 'fleet';

interface ComunaFeatureProps {
  c: number;
  r: number;
  n: string;
  p: string;
  rn: string;
  ct: [number, number];
}

interface PamAnnualPoint {
  id: string;
  report: InfodiaReportDoc;
  folioCode: string;
  folioLabel: string;
  vessel: PamVessel;
  geo: QthAnalysisResult;
  palette: { frontColor: string; topColor: string; sideColor: string };
  spotKey: string;
  plotLat: number;
  plotLon: number;
}

const REGION_VIVID_COLORS: Record<number, string> = {
  15: '#C28B59', // Arica y Parinacota
  1: '#D19A5A',  // Tarapacá
  2: '#B57B4C',  // Antofagasta
  3: '#CC9A52',  // Atacama
  4: '#8EA255',  // Coquimbo
  5: '#5C9B6B',  // Valparaíso
  13: '#9A8C4E', // Metropolitana
  6: '#6CA663',  // O'Higgins
  7: '#4C9268',  // Maule
  16: '#85A655', // Ñuble
  8: '#388F79',  // Biobío
  9: '#659B56',  // La Araucanía
  14: '#42877E', // Los Ríos
  10: '#3D7E68', // Los Lagos
  11: '#4D8090', // Aysén
  12: '#63849B', // Magallanes
};

const CHILE_FULL_BOUNDS = L.latLngBounds([-55.9, -76.5], [-17.4, -66.4]);

let cachedComunasPromise: Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, ComunaFeatureProps> | null> | null =
  null;

function fetchChileComunasGeo(): Promise<GeoJSON.FeatureCollection<
  GeoJSON.Geometry,
  ComunaFeatureProps
> | null> {
  if (!cachedComunasPromise) {
    cachedComunasPromise = fetch('./data/chile-comunas.json')
      .then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar comunas');
        return res.json();
      })
      .catch(() => null);
  }
  return cachedComunasPromise;
}

function gridStepForZoom(zoom: number): number {
  if (zoom >= 11) return 0.1;
  if (zoom >= 9) return 0.25;
  if (zoom >= 8) return 0.5;
  if (zoom >= 6) return 1;
  if (zoom >= 5) return 2;
  return 5;
}

function buildRegionsFeatureCollection(): GeoJSON.FeatureCollection<
  GeoJSON.MultiPolygon,
  { codregion: number; name: string; shortName: string; fill: string; labelLatLon: [number, number] }
> {
  return {
    type: 'FeatureCollection',
    features: CHILE_REGIONS_GEO.map((reg) => ({
      type: 'Feature',
      properties: {
        codregion: reg.codregion,
        name: reg.name,
        shortName: reg.shortName,
        fill: REGION_VIVID_COLORS[reg.codregion] || reg.color,
        labelLatLon: reg.labelLatLon,
      },
      geometry: {
        type: 'MultiPolygon',
        coordinates: reg.rings.map((ring) => [ring.map(([lat, lon]) => [lon, lat])]),
      },
    })),
  };
}

export const AnnualChileMapPanel: React.FC<AnnualChileMapPanelProps> = ({
  workspaceId,
  allReports,
  selectedYear,
  focusYear,
  canPrint = true,
  onRecordPrint,
  onSelectReport,
}) => {
  const availableYears = useMemo(
    () => Array.from(new Set(allReports.map((r) => r.year))).sort((a, b) => b - a),
    [allReports]
  );

  const [mapYear, setMapYear] = useState<number | 'all'>(
    selectedYear === 'all' ? 'all' : focusYear
  );
  const [mapMonth, setMapMonth] = useState<number | 'all'>('all');
  const [pamFilter, setPamFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [baseMode, setBaseMode] = useState<BaseMapMode>('relief_color');
  const [showRegions, setShowRegions] = useState<boolean>(true);
  const [showComunas, setShowComunas] = useState<boolean>(true);
  const [showGraticule, setShowGraticule] = useState<boolean>(true);
  const [showTrajectories, setShowTrajectories] = useState<boolean>(true);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const [selectedPointId, setSelectedPointId] = useState<string>('');
  const [detailTab, setDetailTab] = useState<DetailSectionTab>('summary');
  const [fullSheetReport, setFullSheetReport] = useState<InfodiaReportDoc | null>(null);
  const [pdfModalReport, setPdfModalReport] = useState<InfodiaReportDoc | null>(null);

  const [comunasGeo, setComunasGeo] = useState<GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    ComunaFeatureProps
  > | null>(null);
  const [comunasLoading, setComunasLoading] = useState<boolean>(true);

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [hoveredComuna, setHoveredComuna] = useState<ComunaFeatureProps | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(5);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const regionsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const comunasLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const graticuleLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const trajectoriesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef<boolean>(false);

  // Sync mapYear when global selectedYear changes
  useEffect(() => {
    setMapYear(selectedYear === 'all' ? 'all' : focusYear);
  }, [selectedYear, focusYear]);

  // Load 346 Chilean Comunas GeoJSON once
  useEffect(() => {
    let cancelled = false;
    setComunasLoading(true);
    fetchChileComunasGeo().then((geo) => {
      if (!cancelled) {
        setComunasGeo(geo);
        setComunasLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const regionsGeo = useMemo(() => buildRegionsFeatureCollection(), []);

  // Canonical 4 PAM vessel names across all reports in the workspace
  const allPamNames = useMemo(() => {
    const rawNames: string[] = [];
    allReports.forEach((r) => {
      r.pamFleet.forEach((v) => {
        if (v.pam) rawNames.push(v.pam);
      });
    });
    return sortCanonicalPamNames(rawNames);
  }, [allReports]);

  // Build all plotted PAM positions across the filtered year/month/vessel
  const pamPoints = useMemo<PamAnnualPoint[]>(() => {
    const q = searchTerm
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    const filteredReports = allReports
      .filter((r) => (mapYear === 'all' ? true : r.year === mapYear))
      .filter((r) => (mapMonth === 'all' ? true : r.month === mapMonth))
      .slice()
      .sort((a, b) => a.reportDate.localeCompare(b.reportDate));

    const rawPoints: Array<{
      id: string;
      report: InfodiaReportDoc;
      folioCode: string;
      folioLabel: string;
      vessel: PamVessel;
      geo: QthAnalysisResult;
      palette: { frontColor: string; topColor: string; sideColor: string };
      spotKey: string;
    }> = [];

    filteredReports.forEach((report) => {
      const folioCode = computeInfodiaFolioCode(report, allReports);
      const folioLabel = formatInfodiaFolioLabel(report, allReports);

      report.pamFleet.forEach((vessel) => {
        const canonicalPam = normalizePamCanonicalName(vessel.pam);
        if (!canonicalPam) return;
        if (pamFilter !== 'all' && canonicalPam !== pamFilter) return;

        const geo = analyzePamQth(canonicalPam, vessel.qth, vessel.condicion);
        if (geo.lat === null || geo.lon === null) return;

        if (q) {
          const haystack = `${report.reportDate} ${folioCode} ${canonicalPam} ${vessel.patron} ${geo.rawQth} ${geo.sector} ${geo.comuna} ${geo.region} ${vessel.condicion}`
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase();
          if (!haystack.includes(q)) return;
        }

        rawPoints.push({
          id: `${report.reportId}__${canonicalPam}`,
          report,
          folioCode,
          folioLabel,
          vessel: { ...vessel, pam: canonicalPam, qth: geo.rawQth },
          geo,
          palette: getPamChartPalette(canonicalPam),
          spotKey: `${geo.lat.toFixed(3)}_${geo.lon.toFixed(3)}`,
        });
      });
    });

    // Offset distinct PAMs that share exact harbor coordinates slightly so all vessel colors remain visible
    const spotPams = new Map<string, string[]>();
    rawPoints.forEach((pt) => {
      const arr = spotPams.get(pt.spotKey) || [];
      if (!arr.includes(pt.vessel.pam)) arr.push(pt.vessel.pam);
      spotPams.set(pt.spotKey, arr);
    });

    return rawPoints.map((pt) => {
      const baseLat = pt.geo.lat as number;
      const baseLon = pt.geo.lon as number;
      const pamsAtSpot = spotPams.get(pt.spotKey) || [pt.vessel.pam];
      if (pamsAtSpot.length <= 1) {
        return { ...pt, plotLat: baseLat, plotLon: baseLon };
      }
      const idx = pamsAtSpot.indexOf(pt.vessel.pam);
      const angle = (idx / pamsAtSpot.length) * Math.PI * 2;
      const radiusDeg = 0.011;
      return {
        ...pt,
        plotLat: baseLat + Math.sin(angle) * radiusDeg,
        plotLon: baseLon + Math.cos(angle) * radiusDeg * 1.25,
      };
    });
  }, [allReports, mapYear, mapMonth, pamFilter, searchTerm]);

  // Descending chronological list for table & default selection (latest date first)
  const pointsNewestFirst = useMemo(
    () => pamPoints.slice().reverse(),
    [pamPoints]
  );

  // Selected point defaults to newest INFODIA point
  const selectedPoint = useMemo(() => {
    if (pointsNewestFirst.length === 0) return null;
    return pointsNewestFirst.find((p) => p.id === selectedPointId) || pointsNewestFirst[0];
  }, [pointsNewestFirst, selectedPointId]);

  // All INFODIA dates that occurred at the exact same location/spot as selectedPoint
  const sameSpotPoints = useMemo(() => {
    if (!selectedPoint) return [];
    return pointsNewestFirst.filter((p) => p.spotKey === selectedPoint.spotKey);
  }, [pointsNewestFirst, selectedPoint]);

  // Distinct PAM trajectories sorted chronologically
  const pamTrajectories = useMemo(() => {
    const byPam = new Map<
      string,
      { pam: string; color: string; coords: Array<[number, number]> }
    >();
    pamPoints.forEach((pt) => {
      const existing = byPam.get(pt.vessel.pam);
      const coord: [number, number] = [pt.plotLat, pt.plotLon];
      if (existing) {
        const last = existing.coords[existing.coords.length - 1];
        if (!last || last[0] !== coord[0] || last[1] !== coord[1]) {
          existing.coords.push(coord);
        }
      } else {
        byPam.set(pt.vessel.pam, {
          pam: pt.vessel.pam,
          color: pt.palette.topColor,
          coords: [coord],
        });
      }
    });
    return Array.from(byPam.values());
  }, [pamPoints]);

  const applyZonePreset = useCallback(
    (preset: ZonePreset) => {
      const map = mapInstanceRef.current;
      if (!map) return;

      if (preset === 'chile') {
        map.fitBounds(CHILE_FULL_BOUNDS, { padding: [16, 16], animate: true });
        return;
      }
      if (preset === 'norte') {
        map.fitBounds(
          [
            [-29.5, -72.8],
            [-17.4, -67.5],
          ],
          { padding: [16, 16], animate: true }
        );
        return;
      }
      if (preset === 'centrosur') {
        map.fitBounds(
          [
            [-40.8, -76.2],
            [-32.5, -69.8],
          ],
          { padding: [16, 16], animate: true }
        );
        return;
      }
      if (preset === 'biobio') {
        map.fitBounds(
          [
            [-38.6, -74.9],
            [-36.0, -71.3],
          ],
          { padding: [16, 16], animate: true }
        );
        return;
      }
      if (preset === 'loslagos') {
        map.fitBounds(
          [
            [-44.2, -75.2],
            [-40.4, -71.6],
          ],
          { padding: [16, 16], animate: true }
        );
        return;
      }
      if (preset === 'fleet') {
        if (pamPoints.length > 0) {
          const bounds = L.latLngBounds(
            pamPoints.map((pt) => [pt.plotLat, pt.plotLon] as [number, number])
          );
          map.fitBounds(bounds.pad(0.25), { maxZoom: 9, animate: true });
        } else {
          map.fitBounds(CHILE_FULL_BOUNDS, { padding: [16, 16], animate: true });
        }
      }
    },
    [pamPoints]
  );

  // Initialize Leaflet Map Instance once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: [-36.8, -72.0],
      zoom: 4.5,
      minZoom: 3,
      maxZoom: 14,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      zoomControl: false,
      attributionControl: false,
      worldCopyJump: false,
      preferCanvas: true,
    });

    // Dedicated panes for strict z-order
    map.createPane('regionsPane').style.zIndex = '320';
    map.createPane('comunasPane').style.zIndex = '340';
    map.createPane('graticulePane').style.zIndex = '360';
    map.createPane('labelsPane').style.zIndex = '380';
    map.createPane('trajectoriesPane').style.zIndex = '410';
    map.createPane('markersPane').style.zIndex = '450';

    const labelsPane = map.getPane('labelsPane');
    if (labelsPane) labelsPane.style.pointerEvents = 'none';
    const graticulePane = map.getPane('graticulePane');
    if (graticulePane) graticulePane.style.pointerEvents = 'none';

    tileLayerGroupRef.current = L.layerGroup().addTo(map);
    regionsLayerGroupRef.current = L.layerGroup().addTo(map);
    comunasLayerGroupRef.current = L.layerGroup().addTo(map);
    graticuleLayerGroupRef.current = L.layerGroup().addTo(map);
    labelsLayerGroupRef.current = L.layerGroup().addTo(map);
    trajectoriesLayerGroupRef.current = L.layerGroup().addTo(map);
    markersLayerGroupRef.current = L.layerGroup().addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomright', metric: true, imperial: false }).addTo(map);

    map.fitBounds(CHILE_FULL_BOUNDS, { padding: [14, 14] });
    setZoomLevel(map.getZoom());

    const handleMouseMove = (e: L.LeafletMouseEvent) => {
      setCursorCoords({ lat: e.latlng.lat, lon: e.latlng.lng });
    };
    const handleMouseOut = () => {
      setCursorCoords(null);
    };
    const handleZoomOrMove = () => {
      setZoomLevel(map.getZoom());
    };

    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);
    map.on('zoomend', handleZoomOrMove);
    map.on('moveend', handleZoomOrMove);

    mapInstanceRef.current = map;

    let initialResizeFitted = false;
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
      if (!initialResizeFitted && container.clientHeight > 100) {
        initialResizeFitted = true;
        map.fitBounds(CHILE_FULL_BOUNDS, { padding: [14, 14], animate: false });
      }
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      map.off('zoomend', handleZoomOrMove);
      map.off('moveend', handleZoomOrMove);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Re-invalidate map size when expanded/collapsed
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = window.setTimeout(() => {
      map.invalidateSize({ pan: false });
    }, 120);
    return () => window.clearTimeout(t);
  }, [isExpanded]);

  // Fit full Chile initially when points first arrive (only once, keeps full Chile view)
  useEffect(() => {
    if (hasAutoFittedRef.current || !mapInstanceRef.current) return;
    hasAutoFittedRef.current = true;
    mapInstanceRef.current.fitBounds(CHILE_FULL_BOUNDS, { padding: [12, 12] });
  }, []);

  // Update Base Relief / Tile Layers
  useEffect(() => {
    const group = tileLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (baseMode === 'relief_color') {
      // Shaded physical terrain relief + light topographic detail
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 13,
          opacity: 0.92,
        }
      ).addTo(group);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          opacity: 0.42,
        }
      ).addTo(group);
    } else if (baseMode === 'topo') {
      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 16,
        opacity: 0.95,
      }).addTo(group);
    } else if (baseMode === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 17,
          opacity: 0.96,
        }
      ).addTo(group);
    }
  }, [baseMode]);

  // Update Colored Regional Polygons & Boundaries
  useEffect(() => {
    const group = regionsLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!showRegions) return;

    const fillOpacity =
      baseMode === 'vector'
        ? 0.84
        : baseMode === 'relief_color'
        ? 0.42
        : baseMode === 'topo'
        ? 0.24
        : 0.14;

    L.geoJSON(regionsGeo, {
      pane: 'regionsPane',
      interactive: false,
      style: (feature) => {
        const fill = (feature?.properties as { fill?: string } | undefined)?.fill || '#388F79';
        return {
          color: baseMode === 'satellite' ? '#F8FAFC' : '#E2E8F0',
          weight: 2.1,
          opacity: 0.9,
          fillColor: fill,
          fillOpacity,
        };
      },
    }).addTo(group);
  }, [regionsGeo, showRegions, baseMode]);

  // Update All 346 Chilean Comunas Layer
  useEffect(() => {
    const group = comunasLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (!showComunas || !comunasGeo) return;

    const strokeWeight = zoomLevel >= 8 ? 1.15 : 0.72;
    const strokeOpacity = zoomLevel >= 8 ? 0.72 : 0.48;

    const layer = L.geoJSON(comunasGeo, {
      pane: 'comunasPane',
      style: () => ({
        color: baseMode === 'topo' ? '#334155' : '#F1F5F9',
        weight: strokeWeight,
        opacity: strokeOpacity,
        fillColor: '#FFFFFF',
        fillOpacity: 0.02,
      }),
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties as ComunaFeatureProps;
        featureLayer.bindTooltip(
          `<div class="text-xs leading-snug">
            <div class="font-semibold text-white">${props.n}</div>
            <div class="text-[11px] text-zinc-300">Prov. ${props.p} · ${props.rn}</div>
          </div>`,
          {
            sticky: true,
            direction: 'top',
            opacity: 0.96,
            className: '!bg-zinc-950/95 !border !border-zinc-700 !rounded-lg !px-2.5 !py-1.5 !shadow-xl',
          }
        );

        featureLayer.on('mouseover', () => {
          setHoveredComuna(props);
          if ('setStyle' in featureLayer) {
            (featureLayer as L.Path).setStyle({
              fillOpacity: 0.25,
              weight: 2.0,
              color: '#FBBF24',
            });
          }
        });

        featureLayer.on('mouseout', () => {
          setHoveredComuna((prev) => (prev?.c === props.c ? null : prev));
          layer.resetStyle(featureLayer);
        });
      },
    });

    layer.addTo(group);
  }, [comunasGeo, showComunas, baseMode, zoomLevel]);

  // Update Dynamic Geographic Coordinates Graticule (Lat / Lon lines + DMS ticks)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = graticuleLayerGroupRef.current;
    if (!map || !group) return;

    const redrawGraticule = () => {
      group.clearLayers();
      if (!showGraticule) return;

      const bounds = map.getBounds();
      const z = map.getZoom();
      const step = gridStepForZoom(z);

      const minLat = Math.max(-58, Math.floor(bounds.getSouth() / step) * step);
      const maxLat = Math.min(-15, Math.ceil(bounds.getNorth() / step) * step);
      const minLon = Math.max(-86, Math.floor(bounds.getWest() / step) * step);
      const maxLon = Math.min(-62, Math.ceil(bounds.getEast() / step) * step);

      const lineColor = baseMode === 'topo' ? '#475569' : '#94A3B8';

      // Latitude parallels
      for (let lat = minLat; lat <= maxLat + 0.0001; lat += step) {
        const roundedLat = Number(lat.toFixed(4));
        L.polyline(
          [
            [roundedLat, minLon],
            [roundedLat, maxLon],
          ],
          {
            pane: 'graticulePane',
            color: lineColor,
            weight: 0.75,
            opacity: 0.4,
            dashArray: '4 4',
            interactive: false,
          }
        ).addTo(group);

        const labelLon = bounds.getWest() + (bounds.getEast() - bounds.getWest()) * 0.015;
        L.marker([roundedLat, labelLon], {
          pane: 'graticulePane',
          interactive: false,
          icon: L.divIcon({
            className: '',
            iconSize: [74, 16],
            iconAnchor: [0, 8],
            html: `<span class="inline-block px-1 py-0.2 rounded bg-zinc-950/78 text-[10px] font-mono text-zinc-200 border border-zinc-800/80 whitespace-nowrap">${formatDms(
              roundedLat,
              'N',
              'S'
            )}</span>`,
          }),
        }).addTo(group);
      }

      // Longitude meridians
      for (let lon = minLon; lon <= maxLon + 0.0001; lon += step) {
        const roundedLon = Number(lon.toFixed(4));
        L.polyline(
          [
            [minLat, roundedLon],
            [maxLat, roundedLon],
          ],
          {
            pane: 'graticulePane',
            color: lineColor,
            weight: 0.75,
            opacity: 0.4,
            dashArray: '4 4',
            interactive: false,
          }
        ).addTo(group);

        const labelLat = bounds.getSouth() + (bounds.getNorth() - bounds.getSouth()) * 0.035;
        L.marker([labelLat, roundedLon], {
          pane: 'graticulePane',
          interactive: false,
          icon: L.divIcon({
            className: '',
            iconSize: [74, 16],
            iconAnchor: [37, 8],
            html: `<span class="inline-block px-1 py-0.2 rounded bg-zinc-950/78 text-[10px] font-mono text-zinc-200 border border-zinc-800/80 whitespace-nowrap">${formatDms(
              roundedLon,
              'E',
              'W'
            )}</span>`,
          }),
        }).addTo(group);
      }
    };

    redrawGraticule();
    map.on('moveend zoomend', redrawGraticule);
    return () => {
      map.off('moveend zoomend', redrawGraticule);
    };
  }, [showGraticule, baseMode]);

  // Update Dynamic Regional & Comunal Labels
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = labelsLayerGroupRef.current;
    if (!map || !group) return;

    const redrawLabels = () => {
      group.clearLayers();
      const z = map.getZoom();
      const bounds = map.getBounds();

      // Regional labels at country / multi-region zoom
      if (showRegions && z <= 7) {
        CHILE_REGIONS_GEO.forEach((reg) => {
          if (z <= 4 && [15, 1, 5, 13, 6, 16, 14].includes(reg.codregion)) return;
          const [lat, lon] = reg.labelLatLon;
          if (!bounds.contains([lat, lon])) return;

          L.marker([lat, lon], {
            pane: 'labelsPane',
            interactive: false,
            icon: L.divIcon({
              className: '',
              iconSize: [120, 18],
              iconAnchor: [60, 9],
              html: `<div class="text-center text-[10px] font-bold tracking-wider uppercase text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] whitespace-nowrap">${reg.shortName}</div>`,
            }),
          }).addTo(group);
        });
      }

      // Comuna labels when zoomed in (zoom >= 7)
      if (showComunas && comunasGeo && z >= 7) {
        const visibleComunas = comunasGeo.features.filter((f) => {
          const [lat, lon] = f.properties.ct || [0, 0];
          return bounds.contains([lat, lon]);
        });

        const maxLabels = z >= 9 ? 65 : 34;
        const step = Math.max(1, Math.ceil(visibleComunas.length / maxLabels));
        for (let i = 0; i < visibleComunas.length; i += step) {
          const props = visibleComunas[i].properties;
          L.marker([props.ct[0], props.ct[1]], {
            pane: 'labelsPane',
            interactive: false,
            icon: L.divIcon({
              className: '',
              iconSize: [110, 16],
              iconAnchor: [55, 8],
              html: `<div class="text-center text-[9.5px] font-medium text-zinc-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] whitespace-nowrap">${props.n}</div>`,
            }),
          }).addTo(group);
        }
      }
    };

    redrawLabels();
    map.on('moveend zoomend', redrawLabels);
    return () => {
      map.off('moveend zoomend', redrawLabels);
    };
  }, [showRegions, showComunas, comunasGeo]);

  // Update Annual PAM Trajectories & Markers
  useEffect(() => {
    const trajGroup = trajectoriesLayerGroupRef.current;
    const markerGroup = markersLayerGroupRef.current;
    if (!trajGroup || !markerGroup) return;

    trajGroup.clearLayers();
    markerGroup.clearLayers();

    if (showTrajectories) {
      pamTrajectories.forEach((traj) => {
        if (traj.coords.length < 2) return;
        L.polyline(traj.coords, {
          pane: 'trajectoriesPane',
          color: traj.color,
          weight: 2,
          opacity: 0.72,
          dashArray: '5 4',
          interactive: false,
        }).addTo(trajGroup);
      });
    }

    // Count occurrences at identical coordinates to show count on stacked harbor pins
    const countsByPlot = new Map<string, number>();
    pamPoints.forEach((pt) => {
      const k = `${pt.plotLat.toFixed(4)}_${pt.plotLon.toFixed(4)}_${pt.vessel.pam}`;
      countsByPlot.set(k, (countsByPlot.get(k) || 0) + 1);
    });

    pamPoints.forEach((pt) => {
      const isSelected = selectedPoint?.id === pt.id;
      const plotKey = `${pt.plotLat.toFixed(4)}_${pt.plotLon.toFixed(4)}_${pt.vessel.pam}`;
      const stackCount = countsByPlot.get(plotKey) || 1;

      if (isSelected) {
        L.circleMarker([pt.plotLat, pt.plotLon], {
          pane: 'markersPane',
          radius: 13,
          color: '#FFFFFF',
          weight: 2.2,
          fillColor: pt.palette.topColor,
          fillOpacity: 0.28,
          interactive: false,
        }).addTo(markerGroup);
      }

      const marker = L.circleMarker([pt.plotLat, pt.plotLon], {
        pane: 'markersPane',
        radius: isSelected ? 7.5 : stackCount > 1 ? 6.5 : 5.5,
        color: isSelected ? '#FFFFFF' : '#09090B',
        weight: isSelected ? 2.4 : 1.6,
        fillColor: pt.palette.topColor,
        fillOpacity: 0.96,
      });

      marker.bindTooltip(
        `<div class="text-xs leading-snug">
          <div class="font-bold text-white">${pt.vessel.pam} · ${formatDateEs(pt.report.reportDate)}</div>
          <div class="text-[11px] font-mono text-zinc-300">${pt.folioLabel} · QTH ${pt.geo.rawQth}</div>
          <div class="text-[11px] text-zinc-300">${pt.geo.comuna} · ${pt.geo.region}</div>
          ${
            stackCount > 1
              ? `<div class="text-[10px] text-amber-300 mt-0.5">${stackCount} INFODIAS registrados en este punto · Clic para ver detalle</div>`
              : `<div class="text-[10px] text-zinc-400 mt-0.5">Clic para abrir detalle e informe INFODIA</div>`
          }
        </div>`,
        {
          direction: 'top',
          offset: [0, -6],
          opacity: 0.98,
          className: '!bg-zinc-950/95 !border !border-zinc-700 !rounded-lg !px-2.5 !py-1.5 !shadow-xl',
        }
      );

      marker.on('click', () => {
        setSelectedPointId(pt.id);
      });

      marker.addTo(markerGroup);
    });
  }, [pamPoints, pamTrajectories, showTrajectories, selectedPoint]);

  const handleInspectPoint = (pt: PamAnnualPoint) => {
    setSelectedPointId(pt.id);
    const map = mapInstanceRef.current;
    if (map) {
      map.flyTo([pt.plotLat, pt.plotLon], Math.max(map.getZoom(), 8), { duration: 0.65 });
    }
  };

  const selectedDayLandingsTotal = useMemo(() => {
    if (!selectedPoint) return 0;
    return selectedPoint.report.descargasPam.reduce((s, d) => s + d.capturaTon, 0);
  }, [selectedPoint]);

  return (
    <section className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
      {/* Header & Map Filter Controls */}
      <div className="px-5 py-4 border-b border-zinc-800/80 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-zinc-200" />
              <h2 className="text-base font-semibold text-white">
                Mapa Cartográfico Anual de Chile · Relieve, Regiones, Comunas y Localización Flota PAM
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Visualiza todas las posiciones PAM asociadas a cada INFODIA del año con límites regionales, 346 comunas, relieve topográfico y coordenadas geográficas. Haz clic en cualquier punto para abrir su detalle e informe completo.
            </p>
          </div>

          {/* Base Map Style Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-900/85 border border-zinc-800 rounded-lg text-xs">
            {(
              [
                ['relief_color', 'Relieve + Regiones'],
                ['topo', 'Topográfico'],
                ['satellite', 'Satelital'],
                ['vector', 'Vectorial'],
              ] as Array<[BaseMapMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBaseMode(mode)}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  baseMode === mode
                    ? 'bg-zinc-700 text-white font-medium'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Filters + Layer Toggles + Zone Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filtrar año del mapa"
              value={mapYear}
              onChange={(e) => {
                const v = e.target.value;
                setMapYear(v === 'all' ? 'all' : Number(v));
              }}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100"
            >
              <option value="all">Todos los años</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar mes del mapa"
              value={mapMonth}
              onChange={(e) => {
                const v = e.target.value;
                setMapMonth(v === 'all' ? 'all' : Number(v));
              }}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100"
            >
              <option value="all">Todos los meses</option>
              {MONTH_NAMES_ES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar nave PAM"
              value={pamFilter}
              onChange={(e) => setPamFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100"
            >
              <option value="all">Todas las naves PAM ({allPamNames.length})</option>
              {allPamNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar comuna, QTH, folio..."
                className="pl-8 pr-2.5 py-1.5 w-44 sm:w-52 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <span className="text-zinc-400 tabular-nums font-mono px-1">
              {pamPoints.length} {pamPoints.length === 1 ? 'posición' : 'posiciones'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowRegions((v) => !v)}
              className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                showRegions
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Regiones (16)
            </button>
            <button
              type="button"
              onClick={() => setShowComunas((v) => !v)}
              className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                showComunas
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {comunasLoading ? 'Cargando comunas...' : 'Comunas (346)'}
            </button>
            <button
              type="button"
              onClick={() => setShowGraticule((v) => !v)}
              className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                showGraticule
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Coordenadas
            </button>
            <button
              type="button"
              onClick={() => setShowTrajectories((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                showTrajectories
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Route className="w-3 h-3" />
              Recorridos
            </button>
          </div>
        </div>

        {/* Geographic Zone Quick Zoom Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-zinc-800/70">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-400 mr-1">Encuadre rápido:</span>
            {(
              [
                ['chile', 'Todo Chile'],
                ['norte', 'Zona Norte'],
                ['centrosur', 'Centro-Sur'],
                ['biobio', 'Biobío / Arauco'],
                ['loslagos', 'Los Lagos / Chiloé'],
                ['fleet', 'Ajustar a Flota PAM'],
              ] as Array<[ZonePreset, string]>
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyZonePreset(preset)}
                className="px-2 py-0.5 rounded bg-zinc-900/80 border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-600 transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {allPamNames.map((pam) => {
              const p = getPamChartPalette(pam);
              return (
                <button
                  key={pam}
                  type="button"
                  onClick={() => setPamFilter((prev) => (prev === pam ? 'all' : pam))}
                  className={`inline-flex items-center gap-1.5 text-[11px] transition-opacity cursor-pointer ${
                    pamFilter !== 'all' && pamFilter !== pam
                      ? 'opacity-40 hover:opacity-80'
                      : 'opacity-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-black/60"
                    style={{ backgroundColor: p.topColor }}
                  />
                  <span className="text-zinc-200 font-medium">{pam}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Chile Map (Left) + Selected INFODIA Full Detail Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-zinc-800/80">
        {/* Leaflet Map Container */}
        <div
          className={`${
            isExpanded ? 'lg:col-span-12' : 'lg:col-span-7'
          } relative bg-[#06182c] border-b lg:border-b-0 lg:border-r border-zinc-800/80`}
        >
          <div
            ref={mapContainerRef}
            className={`w-full z-0 bg-[#06182c] ${
              isExpanded ? 'h-[980px]' : 'h-[680px] sm:h-[820px] lg:h-[940px]'
            }`}
          />

          {/* Top-Right Expand Button */}
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Vista dividida con panel lateral' : 'Ampliar mapa al ancho completo'}
            className="absolute top-3 right-3 z-[460] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-950/88 backdrop-blur-sm border border-zinc-700/80 text-xs text-zinc-100 hover:bg-zinc-900 shadow-lg cursor-pointer"
          >
            {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {isExpanded ? 'Vista dividida' : 'Ampliar mapa'}
          </button>

          {/* Bottom-Left Live Cursor Coordinates & Hovered Comuna HUD */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-[460] max-w-[calc(100%-120px)] bg-zinc-950/88 backdrop-blur-sm border border-zinc-700/80 rounded-lg px-3 py-2 text-[11px] shadow-lg space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums text-zinc-200">
              <span>
                {cursorCoords
                  ? `Lat ${formatDms(cursorCoords.lat, 'N', 'S')} (${cursorCoords.lat.toFixed(4)}°) · Lon ${formatDms(
                      cursorCoords.lon,
                      'E',
                      'W'
                    )} (${cursorCoords.lon.toFixed(4)}°)`
                  : 'Mueve el cursor sobre el mapa para leer coordenadas'}
              </span>
              <span className="text-zinc-400">Zoom {zoomLevel}</span>
            </div>
            {hoveredComuna && (
              <div className="text-zinc-300 truncate">
                <strong className="text-amber-300">{hoveredComuna.n}</strong> · Prov.{' '}
                {hoveredComuna.p} · {hoveredComuna.rn}
              </div>
            )}
          </div>
        </div>

        {/* Selected INFODIA & PAM Detail Drawer */}
        <div
          className={`${
            isExpanded ? 'lg:col-span-12 border-t border-zinc-800/80' : 'lg:col-span-5 lg:max-h-[940px] lg:overflow-y-auto'
          } bg-black/55 p-4 sm:p-5 flex flex-col justify-between gap-4`}
        >
          {selectedPoint ? (
            <div className="space-y-4">
              {/* Multi-date selector if multiple INFODIA records share this coordinate */}
              {sameSpotPoints.length > 1 && (
                <div className="pb-3 border-b border-zinc-800/80">
                  <div className="text-[11px] text-zinc-400 mb-1.5">
                    {sameSpotPoints.length} registros INFODIA en esta ubicación ({selectedPoint.geo.sector}):
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                    {sameSpotPoints.slice(0, 24).map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setSelectedPointId(sp.id)}
                        className={`px-2 py-1 rounded text-[11px] font-mono transition-colors cursor-pointer ${
                          sp.id === selectedPoint.id
                            ? 'bg-zinc-200 text-zinc-950 font-semibold'
                            : 'bg-zinc-900/90 border border-zinc-800 text-zinc-300 hover:border-zinc-600'
                        }`}
                      >
                        {sp.report.reportDate} · {sp.vessel.pam.replace('PAM ', '')}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Selected INFODIA Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span className="font-mono font-semibold text-zinc-200">
                      {selectedPoint.folioLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{selectedPoint.report.sourceFormat}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[190px]">{selectedPoint.report.sourceFileName}</span>
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-white">
                    INFODIA {formatDateEs(selectedPoint.report.reportDate)}
                  </h3>
                </div>

                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wide ${getPamBadgeClasses(
                    selectedPoint.vessel.pam
                  )}`}
                >
                  {selectedPoint.vessel.pam}
                </span>
              </div>

              {/* Action Buttons to Open Full Report / PDF */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFullSheetReport(selectedPoint.report)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-200 text-zinc-950 text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Ver Informe Completo
                </button>
                <button
                  type="button"
                  onClick={() => setPdfModalReport(selectedPoint.report)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-400" />
                  Ver PDF INFODIA
                </button>
                {onSelectReport && (
                  <button
                    type="button"
                    onClick={() => onSelectReport(selectedPoint.report.reportId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ir a Vista Diaria
                  </button>
                )}
              </div>

              {/* Sub-tabs inside Detail Panel */}
              <div className="flex items-center gap-1 p-1 bg-zinc-900/80 border border-zinc-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setDetailTab('summary')}
                  className={`flex-1 py-1.5 px-3 rounded-md font-medium transition-colors cursor-pointer ${
                    detailTab === 'summary'
                      ? 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Localización y Resumen Operativo
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('fleet')}
                  className={`flex-1 py-1.5 px-3 rounded-md font-medium transition-colors cursor-pointer ${
                    detailTab === 'fleet'
                      ? 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Flota PAM, Descargas y Cuotas
                </button>
              </div>

              {detailTab === 'summary' ? (
                <div className="space-y-3 text-xs">
                  {/* Coordinates & Administrative Location */}
                  <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 font-medium">Coordenadas y Sector PAM</span>
                      <button
                        type="button"
                        onClick={() => handleInspectPoint(selectedPoint)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                      >
                        <LocateFixed className="w-3 h-3" />
                        Centrar
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-[11px] text-zinc-400 block">QTH / Latitud</span>
                        <span className="font-mono font-semibold text-white">
                          {selectedPoint.geo.rawQth} · {selectedPoint.geo.latDms}
                        </span>
                        <span className="block font-mono text-[10.5px] text-zinc-400">
                          {selectedPoint.geo.latDecimalText}°
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-zinc-400 block">Longitud</span>
                        <span className="font-mono font-semibold text-white">
                          {selectedPoint.geo.lonDms}
                        </span>
                        <span className="block font-mono text-[10.5px] text-zinc-400">
                          {selectedPoint.geo.lonDecimalText}°
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-zinc-800/80 space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-400 flex items-center gap-1">
                          <Navigation className="w-3 h-3" /> Distancia costa:
                        </span>
                        <span className="font-mono font-semibold text-white">
                          {selectedPoint.geo.status === 'port'
                            ? 'En puerto (0 mn)'
                            : selectedPoint.geo.distanceNm !== null
                            ? `${selectedPoint.geo.distanceNm.toFixed(1)} mn (${(
                                selectedPoint.geo.distanceNm * 1.852
                              ).toFixed(1)} km)`
                            : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-400">Sector:</span>
                        <span className="text-white text-right">{selectedPoint.geo.sector}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-400">Comuna / Región:</span>
                        <span className="text-zinc-200 text-right">
                          {selectedPoint.geo.comuna} · {selectedPoint.geo.region}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-400">Patrón / ETD:</span>
                        <span className="text-zinc-200 text-right">
                          {selectedPoint.vessel.patron || '—'} · {selectedPoint.vessel.etd || '—'}
                        </span>
                      </div>
                      <div className="pt-1 border-t border-zinc-800/60">
                        <span className="text-zinc-400">Condición: </span>
                        <span className="text-zinc-100">{selectedPoint.vessel.condicion || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Operational Snapshot of that INFODIA */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg p-3">
                      <span className="text-[11px] text-zinc-400 block">Total Mes (INFODIA)</span>
                      <span className="font-oswald text-xl font-semibold text-white">
                        {formatTon(selectedPoint.report.summary.totalGeneralMes, 1)} t
                      </span>
                      <span className="block text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                        Ind. {formatTon(selectedPoint.report.summary.totalIndustrialMes, 1)} · Art.{' '}
                        {formatTon(selectedPoint.report.summary.totalArtesanalMes, 1)}
                      </span>
                    </div>
                    <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg p-3">
                      <span className="text-[11px] text-zinc-400 block">Acumulado Anual a Fecha</span>
                      <span className="font-oswald text-xl font-semibold text-white">
                        {formatTon(selectedPoint.report.summary.totalGeneralAnual, 1)} t
                      </span>
                      <span className="block text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                        Cuota Ind. {formatPct(selectedPoint.report.summary.avanceCuotaIndustrialPct, 1)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg p-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <span className="text-[10.5px] text-zinc-400 block">Harina Mes / Año</span>
                      <span className="font-mono font-semibold text-white">
                        {formatInt(selectedPoint.report.summary.harinaTonMes)} /{' '}
                        {formatInt(selectedPoint.report.summary.harinaTonAno)} t
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-zinc-400 block">Aceite Mes / Año</span>
                      <span className="font-mono font-semibold text-white">
                        {formatInt(selectedPoint.report.summary.aceiteTonMes)} /{' '}
                        {formatInt(selectedPoint.report.summary.aceiteTonAno)} t
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-zinc-400 block">Congelado Mes / Año</span>
                      <span className="font-mono font-semibold text-white">
                        {formatTon(selectedPoint.report.summary.congeladoMes, 0)} /{' '}
                        {formatTon(selectedPoint.report.summary.congeladoAnual, 0)} t
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs max-h-[380px] overflow-y-auto pr-1">
                  {/* All 4 PAM Vessels on this INFODIA */}
                  <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-zinc-800/80 font-medium text-zinc-200 flex items-center justify-between">
                      <span>Flota PAM en INFODIA ({selectedPoint.report.pamFleet.length} naves)</span>
                      <span className="text-[11px] text-zinc-400">
                        Descargas: {formatTon(selectedDayLandingsTotal, 1)} t
                      </span>
                    </div>
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-zinc-800/80 text-zinc-400">
                          <th className="py-1.5 px-2.5">PAM</th>
                          <th className="py-1.5 px-2">QTH</th>
                          <th className="py-1.5 px-2">Condición</th>
                          <th className="py-1.5 px-2.5 text-right">Anual</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {selectedPoint.report.pamFleet.map((v, idx) => {
                          const canonicalName = normalizePamCanonicalName(v.pam);
                          const normalizedQth = normalizePamQthCode(v.qth, v.condicion);
                          return (
                            <tr
                              key={`${canonicalName}_${idx}`}
                              onClick={() => {
                                const match = pointsNewestFirst.find(
                                  (p) =>
                                    p.report.reportId === selectedPoint.report.reportId &&
                                    p.vessel.pam === canonicalName
                                );
                                if (match) handleInspectPoint(match);
                              }}
                              className={`cursor-pointer transition-colors ${
                                canonicalName === selectedPoint.vessel.pam
                                  ? 'bg-zinc-800/70'
                                  : 'hover:bg-zinc-900'
                              }`}
                            >
                              <td className="py-1.5 px-2.5 font-semibold text-white whitespace-nowrap">
                                {canonicalName}
                              </td>
                              <td className="py-1.5 px-2 font-mono text-zinc-300 whitespace-nowrap">
                                {normalizedQth || '—'}
                              </td>
                              <td className="py-1.5 px-2 text-zinc-300 max-w-[140px] truncate">
                                {v.condicion || '—'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono text-zinc-200 whitespace-nowrap">
                                {formatTon(v.totalAnual, 0)} t
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Descargas PAM registered in that INFODIA */}
                  <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-zinc-800/80 font-medium text-zinc-200">
                      Descargas PAM ({selectedPoint.report.descargasPam.length})
                    </div>
                    {selectedPoint.report.descargasPam.length === 0 ? (
                      <div className="p-3 text-zinc-400">Sin descargas PAM registradas en este reporte.</div>
                    ) : (
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-zinc-800/80 text-zinc-400">
                            <th className="py-1.5 px-2.5">Nave</th>
                            <th className="py-1.5 px-2">Fecha</th>
                            <th className="py-1.5 px-2 text-right">Captura</th>
                            <th className="py-1.5 px-2.5 text-right">Congelado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/70">
                          {selectedPoint.report.descargasPam.slice(0, 8).map((d, idx) => (
                            <tr key={`${d.barco}_${idx}`}>
                              <td className="py-1.5 px-2.5 text-white font-medium">
                                {normalizePamCanonicalName(d.barco)}
                              </td>
                              <td className="py-1.5 px-2 font-mono text-zinc-300">
                                {d.fecha} {d.hora}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono text-white">
                                {formatTon(d.capturaTon, 1)} t
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono text-zinc-300">
                                {formatTon(d.congelado, 1)} t
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Cuotas Balances */}
                  <div className="bg-zinc-900/75 border border-zinc-800/80 rounded-lg p-3 space-y-1">
                    <div className="font-medium text-zinc-200 mb-1">Saldos de Cuotas a la Fecha</div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Por pescar Jurel:</span>
                      <span className="font-mono font-semibold text-white">
                        {formatTon(selectedPoint.report.cuotas.porPescarJurel, 1)} t
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Por pescar Anchoveta / Sardina:</span>
                      <span className="font-mono font-semibold text-white">
                        {formatTon(selectedPoint.report.cuotas.porPescarAs, 1)} t
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Por pescar Artesanal:</span>
                      <span className="font-mono font-semibold text-white">
                        {formatTon(selectedPoint.report.cuotas.porPescarArtesanal, 1)} t
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 text-xs text-zinc-400">
              <Ship className="w-7 h-7 text-zinc-500 mb-2" />
              <p className="text-sm font-medium text-zinc-200">
                Sin posiciones PAM geolocalizadas para este filtro
              </p>
              <p className="mt-1 max-w-xs">
                Cambia el filtro de año, mes o nave para visualizar los registros QTH en el mapa de Chile.
              </p>
            </div>
          )}

          {/* Bottom Summary Footer inside Detail Panel */}
          <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              16 Regiones · 346 Comunas · Relieve topográfico
            </span>
            <span className="font-mono tabular-nums text-zinc-300">
              {mapYear === 'all' ? 'Histórico completo' : `Año ${mapYear}`}
            </span>
          </div>
        </div>
      </div>

      {/* Chronological Annual PAM Locations Index Table */}
      <div className="px-5 py-3.5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            Registro Anual de Posiciones PAM y Comunas por INFODIA ({pointsNewestFirst.length})
          </h3>
          <p className="text-xs text-zinc-400">
            Haz clic en cualquier fila para centrar el mapa en sus coordenadas e inspeccionar el informe INFODIA correspondiente
          </p>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-zinc-900/95 backdrop-blur-sm border-b border-zinc-800 text-zinc-300">
            <tr>
              <th className="py-2.5 px-3 font-medium">Fecha INFODIA</th>
              <th className="py-2.5 px-3 font-medium">Folio</th>
              <th className="py-2.5 px-3 font-medium">PAM</th>
              <th className="py-2.5 px-3 font-medium">QTH</th>
              <th className="py-2.5 px-3 font-medium">Coordenadas</th>
              <th className="py-2.5 px-3 font-medium text-right">Dist. Costa</th>
              <th className="py-2.5 px-3 font-medium">Comuna</th>
              <th className="py-2.5 px-3 font-medium">Región</th>
              <th className="py-2.5 px-3 font-medium">Condición</th>
              <th className="py-2.5 px-3 font-medium text-right">Informe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {pointsNewestFirst.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 px-4 text-center text-zinc-400">
                  No hay coordenadas PAM registradas para los filtros seleccionados.
                </td>
              </tr>
            ) : (
              pointsNewestFirst.map((pt) => {
                const isSelected = selectedPoint?.id === pt.id;
                return (
                  <tr
                    key={pt.id}
                    onClick={() => handleInspectPoint(pt)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-zinc-800/75' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    <td className="py-2 px-3 font-mono text-white whitespace-nowrap">
                      {pt.report.reportDate}
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-300 whitespace-nowrap">
                      {pt.folioCode}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center min-w-[96px] px-2 py-0.5 rounded text-[11px] font-bold uppercase ${getPamBadgeClasses(
                          pt.vessel.pam
                        )}`}
                      >
                        {pt.vessel.pam}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-200 whitespace-nowrap">
                      {pt.geo.rawQth}
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-300 whitespace-nowrap">
                      {pt.geo.latDms} · {pt.geo.lonDms}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-200 whitespace-nowrap">
                      {pt.geo.status === 'port' ? (
                        <span className="inline-flex items-center gap-1 text-zinc-300">
                          <Anchor className="w-3 h-3" /> Puerto
                        </span>
                      ) : pt.geo.distanceNm !== null ? (
                        `${pt.geo.distanceNm.toFixed(1)} mn`
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 px-3 text-zinc-200 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-zinc-400" />
                        {pt.geo.comuna}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-zinc-300 whitespace-nowrap">{pt.geo.region}</td>
                    <td className="py-2 px-3 text-zinc-300 max-w-[200px] truncate">
                      {pt.vessel.condicion || '—'}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPointId(pt.id);
                          setFullSheetReport(pt.report);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px] font-medium cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Ver
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Full INFODIA Corporate Report Modal */}
      <AnnualInfodiaReportModal
        open={Boolean(fullSheetReport)}
        report={fullSheetReport}
        allReports={allReports}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onOpenPdfViewer={(rep) => setPdfModalReport(rep)}
        onOpenInDashboard={onSelectReport}
        onClose={() => setFullSheetReport(null)}
      />

      {/* Full INFODIA PDF Viewer Modal */}
      <InfodiaPdfViewerModal
        open={Boolean(pdfModalReport)}
        workspaceId={workspaceId}
        report={pdfModalReport}
        allReports={allReports}
        canPrint={canPrint}
        onRecordPrint={onRecordPrint}
        onClose={() => setPdfModalReport(null)}
        onOpenInDashboard={onSelectReport}
      />
    </section>
  );
};
