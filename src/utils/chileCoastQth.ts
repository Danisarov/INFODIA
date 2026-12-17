export interface LatLon {
  lat: number;
  lon: number;
}

export interface CoastalLandmark {
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  comuna: string;
  region: string;
  isPort?: boolean;
  priority?: number;
}

export interface QthAnalysisResult {
  pam: string;
  rawQth: string;
  status: 'coords' | 'port' | 'unknown';
  lat: number | null;
  lon: number | null;
  latDms: string;
  lonDms: string;
  latDecimalText: string;
  lonDecimalText: string;
  distanceNm: number | null;
  nearestCoastPoint: LatLon | null;
  nearestLandmark: CoastalLandmark | null;
  islandReference: string | null;
  sector: string;
  comuna: string;
  region: string;
}

const EARTH_RADIUS_NM = 3440.065; // Earth mean radius in international nautical miles (1 mn = 1.852 km)

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineNm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes closest point on segment AB to point P using local equirectangular projection,
 * then returns exact Haversine distance in nautical miles.
 */
function closestPointOnSegmentNm(p: LatLon, a: LatLon, b: LatLon): { point: LatLon; distanceNm: number } {
  const cosLat = Math.cos(toRad((a.lat + b.lat + p.lat) / 3));
  const ax = a.lon * cosLat;
  const ay = a.lat;
  const bx = b.lon * cosLat;
  const by = b.lat;
  const px = p.lon * cosLat;
  const py = p.lat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
  }

  const closest: LatLon = {
    lat: a.lat + t * (b.lat - a.lat),
    lon: a.lon + t * (b.lon - a.lon),
  };

  return {
    point: closest,
    distanceNm: haversineNm(p, closest),
  };
}

export function cardinalDirectionEs(from: LatLon, to: LatLon): string {
  const cosLat = Math.cos(toRad((from.lat + to.lat) / 2));
  const dLon = (to.lon - from.lon) * cosLat; // East positive
  const dLat = to.lat - from.lat; // North positive
  const angle = (Math.atan2(dLon, dLat) * 180) / Math.PI; // 0 = N, 90 = E, -90 = W, 180 = S
  const norm = (angle + 360) % 360;

  if (norm >= 337.5 || norm < 22.5) return 'al Norte de';
  if (norm < 67.5) return 'al Noreste de';
  if (norm < 112.5) return 'al Este de';
  if (norm < 157.5) return 'al Sureste de';
  if (norm < 202.5) return 'al Sur de';
  if (norm < 247.5) return 'al Suroeste de';
  if (norm < 292.5) return 'al Oeste de';
  return 'al Noroeste de';
}

export function formatDms(decimal: number, posHem: string, negHem: string): string {
  const hem = decimal >= 0 ? posHem : negHem;
  const abs = Math.abs(decimal);
  let deg = Math.floor(abs);
  let min = Math.round((abs - deg) * 60);
  if (min === 60) {
    deg += 1;
    min = 0;
  }
  return `${deg}° ${String(min).padStart(2, '0')}' ${hem}`;
}

/**
 * Continental Chilean coastline polyline from North (Arica) to South (Patagonia/Magallanes),
 * with dense resolution along Central-South Chile (Valparaíso -> Biobío -> Los Lagos).
 */
