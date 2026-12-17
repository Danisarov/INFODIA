import L from 'leaflet';
import { CHILE_REGIONS_GEO } from '../data/chileRegionsGeo';
import { formatDms } from './chileCoastQth';

export type BaseMapMode = 'relief_color' | 'topo' | 'satellite' | 'vector';

export interface ComunaFeatureProps {
  c: number;
  r: number;
  n: string;
  p: string;
  rn: string;
  ct: [number, number];
}

export const REGION_VIVID_COLORS: Record<number, string> = {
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

export const CHILE_FULL_BOUNDS = L.latLngBounds([-55.9, -76.5], [-17.4, -66.4]);

let cachedComunasPromise: Promise<GeoJSON.FeatureCollection<
  GeoJSON.Geometry,
  ComunaFeatureProps
> | null> | null = null;

export function fetchChileComunasGeo(): Promise<GeoJSON.FeatureCollection<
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

export function gridStepForZoom(zoom: number): number {
  if (zoom >= 11) return 0.1;
  if (zoom >= 9) return 0.25;
  if (zoom >= 8) return 0.5;
  if (zoom >= 6) return 1;
  if (zoom >= 5) return 2;
  return 5;
}

export function buildRegionsFeatureCollection(): GeoJSON.FeatureCollection<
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

export function renderBaseTileLayers(group: L.LayerGroup, baseMode: BaseMapMode): void {
  group.clearLayers();

  if (baseMode === 'relief_color') {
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
}

export function renderRegionsLayer(
  group: L.LayerGroup,
  regionsGeo: GeoJSON.FeatureCollection<
    GeoJSON.MultiPolygon,
    { codregion: number; name: string; shortName: string; fill: string; labelLatLon: [number, number] }
  >,
  showRegions: boolean,
  baseMode: BaseMapMode
): void {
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
}

export function renderComunasLayer(
  group: L.LayerGroup,
  comunasGeo: GeoJSON.FeatureCollection<GeoJSON.Geometry, ComunaFeatureProps> | null,
  showComunas: boolean,
  baseMode: BaseMapMode,
  zoomLevel: number,
  onHoverComuna: (props: ComunaFeatureProps | null) => void
): void {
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
        onHoverComuna(props);
        if ('setStyle' in featureLayer) {
          (featureLayer as L.Path).setStyle({
            fillOpacity: 0.25,
            weight: 2.0,
            color: '#FBBF24',
          });
        }
      });

      featureLayer.on('mouseout', () => {
        onHoverComuna(null);
        layer.resetStyle(featureLayer);
      });
    },
  });

  layer.addTo(group);
}

export function drawGraticuleOverlay(
  map: L.Map,
  group: L.LayerGroup,
  showGraticule: boolean,
  baseMode: BaseMapMode
): void {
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
}

export function drawRegionAndComunaLabels(
  map: L.Map,
  group: L.LayerGroup,
  showRegions: boolean,
  showComunas: boolean,
  comunasGeo: GeoJSON.FeatureCollection<GeoJSON.Geometry, ComunaFeatureProps> | null
): void {
  group.clearLayers();
  const z = map.getZoom();
  const bounds = map.getBounds();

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
}
