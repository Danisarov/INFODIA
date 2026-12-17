import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Anchor,
  Compass,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Ship,
} from 'lucide-react';
import type { InfodiaReportDoc } from '../types/infodia';
import {
  buildRegionsFeatureCollection,
  CHILE_FULL_BOUNDS,
  drawGraticuleOverlay,
  drawRegionAndComunaLabels,
  fetchChileComunasGeo,
  renderBaseTileLayers,
  renderComunasLayer,
  renderRegionsLayer,
  type BaseMapMode,
  type ComunaFeatureProps,
} from '../utils/chileCartography';
import { analyzePamQth, formatDms } from '../utils/chileCoastQth';
import { formatDateEs } from '../utils/formatters';
import {
  getPamBadgeClasses,
  getPamChartPalette,
  normalizePamCanonicalName,
} from '../utils/pamColors';

interface FleetCoastMapPanelProps {
  report: InfodiaReportDoc;
}

type ZonePreset = 'fleet' | 'chile' | 'norte' | 'centrosur' | 'biobio' | 'loslagos';

export const FleetCoastMapPanel: React.FC<FleetCoastMapPanelProps> = ({ report }) => {
  const [baseMode, setBaseMode] = useState<BaseMapMode>('relief_color');
  const [activePreset, setActivePreset] = useState<ZonePreset>('fleet');
  const [showRegions, setShowRegions] = useState<boolean>(true);
  const [showComunas, setShowComunas] = useState<boolean>(true);
  const [showGraticule, setShowGraticule] = useState<boolean>(true);
  const [showCoastLines, setShowCoastLines] = useState<boolean>(true);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [selectedPam, setSelectedPam] = useState<string>('');

  const [comunasGeo, setComunasGeo] = useState<GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    ComunaFeatureProps
  > | null>(null);
  const [comunasLoading, setComunasLoading] = useState<boolean>(true);

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [hoveredComuna, setHoveredComuna] = useState<ComunaFeatureProps | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(6);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const regionsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const comunasLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const graticuleLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const coastLinesLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersLayerGroupRef = useRef<L.LayerGroup | null>(null);

  // Load cached 346 Chilean Comunas GeoJSON
  useEffect(() => {
    let cancelled = false;
    setComunasLoading(true);
    fetchChileComunasGeo()?.then((geo) => {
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

  // Geolocate all PAM vessels for the active daily INFODIA report
  const fleetGeo = useMemo(() => {
    const items = report.pamFleet.map((v) => {
      const canonicalPam = normalizePamCanonicalName(v.pam);
      const geo = analyzePamQth(canonicalPam, v.qth, v.condicion);
      return {
        vessel: { ...v, pam: canonicalPam, qth: geo.rawQth },
        geo,
        palette: getPamChartPalette(canonicalPam),
      };
    });

    // Separate overlapping harbor pins slightly so every vessel stays distinct
    const spotGroups = new Map<string, string[]>();
    items.forEach((item) => {
      if (item.geo.lat === null || item.geo.lon === null) return;
      const key = `${item.geo.lat.toFixed(3)}_${item.geo.lon.toFixed(3)}`;
      const arr = spotGroups.get(key) || [];
      arr.push(item.vessel.pam);
      spotGroups.set(key, arr);
    });

    return items.map((item) => {
      if (item.geo.lat === null || item.geo.lon === null) {
        return { ...item, plotLat: null as number | null, plotLon: null as number | null, labelSide: 'right' as const };
      }
      const key = `${item.geo.lat.toFixed(3)}_${item.geo.lon.toFixed(3)}`;
      const group = spotGroups.get(key) || [item.vessel.pam];
      if (group.length <= 1) {
        return {
          ...item,
          plotLat: item.geo.lat,
          plotLon: item.geo.lon,
          labelSide: 'right' as const,
        };
      }
      const idx = group.indexOf(item.vessel.pam);
      const angle = (idx / group.length) * Math.PI * 2;
      const radiusDeg = 0.015;
      return {
        ...item,
        plotLat: item.geo.lat + Math.sin(angle) * radiusDeg,
        plotLon: item.geo.lon + Math.cos(angle) * radiusDeg * 1.25,
        labelSide: Math.cos(angle) < -0.1 ? ('left' as const) : ('right' as const),
      };
    });
  }, [report.pamFleet]);

  const activeSelection = useMemo(() => {
    if (fleetGeo.length === 0) return null;
    return fleetGeo.find((item) => item.vessel.pam === selectedPam) || fleetGeo[0];
  }, [fleetGeo, selectedPam]);

  const reportGeoSignature = useMemo(() => {
    const qthSig = report.pamFleet.map((v) => `${v.pam}:${v.qth}:${v.condicion}`).join('|');
    return `${report.reportId || ''}__${report.reportDate}__${qthSig}`;
  }, [report.reportId, report.reportDate, report.pamFleet]);

  const computeFleetBounds = useCallback((): L.LatLngBounds => {
    const pts: Array<[number, number]> = [];
    fleetGeo.forEach((item) => {
      if (item.plotLat !== null && item.plotLon !== null) {
        pts.push([item.plotLat, item.plotLon]);
      }
      if (item.geo.nearestCoastPoint) {
        pts.push([item.geo.nearestCoastPoint.lat, item.geo.nearestCoastPoint.lon]);
      }
    });
    if (pts.length === 0) {
      return L.latLngBounds([-38.5, -74.8], [-35.8, -72.0]);
    }
    return L.latLngBounds(pts).pad(0.28);
  }, [fleetGeo]);

  const applyZonePreset = useCallback(
    (preset: ZonePreset, animate = true) => {
      const map = mapInstanceRef.current;
      setActivePreset(preset);
      if (!map) return;

      if (preset === 'fleet') {
        map.fitBounds(computeFleetBounds(), { padding: [32, 32], maxZoom: 8.5, animate });
        return;
      }
      if (preset === 'chile') {
        map.fitBounds(CHILE_FULL_BOUNDS, { padding: [14, 14], animate });
        return;
      }
      if (preset === 'norte') {
        map.fitBounds(
          [
            [-29.5, -72.8],
            [-17.4, -67.5],
          ],
          { padding: [16, 16], animate }
        );
        return;
      }
      if (preset === 'centrosur') {
        map.fitBounds(
          [
            [-40.8, -76.2],
            [-32.5, -69.8],
          ],
          { padding: [16, 16], animate }
        );
        return;
      }
      if (preset === 'biobio') {
        map.fitBounds(
          [
            [-38.6, -74.9],
            [-36.0, -71.3],
          ],
          { padding: [16, 16], animate }
        );
        return;
      }
      if (preset === 'loslagos') {
        map.fitBounds(
          [
            [-44.2, -75.2],
            [-40.4, -71.6],
          ],
          { padding: [16, 16], animate }
        );
      }
    },
    [computeFleetBounds]
  );

  // Initialize Leaflet Map Instance once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: [-37.0, -73.2],
      zoom: 6.5,
      minZoom: 3,
      maxZoom: 14,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      zoomControl: false,
      attributionControl: false,
      worldCopyJump: false,
      preferCanvas: true,
    });

    map.createPane('regionsPane').style.zIndex = '320';
    map.createPane('comunasPane').style.zIndex = '340';
    map.createPane('graticulePane').style.zIndex = '360';
    map.createPane('labelsPane').style.zIndex = '380';
    map.createPane('coastLinesPane').style.zIndex = '410';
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
    coastLinesLayerGroupRef.current = L.layerGroup().addTo(map);
    markersLayerGroupRef.current = L.layerGroup().addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomright', metric: true, imperial: false }).addTo(map);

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
        map.fitBounds(computeFleetBounds(), { padding: [32, 32], maxZoom: 8.5, animate: false });
        setZoomLevel(map.getZoom());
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
  }, [computeFleetBounds]);

  // Re-fit bounds to the fleet whenever the selected daily INFODIA changes
  useEffect(() => {
    setSelectedPam('');
    setActivePreset('fleet');
    const map = mapInstanceRef.current;
    if (!map) return;
    map.fitBounds(computeFleetBounds(), { padding: [32, 32], maxZoom: 8.5, animate: true });
  }, [reportGeoSignature, computeFleetBounds]);

  // Re-invalidate size when expanded/collapsed
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = window.setTimeout(() => {
      map.invalidateSize({ pan: false });
    }, 120);
    return () => window.clearTimeout(t);
  }, [isExpanded]);

  // Update Base Relief / Tile Layers
  useEffect(() => {
    const group = tileLayerGroupRef.current;
    if (!group) return;
    renderBaseTileLayers(group, baseMode);
  }, [baseMode]);

  // Update Colored Regional Polygons & Boundaries
  useEffect(() => {
    const group = regionsLayerGroupRef.current;
    if (!group) return;
    renderRegionsLayer(group, regionsGeo, showRegions, baseMode);
  }, [regionsGeo, showRegions, baseMode]);

  // Update All 346 Chilean Comunas Layer
  useEffect(() => {
    const group = comunasLayerGroupRef.current;
    if (!group) return;
    renderComunasLayer(group, comunasGeo, showComunas, baseMode, zoomLevel, setHoveredComuna);
  }, [comunasGeo, showComunas, baseMode, zoomLevel]);

  // Update Dynamic Geographic Coordinates Graticule
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = graticuleLayerGroupRef.current;
    if (!map || !group) return;

    const redrawGraticule = () => {
      drawGraticuleOverlay(map, group, showGraticule, baseMode);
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
      drawRegionAndComunaLabels(map, group, showRegions, showComunas, comunasGeo);
    };

    redrawLabels();
    map.on('moveend zoomend', redrawLabels);
    return () => {
      map.off('moveend zoomend', redrawLabels);
    };
  }, [showRegions, showComunas, comunasGeo]);

  // Render Daily PAM Vessels + Offshore Coast Distance Lines
  useEffect(() => {
    const linesGroup = coastLinesLayerGroupRef.current;
    const markersGroup = markersLayerGroupRef.current;
    if (!linesGroup || !markersGroup) return;

    linesGroup.clearLayers();
    markersGroup.clearLayers();

    fleetGeo.forEach((item) => {
      if (item.plotLat === null || item.plotLon === null) return;
      const isSelected = activeSelection?.vessel.pam === item.vessel.pam;

      // Dashed line from vessel to nearest coast point
      if (
        showCoastLines &&
        item.geo.status === 'coords' &&
        item.geo.nearestCoastPoint &&
        item.geo.distanceNm !== null &&
        item.geo.distanceNm > 0.3
      ) {
        const coastPt: [number, number] = [
          item.geo.nearestCoastPoint.lat,
          item.geo.nearestCoastPoint.lon,
        ];
        L.polyline([[item.plotLat, item.plotLon], coastPt], {
          pane: 'coastLinesPane',
          color: item.palette.topColor,
          weight: isSelected ? 2.2 : 1.5,
          opacity: isSelected ? 0.95 : 0.72,
          dashArray: '5 4',
          interactive: false,
        }).addTo(linesGroup);

        L.circleMarker(coastPt, {
          pane: 'coastLinesPane',
          radius: 3,
          color: '#09090B',
          weight: 1,
          fillColor: item.palette.topColor,
          fillOpacity: 0.9,
          interactive: false,
        }).addTo(linesGroup);

        if (isSelected) {
          const midLat = (item.plotLat + coastPt[0]) / 2;
          const midLon = (item.plotLon + coastPt[1]) / 2;
          L.marker([midLat, midLon], {
            pane: 'coastLinesPane',
            interactive: false,
            icon: L.divIcon({
              className: '',
              iconSize: [58, 18],
              iconAnchor: [29, 9],
              html: `<div class="px-1.5 py-0.5 rounded bg-zinc-950/92 text-center text-[10px] font-mono font-semibold text-white whitespace-nowrap shadow-md" style="border: 1px solid ${item.palette.topColor};">${item.geo.distanceNm.toFixed(1)} mn</div>`,
            }),
          }).addTo(linesGroup);
        }
      }

      // Selection pulse halo
      if (isSelected) {
        L.circleMarker([item.plotLat, item.plotLon], {
          pane: 'markersPane',
          radius: 13,
          color: '#FFFFFF',
          weight: 2.2,
          fillColor: item.palette.topColor,
          fillOpacity: 0.28,
          interactive: false,
        }).addTo(markersGroup);
      }

      const circle = L.circleMarker([item.plotLat, item.plotLon], {
        pane: 'markersPane',
        radius: isSelected ? 7.5 : 6.2,
        color: isSelected ? '#FFFFFF' : '#09090B',
        weight: isSelected ? 2.4 : 1.8,
        fillColor: item.palette.topColor,
        fillOpacity: 0.98,
      });

      const distText =
        item.geo.status === 'port'
          ? 'En puerto'
          : item.geo.distanceNm !== null
          ? `${item.geo.distanceNm.toFixed(1)} mn de la costa`
          : 'Sin distancia';

      circle.bindTooltip(
        `<div class="text-xs leading-snug">
          <div class="font-bold text-white">${item.vessel.pam}</div>
          <div class="text-[11px] font-mono text-zinc-300">QTH ${item.geo.rawQth} · ${item.geo.latDms} · ${item.geo.lonDms}</div>
          <div class="text-[11px] text-zinc-300">${distText} · ${item.geo.comuna}</div>
          <div class="text-[10.5px] text-zinc-400 mt-0.5">${item.vessel.condicion || 'Sin condición'}</div>
        </div>`,
        {
          direction: 'top',
          offset: [0, -8],
          opacity: 0.98,
          className: '!bg-zinc-950/95 !border !border-zinc-700 !rounded-lg !px-2.5 !py-1.5 !shadow-xl',
        }
      );

      circle.on('click', () => {
        setSelectedPam(item.vessel.pam);
      });

      circle.addTo(markersGroup);

      // Compact permanent label tag beside each of the 4 daily PAM ships
      const shortDist =
        item.geo.status === 'port'
          ? 'Puerto'
          : item.geo.distanceNm !== null
          ? `${item.geo.distanceNm.toFixed(1)} mn`
          : '';
      const labelHtml = `<div class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950/90 text-[10px] font-bold text-white whitespace-nowrap shadow-md cursor-pointer" style="border: 1px solid ${item.palette.topColor};"><span>${item.vessel.pam}</span>${shortDist ? `<span class="font-mono font-normal text-zinc-300">· ${shortDist}</span>` : ''}</div>`;

      const labelMarker = L.marker([item.plotLat, item.plotLon], {
        pane: 'markersPane',
        icon: L.divIcon({
          className: '',
          iconSize: [140, 18],
          iconAnchor: item.labelSide === 'left' ? [148, 9] : [-10, 9],
          html: labelHtml,
        }),
      });
      labelMarker.on('click', () => {
        setSelectedPam(item.vessel.pam);
      });
      labelMarker.addTo(markersGroup);
    });
  }, [fleetGeo, activeSelection, showCoastLines]);

  const focusOnVessel = useCallback((pamName: string, lat: number | null, lon: number | null) => {
    setSelectedPam(pamName);
    const map = mapInstanceRef.current;
    if (map && lat !== null && lon !== null) {
      map.flyTo([lat, lon], Math.max(map.getZoom(), 8.5), { duration: 0.65 });
    }
  }, []);

  return (
    <div className="bg-zinc-950/72 backdrop-blur-md border border-zinc-800/80 rounded-xl overflow-hidden">
      {/* Header & Cartographic Controls */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-800/80 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-zinc-200" />
              <h2 className="text-base font-semibold text-white">
                Mapa Cartográfico Diario Flota PAM · Borde Costero Chile ({formatDateEs(report.reportDate)})
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Relieve topográfico, 16 regiones, 346 comunas, coordenadas QTH y distancia en millas náuticas a la costa.
            </p>
          </div>

          {/* Base Map Mode Selector */}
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

        {/* Zone Presets + Layer Toggles + Daily Vessel Quick Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-zinc-800/70 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-zinc-400 mr-0.5">Encuadre rápido:</span>
            {(
              [
                ['fleet', 'Zona Flota'],
                ['chile', 'Todo Chile'],
                ['norte', 'Zona Norte'],
                ['centrosur', 'Centro-Sur'],
                ['biobio', 'Biobío / Arauco'],
                ['loslagos', 'Los Lagos / Chiloé'],
              ] as Array<[ZonePreset, string]>
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyZonePreset(preset)}
                className={`px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                  activePreset === preset
                    ? 'bg-zinc-700 border-zinc-500 text-white font-medium'
                    : 'bg-zinc-900/80 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRegions((v) => !v)}
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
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
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                showGraticule
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Coordenadas
            </button>
            <button
              type="button"
              onClick={() => setShowCoastLines((v) => !v)}
              className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                showCoastLines
                  ? 'bg-zinc-800 border-zinc-500 text-white'
                  : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Distancia costa
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Leaflet Cartographic Map (Left) + Daily QTH Detail Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-zinc-800/80">
        <div
          className={`${
            isExpanded ? 'lg:col-span-12' : 'lg:col-span-7'
          } relative bg-[#06182c] border-b lg:border-b-0 lg:border-r border-zinc-800/80`}
        >
          <div
            ref={mapContainerRef}
            className={`w-full z-0 bg-[#06182c] ${
              isExpanded ? 'h-[780px]' : 'h-[480px] sm:h-[580px] lg:h-[640px]'
            }`}
          />

          {/* Top-Right Expand Toggle */}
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

        {/* Selected Vessel Detail Panel */}
        <div
          className={`${
            isExpanded ? 'lg:col-span-12 border-t border-zinc-800/80' : 'lg:col-span-5'
          } bg-black/55 p-4 sm:p-5 flex flex-col justify-between gap-3`}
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
                        focusOnVessel(
                          activeSelection.vessel.pam,
                          activeSelection.plotLat,
                          activeSelection.plotLon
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

          {/* Quick Vessel Selector + Cartographic Legend */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
            {fleetGeo.length > 0 && (
              <div>
                <span className="text-[11px] text-zinc-400 block mb-1.5">
                  Seleccionar nave para inspeccionar:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {fleetGeo.map((item) => {
                    const active = activeSelection?.vessel.pam === item.vessel.pam;
                    return (
                      <button
                        key={item.vessel.pam}
                        type="button"
                        onClick={() =>
                          focusOnVessel(item.vessel.pam, item.plotLat, item.plotLon)
                        }
                        className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition-all cursor-pointer ${getPamBadgeClasses(item.vessel.pam)} ${
                          active ? 'ring-1 ring-white' : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        {item.vessel.pam}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                16 Regiones · 346 Comunas · Relieve topográfico
              </span>
              <span className="font-mono text-zinc-300">{report.reportDate}</span>
            </div>
          </div>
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
              fleetGeo.map((item, idx) => {
                const { vessel, geo } = item;
                const isSelected = activeSelection?.vessel.pam === vessel.pam;
                return (
                  <tr
                    key={`${vessel.pam}_${idx}`}
                    onClick={() => focusOnVessel(vessel.pam, item.plotLat, item.plotLon)}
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