export const CHILE_COASTLINE_POINTS: LatLon[] = [
  { lat: -18.35, lon: -70.38 }, // Concordia / Arica N
  { lat: -18.48, lon: -70.33 }, // Arica
  { lat: -19.16, lon: -70.28 }, // Camarones
  { lat: -19.59, lon: -70.22 }, // Pisagua
  { lat: -20.21, lon: -70.15 }, // Iquique
  { lat: -21.42, lon: -70.07 }, // Río Loa
  { lat: -22.09, lon: -70.20 }, // Tocopilla
  { lat: -23.10, lon: -70.45 }, // Mejillones
  { lat: -23.51, lon: -70.61 }, // Punta Tetas
  { lat: -23.65, lon: -70.41 }, // Antofagasta
  { lat: -24.65, lon: -70.56 }, // Paposo
  { lat: -25.41, lon: -70.49 }, // Taltal
  { lat: -26.35, lon: -70.63 }, // Chañaral
  { lat: -27.07, lon: -70.84 }, // Caldera
  { lat: -27.95, lon: -71.15 }, // Huasco N
  { lat: -28.46, lon: -71.22 }, // Huasco
  { lat: -29.26, lon: -71.49 }, // Punta Choros
  { lat: -29.95, lon: -71.35 }, // Coquimbo
  { lat: -30.67, lon: -71.70 }, // Punta Lengua de Vaca / Talinay
  { lat: -31.91, lon: -71.52 }, // Los Vilos
  { lat: -32.45, lon: -71.45 }, // Papudo
  { lat: -32.78, lon: -71.53 }, // Quintero
  { lat: -32.95, lon: -71.55 }, // Concón
  { lat: -33.03, lon: -71.64 }, // Valparaíso / Punta Ángeles
  { lat: -33.36, lon: -71.67 }, // Algarrobo
  { lat: -33.59, lon: -71.62 }, // San Antonio
  { lat: -33.91, lon: -71.84 }, // Navidad / Matanzas
  { lat: -34.11, lon: -71.95 }, // Topocalma
  { lat: -34.39, lon: -72.01 }, // Pichilemu
  { lat: -34.77, lon: -72.07 }, // Bucalemu
  { lat: -34.97, lon: -72.18 }, // Llico / Vichuquén
  { lat: -35.12, lon: -72.24 }, // Iloca
  { lat: -35.33, lon: -72.42 }, // Constitución
  { lat: -35.58, lon: -72.62 }, // Punta Carranza
  { lat: -35.73, lon: -72.58 }, // Chanco / Pelluhue
  { lat: -35.94, lon: -72.73 }, // Curanipe
  { lat: -36.07, lon: -72.81 }, // Tregualemu
  { lat: -36.13, lon: -72.80 }, // Cobquecura
  { lat: -36.26, lon: -72.82 }, // Buchupureo / Tregualemu S
  { lat: -36.39, lon: -72.87 }, // Vegas de Itata / Coelemu
  { lat: -36.51, lon: -72.93 }, // Coliumo
  { lat: -36.55, lon: -72.93 }, // Dichato
  { lat: -36.62, lon: -72.96 }, // Tomé
  { lat: -36.71, lon: -72.98 }, // Lirquén / Penco
  { lat: -36.74, lon: -73.03 }, // Isla Rocuant / Talcahuano E
  { lat: -36.71, lon: -73.11 }, // Talcahuano
  { lat: -36.617, lon: -73.119 }, // Península de Tumbes (Norte)
  { lat: -36.730, lon: -73.140 }, // San Vicente
  { lat: -36.782, lon: -73.218 }, // Punta Hualpén / Desembocadura Biobío
  { lat: -36.850, lon: -73.150 }, // San Pedro / Boca Sur
  { lat: -36.94, lon: -73.16 }, // Escuadrón
  { lat: -37.03, lon: -73.15 }, // Coronel
  { lat: -37.09, lon: -73.17 }, // Lota
  { lat: -37.17, lon: -73.19 }, // Laraquete
  { lat: -37.23, lon: -73.32 }, // Arauco
  { lat: -37.21, lon: -73.44 }, // Tubul / Llico
  { lat: -37.15, lon: -73.59 }, // Punta Lavapié
  { lat: -37.27, lon: -73.67 }, // Punta Rumena / Yáñez
  { lat: -37.45, lon: -73.66 }, // Quiapo
  { lat: -37.61, lon: -73.66 }, // Lebu
  { lat: -37.92, lon: -73.54 }, // Quidico
  { lat: -38.34, lon: -73.50 }, // Tirúa
  { lat: -38.58, lon: -73.49 }, // Puerto Domínguez / Budi
  { lat: -38.79, lon: -73.40 }, // Puerto Saavedra
  { lat: -39.15, lon: -73.28 }, // Toltén
  { lat: -39.39, lon: -73.22 }, // Queule
  { lat: -39.44, lon: -73.22 }, // Mehuín
  { lat: -39.78, lon: -73.41 }, // Curiñanco
  { lat: -39.87, lon: -73.43 }, // Niebla / Corral
  { lat: -40.22, lon: -73.73 }, // Punta Galera
  { lat: -40.58, lon: -73.74 }, // Bahía Mansa
  { lat: -41.05, lon: -73.92 }, // Estaquilla
  { lat: -41.48, lon: -73.84 }, // Llico Bajo / Los Muermos
  { lat: -41.75, lon: -73.71 }, // Carelmapu / Maullín
  { lat: -41.77, lon: -73.14 }, // Calbuco
  { lat: -41.48, lon: -72.94 }, // Puerto Montt
  { lat: -41.77, lon: -72.62 }, // Hornopirén / Reloncaví
  { lat: -42.48, lon: -72.70 }, // Chaitén / Golfo Corcovado
  { lat: -43.90, lon: -73.30 }, // Melinka / Guaitecas
  { lat: -45.47, lon: -72.82 }, // Puerto Chacabuco / Aysén
  { lat: -47.78, lon: -74.90 }, // Península Taitao
  { lat: -51.73, lon: -72.51 }, // Puerto Natales / Última Esperanza
  { lat: -53.16, lon: -70.92 }, // Punta Arenas
  { lat: -54.93, lon: -67.61 }, // Puerto Williams / Beagle
];

export const CHILE_ISLAND_POLYGONS: { name: string; points: LatLon[] }[] = [
  {
    name: 'Isla Quiriquina',
    points: [
      { lat: -36.605, lon: -73.048 },
      { lat: -36.615, lon: -73.038 },
      { lat: -36.645, lon: -73.048 },
      { lat: -36.642, lon: -73.065 },
      { lat: -36.618, lon: -73.062 },
    ],
  },
  {
    name: 'Isla Santa María',
    points: [
      { lat: -36.982, lon: -73.512 },
      { lat: -37.015, lon: -73.495 },
      { lat: -37.068, lon: -73.522 },
      { lat: -37.058, lon: -73.548 },
      { lat: -37.008, lon: -73.542 },
    ],
  },
  {
    name: 'Isla Mocha',
    points: [
      { lat: -38.338, lon: -73.922 },
      { lat: -38.362, lon: -73.875 },
      { lat: -38.412, lon: -73.892 },
      { lat: -38.395, lon: -73.938 },
      { lat: -38.360, lon: -73.942 },
    ],
  },
  {
    name: 'Isla Quihua',
    points: [
      { lat: -41.756, lon: -73.198 },
      { lat: -41.768, lon: -73.180 },
      { lat: -41.798, lon: -73.188 },
      { lat: -41.792, lon: -73.214 },
    ],
  },
  {
    name: 'Isla Grande de Chiloé',
    points: [
      { lat: -41.82, lon: -73.98 },
      { lat: -41.86, lon: -73.50 },
      { lat: -42.48, lon: -73.68 },
      { lat: -43.13, lon: -73.58 },
      { lat: -43.42, lon: -73.88 },
      { lat: -43.18, lon: -74.38 },
      { lat: -42.45, lon: -74.18 },
      { lat: -41.95, lon: -74.05 },
    ],
  },
];

export const CHILE_COASTAL_LANDMARKS: CoastalLandmark[] = [
  { name: 'Arica', shortName: 'Arica', lat: -18.478, lon: -70.312, comuna: 'Arica', region: 'Región de Arica y Parinacota', isPort: true },
  { name: 'Iquique', shortName: 'Iquique', lat: -20.214, lon: -70.152, comuna: 'Iquique', region: 'Región de Tarapacá', isPort: true },
  { name: 'Mejillones', shortName: 'Mejillones', lat: -23.100, lon: -70.450, comuna: 'Mejillones', region: 'Región de Antofagasta', isPort: true },
  { name: 'Antofagasta', shortName: 'Antofagasta', lat: -23.650, lon: -70.400, comuna: 'Antofagasta', region: 'Región de Antofagasta', isPort: true },
  { name: 'Caldera', shortName: 'Caldera', lat: -27.067, lon: -70.818, comuna: 'Caldera', region: 'Región de Atacama', isPort: true },
  { name: 'Coquimbo', shortName: 'Coquimbo', lat: -29.953, lon: -71.343, comuna: 'Coquimbo', region: 'Región de Coquimbo', isPort: true },
  { name: 'Los Vilos', shortName: 'Los Vilos', lat: -31.911, lon: -71.515, comuna: 'Los Vilos', region: 'Región de Coquimbo', isPort: true },
  { name: 'Quintero', shortName: 'Quintero', lat: -32.780, lon: -71.530, comuna: 'Quintero', region: 'Región de Valparaíso', isPort: true },
  { name: 'Valparaíso', shortName: 'Valparaíso', lat: -33.047, lon: -71.612, comuna: 'Valparaíso', region: 'Región de Valparaíso', isPort: true },
  { name: 'San Antonio', shortName: 'San Antonio', lat: -33.593, lon: -71.622, comuna: 'San Antonio', region: 'Región de Valparaíso', isPort: true },
  { name: 'Pichilemu', shortName: 'Pichilemu', lat: -34.385, lon: -72.005, comuna: 'Pichilemu', region: 'Región del Libertador Gral. Bernardo O’Higgins' },
  { name: 'Constitución', shortName: 'Constitución', lat: -35.333, lon: -72.416, comuna: 'Constitución', region: 'Región del Maule', isPort: true },
  { name: 'Chanco / Pelluhue', shortName: 'Pelluhue', lat: -35.785, lon: -72.580, comuna: 'Pelluhue', region: 'Región del Maule' },
  { name: 'Cobquecura', shortName: 'Cobquecura', lat: -36.132, lon: -72.796, comuna: 'Cobquecura', region: 'Región de Ñuble' },
  { name: 'Vegas de Itata', shortName: 'Vegas de Itata', lat: -36.387, lon: -72.868, comuna: 'Coelemu', region: 'Región de Ñuble' },
  { name: 'Dichato', shortName: 'Dichato', lat: -36.548, lon: -72.933, comuna: 'Tomé', region: 'Región del Biobío' },
  { name: 'Tomé', shortName: 'Tomé', lat: -36.617, lon: -72.957, comuna: 'Tomé', region: 'Región del Biobío', isPort: true },
  { name: 'Penco / Lirquén', shortName: 'Lirquén', lat: -36.712, lon: -72.978, comuna: 'Penco', region: 'Región del Biobío', isPort: true },
  { name: 'Península de Tumbes', shortName: 'Tumbes', lat: -36.633, lon: -73.095, comuna: 'Talcahuano', region: 'Región del Biobío' },
  { name: 'Talcahuano', shortName: 'Talcahuano', lat: -36.714, lon: -73.114, comuna: 'Talcahuano', region: 'Región del Biobío', isPort: true },
  { name: 'Puerto San Vicente', shortName: 'San Vicente', lat: -36.727, lon: -73.133, comuna: 'Talcahuano', region: 'Región del Biobío', isPort: true },
  { name: 'Punta Hualpén', shortName: 'Pta. Hualpén', lat: -36.798, lon: -73.175, comuna: 'Hualpén', region: 'Región del Biobío' },
  { name: 'San Pedro de la Paz', shortName: 'San Pedro', lat: -36.850, lon: -73.145, comuna: 'San Pedro de la Paz', region: 'Región del Biobío' },
  { name: 'Coronel', shortName: 'Coronel', lat: -37.028, lon: -73.153, comuna: 'Coronel', region: 'Región del Biobío', isPort: true },
  { name: 'Lota', shortName: 'Lota', lat: -37.095, lon: -73.165, comuna: 'Lota', region: 'Región del Biobío', isPort: true },
  { name: 'Isla Santa María', shortName: 'I. Sta. María', lat: -37.022, lon: -73.522, comuna: 'Coronel', region: 'Región del Biobío' },
  { name: 'Laraquete / Arauco', shortName: 'Arauco', lat: -37.246, lon: -73.317, comuna: 'Arauco', region: 'Región del Biobío' },
  { name: 'Punta Lavapié', shortName: 'Pta. Lavapié', lat: -37.152, lon: -73.584, comuna: 'Arauco', region: 'Región del Biobío' },
  { name: 'Lebu', shortName: 'Lebu', lat: -37.609, lon: -73.655, comuna: 'Lebu', region: 'Región del Biobío', isPort: true },
  { name: 'Tirúa', shortName: 'Tirúa', lat: -38.342, lon: -73.493, comuna: 'Tirúa', region: 'Región del Biobío' },
  { name: 'Isla Mocha', shortName: 'I. Mocha', lat: -38.375, lon: -73.905, comuna: 'Lebu', region: 'Región del Biobío' },
  { name: 'Puerto Saavedra', shortName: 'Pto. Saavedra', lat: -38.785, lon: -73.398, comuna: 'Saavedra', region: 'Región de La Araucanía', isPort: true },
  { name: 'Queule', shortName: 'Queule', lat: -39.388, lon: -73.218, comuna: 'Toltén', region: 'Región de La Araucanía', isPort: true },
  { name: 'Corral / Valdivia', shortName: 'Corral', lat: -39.882, lon: -73.428, comuna: 'Corral', region: 'Región de Los Ríos', isPort: true },
  { name: 'Bahía Mansa', shortName: 'Bahía Mansa', lat: -40.581, lon: -73.735, comuna: 'San Juan de la Costa', region: 'Región de Los Lagos', isPort: true },
  { name: 'Los Muermos', shortName: 'Los Muermos', lat: -41.410, lon: -73.850, comuna: 'Los Muermos', region: 'Región de Los Lagos' },
  { name: 'Carelmapu / Maullín', shortName: 'Maullín', lat: -41.747, lon: -73.705, comuna: 'Maullín', region: 'Región de Los Lagos', isPort: true },
  { name: 'Isla Quihua / Calbuco', shortName: 'Isla Quihua', lat: -41.776, lon: -73.198, comuna: 'Calbuco', region: 'Región de Los Lagos', isPort: true },
  { name: 'Puerto Montt', shortName: 'Puerto Montt', lat: -41.472, lon: -72.937, comuna: 'Puerto Montt', region: 'Región de Los Lagos', isPort: true },
  { name: 'Ancud', shortName: 'Ancud', lat: -41.869, lon: -73.828, comuna: 'Ancud', region: 'Región de Los Lagos', isPort: true },
  { name: 'Castro', shortName: 'Castro', lat: -42.480, lon: -73.765, comuna: 'Castro', region: 'Región de Los Lagos', isPort: true },
  { name: 'Quellón', shortName: 'Quellón', lat: -43.118, lon: -73.617, comuna: 'Quellón', region: 'Región de Los Lagos', isPort: true },
  { name: 'Puerto Chacabuco', shortName: 'Chacabuco', lat: -45.468, lon: -72.817, comuna: 'Aysén', region: 'Región de Aysén', isPort: true },
  { name: 'Punta Arenas', shortName: 'Punta Arenas', lat: -53.163, lon: -70.917, comuna: 'Punta Arenas', region: 'Región de Magallanes', isPort: true },
];

const PORT_KEYWORDS: Array<{ match: RegExp; landmarkName: string; customSector?: string }> = [
  { match: /SAN\s*VICENTE|SVIC|S\.?\s*VICENTE/, landmarkName: 'Puerto San Vicente', customSector: 'Bahía de San Vicente (En puerto)' },
  { match: /ASMAR|TALCAHUANO|DIQUE/, landmarkName: 'Talcahuano', customSector: 'Puerto / Astillero Talcahuano' },
  { match: /CORONEL/, landmarkName: 'Coronel', customSector: 'Bahía de Coronel (Puerto)' },
  { match: /\bLOTA\b/, landmarkName: 'Lota', customSector: 'Puerto de Lota' },
  { match: /ISLA\s*QUIHUA|QUIHUA|CALBUCO/, landmarkName: 'Isla Quihua / Calbuco', customSector: 'Planta / Bahía Isla Quihua' },
  { match: /PUERTO\s*MONTT|PTO\.?\s*MONTT/, landmarkName: 'Puerto Montt', customSector: 'Seno de Reloncaví / Puerto Montt' },
  { match: /LOS\s*MUERMOS|LLICO\s*BAJO|ESTAQUILLA/, landmarkName: 'Los Muermos', customSector: 'Costa de Los Muermos' },
  { match: /TOME|TOMÉ/, landmarkName: 'Tomé', customSector: 'Bahía de Tomé' },
  { match: /DICHATO/, landmarkName: 'Dichato', customSector: 'Bahía de Dichato / Coliumo' },
  { match: /LIRQUEN|LIRQUÉN|PENCO/, landmarkName: 'Penco / Lirquén', customSector: 'Puerto de Lirquén / Penco' },
  { match: /LAVAPIE|LAVAPIÉ/, landmarkName: 'Punta Lavapié', customSector: 'Sector Punta Lavapié' },
  { match: /SANTA\s*MARIA|STA\.?\s*MARIA/, landmarkName: 'Isla Santa María', customSector: 'Sector Isla Santa María' },
  { match: /\bLEBU\b/, landmarkName: 'Lebu', customSector: 'Puerto de Lebu' },
  { match: /CORRAL|VALDIVIA/, landmarkName: 'Corral / Valdivia', customSector: 'Bahía de Corral / Valdivia' },
  { match: /CONSTITUCION|CONSTITUCIÓN/, landmarkName: 'Constitución', customSector: 'Costa de Constitución' },
  { match: /SAN\s*ANTONIO/, landmarkName: 'San Antonio', customSector: 'Puerto de San Antonio' },
  { match: /VALPARAISO|VALPARAÍSO/, landmarkName: 'Valparaíso', customSector: 'Bahía de Valparaíso' },
  { match: /COQUIMBO/, landmarkName: 'Coquimbo', customSector: 'Bahía de Coquimbo' },
  { match: /IQUIQUE/, landmarkName: 'Iquique', customSector: 'Puerto de Iquique' },
  { match: /ARICA/, landmarkName: 'Arica', customSector: 'Puerto de Arica' },
  { match: /ANTOFAGASTA/, landmarkName: 'Antofagasta', customSector: 'Puerto de Antofagasta' },
  { match: /MEJILLONES/, landmarkName: 'Mejillones', customSector: 'Bahía de Mejillones' },
];

function parseNumericQth(raw: string): LatLon | null {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

  if (!cleaned) return null;

  // 1. Decimal lat/lon pair e.g. "-36.85, -73.55"
  const decMatch = cleaned.match(/^(-?\d{1,2}\.\d{2,6})\s*[,;\s/]+\s*(-?\d{2,3}\.\d{2,6})$/);
  if (decMatch) {
    const lat = -Math.abs(Number(decMatch[1]));
    const lon = -Math.abs(Number(decMatch[2]));
    if (lat <= -17 && lat >= -56 && lon <= -66 && lon >= -85) {
      return { lat, lon };
    }
  }

  // 2. Degrees + Minutes with symbols e.g. "36°51' - 73°33'" or "36 51 - 73 33"
  const dmSymbols = cleaned.match(
    /(\d{2})\s*[°\s]\s*(\d{1,2}(?:\.\d+)?)\s*['′]?\s*[S]?\s*[-/,\s]+\s*(\d{2,3})\s*[°\s]\s*(\d{1,2}(?:\.\d+)?)\s*['′]?\s*[WO]?/
  );
  if (dmSymbols) {
    const latD = Number(dmSymbols[1]);
    const latM = Number(dmSymbols[2]);
    const lonD = Number(dmSymbols[3]);
    const lonM = Number(dmSymbols[4]);
    if (latD >= 17 && latD <= 56 && lonD >= 66 && lonD <= 85 && latM < 60 && lonM < 60) {
      return {
        lat: -(latD + latM / 60),
        lon: -(lonD + lonM / 60),
      };
    }
  }

  // 3. Classic INFODIA compact nautical QTH: "3651 - 7333", "3652-7334", "3651/7333" (DDMM - DDDMM)
  const compact = cleaned.match(/(\d{4})\s*[-/,\s]+\s*(\d{4,5})/);
  if (compact) {
    const latStr = compact[1];
    const lonStr = compact[2];
    const latD = Number(latStr.slice(0, 2));
    const latM = Number(latStr.slice(2, 4));
    const lonD = Number(lonStr.slice(0, lonStr.length - 2));
    const lonM = Number(lonStr.slice(lonStr.length - 2));
    if (latD >= 17 && latD <= 56 && lonD >= 66 && lonD <= 85 && latM < 60 && lonM < 60) {
      return {
        lat: -(latD + latM / 60),
        lon: -(lonD + lonM / 60),
      };
    }
  }

  return null;
}

function getChileRegionByLat(lat: number): string {
  if (lat > -19.2) return 'Región de Arica y Parinacota';
  if (lat > -21.4) return 'Región de Tarapacá';
  if (lat > -26.05) return 'Región de Antofagasta';
  if (lat > -29.05) return 'Región de Atacama';
  if (lat > -32.27) return 'Región de Coquimbo';
  if (lat > -33.85) return 'Región de Valparaíso';
  if (lat > -34.72) return 'Región del Libertador Gral. Bernardo O’Higgins';
  if (lat > -36.02) return 'Región del Maule';
  if (lat > -36.50) return 'Región de Ñuble';
  if (lat > -38.48) return 'Región del Biobío';
  if (lat > -39.42) return 'Región de La Araucanía';
  if (lat > -40.55) return 'Región de Los Ríos';
  if (lat > -43.75) return 'Región de Los Lagos';
  if (lat > -48.90) return 'Región de Aysén';
  return 'Región de Magallanes y de la Antártica Chilena';
}

function findNearestCoastalContext(coord: LatLon): {
  distanceNm: number;
  nearestCoastPoint: LatLon;
  nearestLandmark: CoastalLandmark;
  islandReference: string | null;
} {
  let minDistance = Infinity;
  let closestCoast: LatLon = CHILE_COASTLINE_POINTS[0];

  for (let i = 0; i < CHILE_COASTLINE_POINTS.length - 1; i++) {
    const res = closestPointOnSegmentNm(
      coord,
      CHILE_COASTLINE_POINTS[i],
      CHILE_COASTLINE_POINTS[i + 1]
    );
    if (res.distanceNm < minDistance) {
      minDistance = res.distanceNm;
      closestCoast = res.point;
    }
  }

  // Nearest coastal reference landmark (comparing against coastline / port cities)
  let nearestLm = CHILE_COASTAL_LANDMARKS[0];
  let minLmDist = Infinity;
  for (const lm of CHILE_COASTAL_LANDMARKS) {
    const d = haversineNm(coord, { lat: lm.lat, lon: lm.lon });
    if (d < minLmDist) {
      minLmDist = d;
      nearestLm = lm;
    }
  }

  // Check proximity to Isla Santa María or Isla Mocha if closer than mainland
  let islandRef: string | null = null;
  const staMaria = CHILE_COASTAL_LANDMARKS.find((l) => l.name === 'Isla Santa María');
  if (staMaria) {
    const dSta = haversineNm(coord, { lat: staMaria.lat, lon: staMaria.lon });
    if (dSta <= 15) {
      const dir = cardinalDirectionEs(staMaria, coord);
      islandRef = `~${dSta.toFixed(1)} mn ${dir.replace(' de', '')} de Isla Santa María`;
    }
  }
  const mocha = CHILE_COASTAL_LANDMARKS.find((l) => l.name === 'Isla Mocha');
  if (!islandRef && mocha) {
    const dMocha = haversineNm(coord, { lat: mocha.lat, lon: mocha.lon });
    if (dMocha <= 18) {
      const dir = cardinalDirectionEs(mocha, coord);
      islandRef = `~${dMocha.toFixed(1)} mn ${dir.replace(' de', '')} de Isla Mocha`;
    }
  }

  return {
    distanceNm: Number(minDistance.toFixed(1)),
    nearestCoastPoint: closestCoast,
    nearestLandmark: nearestLm,
    islandReference: islandRef,
  };
}

function formatCompactQth(lat: number, lon: number): string {
  const absLat = Math.abs(lat);
  let latD = Math.floor(absLat);
  let latM = Math.round((absLat - latD) * 60);
  if (latM === 60) {
    latD += 1;
    latM = 0;
  }
  const absLon = Math.abs(lon);
  let lonD = Math.floor(absLon);
  let lonM = Math.round((absLon - lonD) * 60);
  if (lonM === 60) {
    lonD += 1;
    lonM = 0;
  }
  return `${String(latD).padStart(2, '0')}${String(latM).padStart(2, '0')} - ${String(lonD).padStart(2, '0')}${String(lonM).padStart(2, '0')}`;
}

const CHILE_EASTERN_BORDER_POINTS: Array<{ lat: number; lon: number }> = [
  { lat: -17.5, lon: -69.1 },
  { lat: -22.0, lon: -67.8 },
  { lat: -27.0, lon: -68.3 },
  { lat: -30.5, lon: -69.9 },
  { lat: -33.5, lon: -69.9 },
  { lat: -36.5, lon: -70.6 },
  { lat: -39.5, lon: -71.5 },
  { lat: -41.5, lon: -71.85 },
  { lat: -44.5, lon: -71.6 },
  { lat: -48.5, lon: -72.2 },
  { lat: -51.5, lon: -72.1 },
  { lat: -53.0, lon: -68.4 },
  { lat: -55.0, lon: -66.5 },
];

function interpolateLonByLat(points: Array<{ lat: number; lon: number }>, lat: number): number {
  if (lat >= points[0].lat) return points[0].lon;
  if (lat <= points[points.length - 1].lat) return points[points.length - 1].lon;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (lat <= a.lat && lat >= b.lat) {
      const t = (lat - a.lat) / (b.lat - a.lat || -1);
      return a.lon + t * (b.lon - a.lon);
    }
  }
  return -73.0;
}

const OUTER_PACIFIC_COAST_POINTS: Array<{ lat: number; lon: number }> = [
  { lat: -18.35, lon: -70.38 },
  { lat: -23.51, lon: -70.61 },
  { lat: -29.95, lon: -71.35 },
  { lat: -33.03, lon: -71.64 },
  { lat: -35.33, lon: -72.42 },
  { lat: -36.78, lon: -73.22 },
  { lat: -37.61, lon: -73.66 },
  { lat: -39.87, lon: -73.43 },
  { lat: -41.05, lon: -73.92 },
  { lat: -41.48, lon: -73.84 },
  { lat: -41.95, lon: -74.05 },
  { lat: -43.18, lon: -74.38 },
  { lat: -45.47, lon: -74.40 },
  { lat: -47.78, lon: -74.90 },
  { lat: -53.16, lon: -74.00 },
  { lat: -54.93, lon: -70.50 },
];

/**
 * Ensures any QTH coordinate falling inland east of Chile's international border
 * (e.g., typo "4124 - 7010" plotting in Argentina despite "WESTE DE LOS MUERMOS")
 * is corrected onto the Chilean Pacific coast.
 */
function sanitizeChileCoastalCoord(
  coord: LatLon,
  rawQth: string,
  condicion: string
): { coord: LatLon; correctedRawQth: string; wasCorrected: boolean } {
  const condNorm = condicion
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  const easternBorderLon = interpolateLonByLat(CHILE_EASTERN_BORDER_POINTS, coord.lat);
  const outerCoastLon = interpolateLonByLat(OUTER_PACIFIC_COAST_POINTS, coord.lat);
  const isEastOfChileBorder = coord.lon > easternBorderLon;
  const mentionsLosMuermosWest =
    condNorm.includes('LOS MUERMOS') && (condNorm.includes('WESTE') || condNorm.includes('OESTE'));

  if (!isEastOfChileBorder && !(mentionsLosMuermosWest && coord.lon > outerCoastLon)) {
    return { coord, correctedRawQth: rawQth, wasCorrected: false };
  }

  // Specific OCR/typo case: 4124 - 7010 -> 4124 - 7410 (70°10'W -> 74°10'W west of Los Muermos)
  const absLon = Math.abs(coord.lon);
  const lonDeg = Math.floor(absLon);
  const lonFrac = absLon - lonDeg;

  const candidateDegs = mentionsLosMuermosWest ? [74, 73] : [73, 74, 72, 71];
  for (const candDeg of candidateDegs) {
    const candLon = -(candDeg + lonFrac);
    if (candLon <= outerCoastLon - 0.04 && candLon >= outerCoastLon - 1.4) {
      const nextCoord = { lat: coord.lat, lon: candLon };
      return {
        coord: nextCoord,
        correctedRawQth: formatCompactQth(nextCoord.lat, nextCoord.lon),
        wasCorrected: true,
      };
    }
  }

  const fallbackCoord = {
    lat: coord.lat,
    lon: Number((outerCoastLon - 0.28).toFixed(4)),
  };
  return {
    coord: fallbackCoord,
    correctedRawQth: formatCompactQth(fallbackCoord.lat, fallbackCoord.lon),
    wasCorrected: true,
  };
}

export function normalizePamQthCode(qthRaw: string | undefined | null, condicion?: string | null): string {
  const raw = (qthRaw || '').trim();
  const parsed = parseNumericQth(raw);
  if (!parsed) return raw;
  const sanitized = sanitizeChileCoastalCoord(parsed, raw, condicion || '');
  return sanitized.correctedRawQth;
}

export function analyzePamQth(
  pam: string,
  qthRaw: string | undefined | null,
  condicion?: string | null
): QthAnalysisResult {
  const raw = (qthRaw || '').trim();
  const cond = (condicion || '').trim();

  // 1. Try numeric nautical QTH first
  const parsedRawCoords = parseNumericQth(raw);
  if (parsedRawCoords) {
    const sanitized = sanitizeChileCoastalCoord(parsedRawCoords, raw, cond);
    const parsedCoords = sanitized.coord;
    const effectiveRawQth = sanitized.correctedRawQth;
    const ctx = findNearestCoastalContext(parsedCoords);
    const dir = cardinalDirectionEs(
      { lat: ctx.nearestLandmark.lat, lon: ctx.nearestLandmark.lon },
      parsedCoords
    );
    const sector = ctx.distanceNm <= 1.2
      ? `Costa / Bahía de ${ctx.nearestLandmark.name}`
      : `${dir.charAt(0).toUpperCase()}${dir.slice(1)} ${ctx.nearestLandmark.name}`;

    return {
      pam,
      rawQth: effectiveRawQth,
      status: 'coords',
      lat: parsedCoords.lat,
      lon: parsedCoords.lon,
      latDms: formatDms(parsedCoords.lat, 'N', 'S'),
      lonDms: formatDms(parsedCoords.lon, 'E', 'W'),
      latDecimalText: parsedCoords.lat.toFixed(4),
      lonDecimalText: parsedCoords.lon.toFixed(4),
      distanceNm: ctx.distanceNm,
      nearestCoastPoint: ctx.nearestCoastPoint,
      nearestLandmark: ctx.nearestLandmark,
      islandReference: ctx.islandReference,
      sector,
      comuna: ctx.nearestLandmark.comuna,
      region: getChileRegionByLat(parsedCoords.lat),
    };
  }

  // 2. Try matching port / coastal name inside QTH or Condición
  const searchSource = `${raw} ${cond}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  for (const rule of PORT_KEYWORDS) {
    if (rule.match.test(searchSource)) {
      const lm = CHILE_COASTAL_LANDMARKS.find((l) => l.name === rule.landmarkName);
      if (lm) {
        return {
          pam,
          rawQth: raw || cond || lm.shortName,
          status: 'port',
          lat: lm.lat,
          lon: lm.lon,
          latDms: formatDms(lm.lat, 'N', 'S'),
          lonDms: formatDms(lm.lon, 'E', 'W'),
          latDecimalText: lm.lat.toFixed(4),
          lonDecimalText: lm.lon.toFixed(4),
          distanceNm: 0,
          nearestCoastPoint: { lat: lm.lat, lon: lm.lon },
          nearestLandmark: lm,
          islandReference: null,
          sector: rule.customSector || `${lm.name} (En puerto / costa)`,
          comuna: lm.comuna,
          region: lm.region,
        };
      }
    }
  }

  // 3. Fallback if condition says "EN PUERTO" without naming port -> base port San Vicente
  if (/EN\s+PUERTO|PTO\b/.test(searchSource)) {
    const sv = CHILE_COASTAL_LANDMARKS.find((l) => l.name === 'Puerto San Vicente')!;
    return {
      pam,
      rawQth: raw || 'En Puerto',
      status: 'port',
      lat: sv.lat,
      lon: sv.lon,
      latDms: formatDms(sv.lat, 'N', 'S'),
      lonDms: formatDms(sv.lon, 'E', 'W'),
      latDecimalText: sv.lat.toFixed(4),
      lonDecimalText: sv.lon.toFixed(4),
      distanceNm: 0,
      nearestCoastPoint: { lat: sv.lat, lon: sv.lon },
      nearestLandmark: sv,
      islandReference: null,
      sector: 'Puerto base (San Vicente)',
      comuna: sv.comuna,
      region: sv.region,
    };
  }

  return {
    pam,
    rawQth: raw || '—',
    status: 'unknown',
    lat: null,
    lon: null,
    latDms: '—',
    lonDms: '—',
    latDecimalText: '—',
    lonDecimalText: '—',
    distanceNm: null,
    nearestCoastPoint: null,
    nearestLandmark: null,
    islandReference: null,
    sector: 'Sin coordenada QTH',
    comuna: '—',
    region: '—',
  };
}
