import type * as XlsxType from 'xlsx';
import type { InfodiaReportPayload } from '../types/infodia';
import { normalizePamQthCode } from './chileCoastQth';
import { normalizePamCanonicalName } from './pamColors';

export type XlsxModule = typeof XlsxType;

export interface PdfJsTextItem {
  str?: string;
  transform?: number[];
}

export interface PdfJsLike {
  getDocument: (params: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getViewport: (opts: { scale: number }) => { height: number };
        getTextContent: () => Promise<{ items: unknown[] }>;
      }>;
    }>;
  };
}

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const dd = String(val.getUTCDate()).padStart(2, '0');
    const mm = String(val.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = val.getUTCFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
  return String(val).trim();
}

function parseChileanNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val !== 'string') return 0;
  let s = val.trim().replace(/%/g, '').replace(/\s+/g, '');
  if (!s || s === '-' || s === '—') return 0;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2) {
      s = parts.join('');
    }
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const MONTH_WORD_MAP: Record<string, number> = {
  ene: 1,
  enero: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  sep: 9,
  sept: 9,
  septiembre: 9,
  setiembre: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12,
};

function makeValidIso(yearNum: number, monthNum: number, dayNum: number): string | null {
  const y = yearNum < 100 ? 2000 + yearNum : yearNum;
  if (y < 2020 || y > 2100) return null;
  let m = monthNum;
  let d = dayNum;
  if (m > 12 && d >= 1 && d <= 12 && m <= 31) {
    const tmp = m;
    m = d;
    d = tmp;
  }
  if (m < 1 || m > 12) return null;
  if (d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseDateIso(val: unknown, xlsx?: XlsxModule): string | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return makeValidIso(val.getUTCFullYear(), val.getUTCMonth() + 1, val.getUTCDate());
  }
  if (typeof val === 'number' && val > 40000 && val < 80000) {
    const parsed = xlsx?.SSF?.parse_date_code?.(val);
    if (parsed) {
      return makeValidIso(parsed.y, parsed.m, parsed.d);
    }
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return makeValidIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
  const s = cellText(val);
  if (!s) return null;

  const yyyymmdd = s.match(/(?:^|\D)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (yyyymmdd) {
    return makeValidIso(Number(yyyymmdd[1]), Number(yyyymmdd[2]), Number(yyyymmdd[3]));
  }
  const ddmmyyyy = s.match(/(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})(?:\D|$)/);
  if (ddmmyyyy) {
    return makeValidIso(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]), Number(ddmmyyyy[1]));
  }
  const ddmmyy = s.match(/(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})(?:\D|$)/);
  if (ddmmyy) {
    return makeValidIso(Number(ddmmyy[3]), Number(ddmmyy[2]), Number(ddmmyy[1]));
  }

  const norm = stripAccents(s);
  const textMonth = norm.match(/(\d{1,2})\s*(?:de\s*)?[-/.\s]+([a-z]+)(?:\s*de)?\s*[-/.\s]+(20\d{2}|\d{2})/);
  if (textMonth && MONTH_WORD_MAP[textMonth[2]]) {
    return makeValidIso(Number(textMonth[3]), MONTH_WORD_MAP[textMonth[2]], Number(textMonth[1]));
  }
  return null;
}

export function inferDateFromFileName(fileName: string): string | null {
  const norm = stripAccents(fileName);

  const yyyymmdd = norm.match(/(?:^|\D)(20\d{2})[-_.\s](\d{1,2})[-_.\s](\d{1,2})(?:\D|$)/);
  if (yyyymmdd) {
    const iso = makeValidIso(Number(yyyymmdd[1]), Number(yyyymmdd[2]), Number(yyyymmdd[3]));
    if (iso) return iso;
  }

  const ddmmyyyy = norm.match(/(?:^|\D)(\d{1,2})[-_.\s](\d{1,2})[-_.\s](20\d{2})(?:\D|$)/);
  if (ddmmyyyy) {
    const iso = makeValidIso(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]), Number(ddmmyyyy[1]));
    if (iso) return iso;
  }

  const ddmmyy = norm.match(/(?:^|\D)(\d{1,2})[-_.\s](\d{1,2})[-_.\s](\d{2})(?:\D|$)/);
  if (ddmmyy) {
    const iso = makeValidIso(Number(ddmmyy[3]), Number(ddmmyy[2]), Number(ddmmyy[1]));
    if (iso) return iso;
  }

  const compact8 = norm.match(/(?:^|\D)(\d{2})(\d{2})(20\d{2})(?:\D|$)/);
  if (compact8) {
    const iso = makeValidIso(Number(compact8[3]), Number(compact8[2]), Number(compact8[1]));
    if (iso) return iso;
  }

  const compactYmd = norm.match(/(?:^|\D)(20\d{2})(\d{2})(\d{2})(?:\D|$)/);
  if (compactYmd) {
    const iso = makeValidIso(Number(compactYmd[1]), Number(compactYmd[2]), Number(compactYmd[3]));
    if (iso) return iso;
  }

  const compact6 = norm.match(/(?:^|\D)(\d{2})(\d{2})(2[0-9])(?:\D|$)/);
  if (compact6) {
    const iso = makeValidIso(Number(compact6[3]), Number(compact6[2]), Number(compact6[1]));
    if (iso) return iso;
  }

  const textMonth = norm.match(/(\d{1,2})(?:\s*de)?[-_.\s]+([a-z]+)(?:\s*de)?[-_.\s]+(20\d{2}|\d{2})/);
  if (textMonth && MONTH_WORD_MAP[textMonth[2]]) {
    const iso = makeValidIso(Number(textMonth[3]), MONTH_WORD_MAP[textMonth[2]], Number(textMonth[1]));
    if (iso) return iso;
  }

  const yearOnly = norm.match(/(20\d{2})/);
  if (yearOnly) {
    return `${yearOnly[1]}-01-01`;
  }
  return null;
}

function formatTimeCell(val: unknown): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${String(val.getUTCHours()).padStart(2, '0')}:${String(val.getUTCMinutes()).padStart(2, '0')}`;
  }
  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMin = Math.round(val * 24 * 60);
    const hh = Math.floor(totalMin / 60) % 24;
    const mm = totalMin % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return cellText(val);
}

interface CellPos {
  r: number;
  c: number;
  text: string;
  norm: string;
}

export function parseInfodiaGrid(
  grid: unknown[][],
  fileName: string,
  options?: { maxNumericSpan?: number; xlsx?: XlsxModule }
): { data: Record<string, unknown>; sectionsFound: number } {
  const maxSpan = options?.maxNumericSpan ?? 6;
  const xlsx = options?.xlsx;
  const cells: CellPos[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const text = cellText(row[c]);
      if (text) {
        cells.push({ r, c, text, norm: stripAccents(text) });
      }
    }
  }

  const getCell = (r: number, c: number): unknown => {
    if (r < 0 || r >= grid.length) return '';
    const row = grid[r];
    if (!row || c < 0 || c >= row.length) return '';
    return row[c];
  };

  const nextNumericRight = (r: number, startC: number, span = maxSpan): number => {
    for (let dc = 1; dc <= span; dc++) {
      const raw = getCell(r, startC + dc);
      if (raw !== '' && raw !== null && raw !== undefined) {
        const s = cellText(raw);
        if (/^-?[\d.,\s%]+$/.test(s) && /\d/.test(s)) {
          return parseChileanNumber(raw);
        }
      }
    }
    return 0;
  };

  const headerDates: string[] = [];
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const iso = parseDateIso(row[c], xlsx);
      if (iso && !headerDates.includes(iso)) {
        headerDates.push(iso);
      }
    }
  }
  headerDates.sort();

  const fileDate = inferDateFromFileName(fileName);
  const isSpecificFileDate = fileDate && !fileDate.endsWith('-01-01');
  const reportDate = isSpecificFileDate
    ? fileDate
    : headerDates.length
    ? headerDates[headerDates.length - 1]
    : fileDate || new Date().toISOString().slice(0, 10);
  const prevDate = headerDates.length >= 2 ? headerDates[0] : '';

  const alimarCell = cells.find((x) => x.norm.includes('alimar'));
  const companyName = (alimarCell ? alimarCell.text : 'ALIMAR S.A.').slice(0, 120);

  // 1. Parse PAM Fleet table
  const pamFleet: Array<Record<string, unknown>> = [];
  const pamHeader =
    cells.find((x) => x.norm === 'pam' && x.r < 25) ||
    cells.find((x) => (x.norm === 'nave' || x.norm === 'embarcacion') && x.r < 25);

  if (pamHeader) {
    const hr = pamHeader.r;
    const hRow = grid[hr] || [];
    const colIdx = {
      pam: pamHeader.c,
      patron: -1,
      etd: -1,
      qth: -1,
      condicion: -1,
      jurelMes: -1,
      cabMes: -1,
      otrosMes: -1,
      jurelAno: -1,
      cabAno: -1,
      otrosAno: -1,
      totalAno: -1,
      mareas: -1,
    };
    for (let c = 0; c < hRow.length; c++) {
      const h = stripAccents(cellText(hRow[c]));
      if (!h) continue;
      if (h.includes('patron')) colIdx.patron = c;
      else if (h === 'etd') colIdx.etd = c;
      else if (h === 'qth') colIdx.qth = c;
      else if (h.includes('condic')) colIdx.condicion = c;
      else if (h.includes('jurel') && h.includes('mens')) colIdx.jurelMes = c;
      else if (h.includes('cab') && h.includes('mens')) colIdx.cabMes = c;
      else if (h.includes('otros') && h.includes('mens')) colIdx.otrosMes = c;
      else if (h.includes('jurel') && h.includes('anual')) colIdx.jurelAno = c;
      else if (h.includes('caballa') && h.includes('anual')) colIdx.cabAno = c;
      else if (h.includes('otros') && h.includes('anual')) colIdx.otrosAno = c;
      else if (h.includes('total') && h.includes('anual')) colIdx.totalAno = c;
      else if (h.includes('mareas')) colIdx.mareas = c;
    }

    for (let r = hr + 1; r < Math.min(hr + 25, grid.length); r++) {
      const pamName = cellText(getCell(r, colIdx.pam));
      const normName = stripAccents(pamName);
      if (!pamName) {
        if (pamFleet.length > 0) break;
        continue;
      }
      if (normName.includes('total') || normName.includes('captura') || normName.includes('diciembre')) break;
      const patron = colIdx.patron >= 0 ? cellText(getCell(r, colIdx.patron)) : '';
      const condicion = colIdx.condicion >= 0 ? cellText(getCell(r, colIdx.condicion)) : '';
      if (!patron && !condicion && parseChileanNumber(getCell(r, colIdx.totalAno)) === 0) {
        if (pamFleet.length > 0) break;
        continue;
      }
      pamFleet.push({
        pam: pamName,
        patron,
        etd: colIdx.etd >= 0 ? cellText(getCell(r, colIdx.etd)) : '',
        qth: colIdx.qth >= 0 ? cellText(getCell(r, colIdx.qth)) : '',
        condicion,
        jurelMensual: colIdx.jurelMes >= 0 ? parseChileanNumber(getCell(r, colIdx.jurelMes)) : 0,
        cabMensual: colIdx.cabMes >= 0 ? parseChileanNumber(getCell(r, colIdx.cabMes)) : 0,
        otrosMensual: colIdx.otrosMes >= 0 ? parseChileanNumber(getCell(r, colIdx.otrosMes)) : 0,
        jurelAnual: colIdx.jurelAno >= 0 ? parseChileanNumber(getCell(r, colIdx.jurelAno)) : 0,
        caballaAnual: colIdx.cabAno >= 0 ? parseChileanNumber(getCell(r, colIdx.cabAno)) : 0,
        otrosAnual: colIdx.otrosAno >= 0 ? parseChileanNumber(getCell(r, colIdx.otrosAno)) : 0,
        totalAnual: colIdx.totalAno >= 0 ? parseChileanNumber(getCell(r, colIdx.totalAno)) : 0,
        mareasAnuales: colIdx.mareas >= 0 ? Math.round(parseChileanNumber(getCell(r, colIdx.mareas))) : 0,
      });
    }
  }

  // 2. Parse Capturas del Mes, Harina, Aceite, Congelado, Cuotas
  const findExactOrPrefix = (patterns: string[], minR = 0, maxR = grid.length) =>
    cells.find((x) => x.r >= minR && x.r < maxR && patterns.some((p) => x.norm === p || x.norm.startsWith(p)));

  const capMesHeader = cells.find((x) => x.norm === 'capturas' || x.norm === 'captura');
  let industrialJurelMes = 0;
  let industrialCaballaMes = 0;
  let industrialAsOtrosMes = 0;
  let artesanalJibiaMes = 0;
  let artesanalJurelMes = 0;
  let artesanalMoteMes = 0;
  let artesanalAnchoaMes = 0;
  let artesanalFaMes = 0;

  if (capMesHeader) {
    const startR = capMesHeader.r;
    const endR = startR + 16;
    const minC = Math.max(0, capMesHeader.c - 4);
    const maxC = capMesHeader.c + 12;
    const inBox = (x: CellPos) => x.r >= startR && x.r <= endR && x.c >= minC && x.c <= maxC;

    const jInd = cells.find((x) => inBox(x) && x.norm === 'jurel' && x.r <= startR + 5);
    const cInd = cells.find((x) => inBox(x) && x.norm === 'caballa');
    const asInd = cells.find((x) => inBox(x) && (x.norm.includes('a/s y otros') || x.norm.includes('otros')));
    if (jInd) industrialJurelMes = nextNumericRight(jInd.r, jInd.c);
    if (cInd) industrialCaballaMes = nextNumericRight(cInd.r, cInd.c);
    if (asInd) industrialAsOtrosMes = nextNumericRight(asInd.r, asInd.c);

    const jibArt = cells.find((x) => inBox(x) && x.norm === 'jibia');
    const jurArt = cells.find((x) => inBox(x) && x.norm === 'jurel' && x.r > startR + 4);
    const motArt = cells.find((x) => inBox(x) && x.norm === 'mote');
    const ancArt = cells.find((x) => inBox(x) && (x.norm.includes('anchoa') || x.norm.includes('s. comun')));
    const faArt = cells.find((x) => inBox(x) && x.norm.includes('fauna'));
    if (jibArt) artesanalJibiaMes = nextNumericRight(jibArt.r, jibArt.c);
    if (jurArt) artesanalJurelMes = nextNumericRight(jurArt.r, jurArt.c);
    if (motArt) artesanalMoteMes = nextNumericRight(motArt.r, motArt.c);
    if (ancArt) artesanalAnchoaMes = nextNumericRight(ancArt.r, ancArt.c);
    if (faArt) artesanalFaMes = nextNumericRight(faArt.r, faArt.c);
  }

  let harinaTonMes = 0, harinaPctMes = 0, harinaTonAno = 0, harinaPctAno = 0;
  let aceiteTonMes = 0, aceitePctMes = 0, aceiteTonAno = 0, aceitePctAno = 0;
  let congeladoMes = 0, congeladoAnual = 0;

  const harinaCell = findExactOrPrefix(['total harina']);
  if (harinaCell) {
    const nums: number[] = [];
    for (let dc = 1; dc <= maxSpan + 4; dc++) {
      const raw = getCell(harinaCell.r, harinaCell.c + dc);
      const txt = cellText(raw);
      if (txt && /[\d]/.test(txt) && !/[a-zA-Z]{2,}/.test(txt)) {
        let n = parseChileanNumber(raw);
        if (!txt.includes('%') && n > 0 && n < 1 && nums.length % 2 === 1) {
          n = n * 100;
        }
        nums.push(n);
        if (nums.length >= 4) break;
      }
    }
    harinaTonMes = nums[0] || 0;
    harinaPctMes = nums[1] || 0;
    harinaTonAno = nums[2] || 0;
    harinaPctAno = nums[3] || 0;
  }

  const aceiteCell = findExactOrPrefix(['total aceite']);
  if (aceiteCell) {
    const nums: number[] = [];
    for (let dc = 1; dc <= maxSpan + 4; dc++) {
      const raw = getCell(aceiteCell.r, aceiteCell.c + dc);
      const txt = cellText(raw);
      if (txt && /[\d]/.test(txt) && !/[a-zA-Z]{2,}/.test(txt)) {
        let n = parseChileanNumber(raw);
        if (!txt.includes('%') && n > 0 && n < 1 && nums.length % 2 === 1) {
          n = n * 100;
        }
        nums.push(n);
        if (nums.length >= 4) break;
      }
    }
    aceiteTonMes = nums[0] || 0;
    aceitePctMes = nums[1] || 0;
    aceiteTonAno = nums[2] || 0;
    aceitePctAno = nums[3] || 0;
  }

  const congMesHeader = cells.find((x) => x.norm.includes('congelado mes'));
  if (congMesHeader) {
    congeladoMes = parseChileanNumber(getCell(congMesHeader.r + 1, congMesHeader.c));
  }
  const congAnoHeader = cells.find((x) => x.norm.includes('congelado anual'));
  if (congAnoHeader) {
    congeladoAnual = parseChileanNumber(getCell(congAnoHeader.r + 1, congAnoHeader.c));
  }

  const valAfter = (patterns: string[]) => {
    const found = findExactOrPrefix(patterns);
    return found ? nextNumericRight(found.r, found.c) : 0;
  };

  const totalIndustrialAnual = valAfter(['total industrial']);
  const totalArtesanalAnual = valAfter(['total artesanal']);
  const jurelAnualTotal = valAfter(['jurel']) || pamFleet.reduce((s, v) => s + Number(v.jurelAnual || 0), 0);
  const caballaAnualTotal = valAfter(['caballa']) || pamFleet.reduce((s, v) => s + Number(v.caballaAnual || 0), 0);
  const asOtrosAnual = valAfter(['a/s y otros']);

  const cuotas = {
    cuotaJurelLtpAB: valAfter(['cuota jurel ltp']),
    jurelOropPs: valAfter(['jurel orop']),
    totalJurelCuota: valAfter(['total jurel']),
    porPescarJurel: valAfter(['por pescar']),
    cuotaAsVX: valAfter(['cuota a/s v-x']),
    cuotaAIIIIV: valAfter(['cuota a iii-iv']),
    porPescarAs: valAfter(['por pescar a/s']),
    cuotaArtesanalRae: valAfter(['cuota artesanal rae']),
    artesanalCesionIndustrial: valAfter(['artesanal cesion']),
    artesanalCompra: valAfter(['artesanal compra']),
    totalArtesanalSA: valAfter(['total artesanal s/a']),
    porPescarArtesanal: 0,
  };
  const porPescarList = cells.filter((x) => x.norm === 'por pescar');
  if (porPescarList.length >= 2) {
    cuotas.porPescarJurel = nextNumericRight(porPescarList[0].r, porPescarList[0].c);
    cuotas.porPescarArtesanal = nextNumericRight(porPescarList[porPescarList.length - 1].r, porPescarList[porPescarList.length - 1].c);
  }

  let avancePct = 0;
  const avanceCell = cells.find((x) => x.norm.includes('avance cuota'));
  if (avanceCell) {
    for (let dr = 1; dr <= 4; dr++) {
      for (let dc = -2; dc <= 4; dc++) {
        const raw = getCell(avanceCell.r + dr, avanceCell.c + dc);
        const s = cellText(raw);
        if (s && /[\d]/.test(s) && !/[a-zA-Z]{2,}/.test(s)) {
          let n = parseChileanNumber(raw);
          if (!s.includes('%') && n > 0 && n <= 1) n = Math.round(n * 100);
          if (n > 0 && n <= 150) {
            avancePct = Math.round(n);
            break;
          }
        }
      }
      if (avancePct > 0) break;
    }
  }
  if (!avancePct && cuotas.totalJurelCuota > 0 && jurelAnualTotal > 0) {
    avancePct = Math.round((jurelAnualTotal / cuotas.totalJurelCuota) * 100);
  }

  // 3. Destino por descarga PAM
  const descargasPam: Array<Record<string, unknown>> = [];
  const destHeader = cells.find((x) => x.norm === 'barco' && cells.some((y) => y.r === x.r && y.norm.includes('anunciado')));
  if (destHeader) {
    const hr = destHeader.r;
    const hRow = grid[hr] || [];
    const dc = { barco: destHeader.c, fecha: -1, hora: -1, anunciado: -1, captura: -1, foodCorp: -1, islaQuihua: -1, landes: -1, congelado: -1 };
    for (let c = destHeader.c; c < hRow.length; c++) {
      const h = stripAccents(cellText(hRow[c]));
      if (h === 'fecha') dc.fecha = c;
      else if (h === 'hora') dc.hora = c;
      else if (h.includes('anunciado')) dc.anunciado = c;
      else if (h.includes('captura')) dc.captura = c;
      else if (h.includes('food')) dc.foodCorp = c;
      else if (h.includes('quihua')) dc.islaQuihua = c;
      else if (h.includes('landes')) dc.landes = c;
      else if (h.includes('congelado')) dc.congelado = c;
    }
    for (let r = hr + 1; r < Math.min(hr + 55, grid.length); r++) {
      const barco = cellText(getCell(r, dc.barco));
      const bNorm = stripAccents(barco);
      if (bNorm.startsWith('total')) break;
      if (!barco) continue;
      descargasPam.push({
        barco,
        fecha: dc.fecha >= 0 ? cellText(getCell(r, dc.fecha)) : '',
        hora: dc.hora >= 0 ? formatTimeCell(getCell(r, dc.hora)) : '',
        anunciado: dc.anunciado >= 0 ? parseChileanNumber(getCell(r, dc.anunciado)) : 0,
        capturaTon: dc.captura >= 0 ? parseChileanNumber(getCell(r, dc.captura)) : 0,
        foodCorp: dc.foodCorp >= 0 ? parseChileanNumber(getCell(r, dc.foodCorp)) : 0,
        islaQuihua: dc.islaQuihua >= 0 ? parseChileanNumber(getCell(r, dc.islaQuihua)) : 0,
        landes: dc.landes >= 0 ? parseChileanNumber(getCell(r, dc.landes)) : 0,
        congelado: dc.congelado >= 0 ? parseChileanNumber(getCell(r, dc.congelado)) : 0,
      });
    }
  }

  // 4. Acumulado Mensual Artesanales
  const artesanalesDiarios: Array<Record<string, unknown>> = [];
  const artesanalesTotales = {
    mesLota: 0, mesSVicente: 0, mesTtp: 0, mesJibia: 0, mesTotal: 0,
    anoLota: 0, anoSVicente: 0, anoTtp: 0, anoJibia: 0, anoTotal: 0,
  };
  const lotaHeader = cells.find((x) => x.norm === 'lota');
  if (lotaHeader) {
    const hr = lotaHeader.r;
    const hRow = grid[hr] || [];
    const ac = { fecha: Math.max(0, lotaHeader.c - 4), lota: lotaHeader.c, sVicente: -1, ttp: -1, jibia: -1, total: -1 };
    for (let c = lotaHeader.c + 1; c < Math.min(hRow.length, lotaHeader.c + 20); c++) {
      const h = stripAccents(cellText(hRow[c]));
      if (h.includes('vicente')) ac.sVicente = c;
      else if (h === 'ttp') ac.ttp = c;
      else if (h === 'jibia') ac.jibia = c;
      else if (h === 'total') { ac.total = c; break; }
    }
    for (let r = hr + 1; r < Math.min(hr + 42, grid.length); r++) {
      let label = '';
      for (let lc = Math.max(0, lotaHeader.c - 8); lc < lotaHeader.c; lc++) {
        const t = cellText(getCell(r, lc));
        if (t) { label = t; break; }
      }
      const norm = stripAccents(label);
      if (norm === 'mes' || norm.includes('total mes')) {
        artesanalesTotales.mesLota = parseChileanNumber(getCell(r, ac.lota));
        artesanalesTotales.mesSVicente = ac.sVicente >= 0 ? parseChileanNumber(getCell(r, ac.sVicente)) : 0;
        artesanalesTotales.mesTtp = ac.ttp >= 0 ? parseChileanNumber(getCell(r, ac.ttp)) : 0;
        artesanalesTotales.mesJibia = ac.jibia >= 0 ? parseChileanNumber(getCell(r, ac.jibia)) : 0;
        artesanalesTotales.mesTotal = ac.total >= 0 ? parseChileanNumber(getCell(r, ac.total)) : 0;
        continue;
      }
      if (norm === 'ano' || norm === 'año' || norm.includes('total ano')) {
        artesanalesTotales.anoLota = parseChileanNumber(getCell(r, ac.lota));
        artesanalesTotales.anoSVicente = ac.sVicente >= 0 ? parseChileanNumber(getCell(r, ac.sVicente)) : 0;
        artesanalesTotales.anoTtp = ac.ttp >= 0 ? parseChileanNumber(getCell(r, ac.ttp)) : 0;
        artesanalesTotales.anoJibia = ac.jibia >= 0 ? parseChileanNumber(getCell(r, ac.jibia)) : 0;
        artesanalesTotales.anoTotal = ac.total >= 0 ? parseChileanNumber(getCell(r, ac.total)) : 0;
        break;
      }
      if (/\d{1,2}[-/]\d{1,2}/.test(label) && artesanalesDiarios.length < 31) {
        artesanalesDiarios.push({
          fecha: label,
          lota: parseChileanNumber(getCell(r, ac.lota)),
          sVicente: ac.sVicente >= 0 ? parseChileanNumber(getCell(r, ac.sVicente)) : 0,
          ttp: ac.ttp >= 0 ? parseChileanNumber(getCell(r, ac.ttp)) : 0,
          jibia: ac.jibia >= 0 ? parseChileanNumber(getCell(r, ac.jibia)) : 0,
          total: ac.total >= 0 ? parseChileanNumber(getCell(r, ac.total)) : 0,
        });
      }
    }
  }

  // 5. Resumen Anual (ENERO..DICIEMBRE or ENE..DIC)
  const resumenAnual: Array<Record<string, unknown>> = [];
  const eneroCell = cells.find((x) => x.norm === 'enero' || x.norm === 'ene');
  if (eneroCell) {
    const startR = eneroCell.r;
    const mc = eneroCell.c;
    for (let r = startR; r < Math.min(startR + 18, grid.length); r++) {
      const mText = cellText(getCell(r, mc));
      const mNorm = stripAccents(mText);
      const mesNumero = MONTH_WORD_MAP[mNorm];
      if (!mesNumero) continue;

      const rowNums: number[] = [];
      for (let dc = 1; dc <= 12; dc++) {
        const v = getCell(r, mc + dc);
        if (v !== '' && v !== null && v !== undefined) {
          rowNums.push(parseChileanNumber(v));
        }
      }

      const directSum = [1, 2, 3, 4, 5, 6, 7, 8, 9].some((o) => getCell(r, mc + o) !== '');
      if (directSum && maxSpan <= 6) {
        resumenAnual.push({
          mes: mText.toUpperCase(),
          mesNumero,
          industrialJurel: parseChileanNumber(getCell(r, mc + 1)),
          industrialCaballa: parseChileanNumber(getCell(r, mc + 2)),
          industrialCongProcesado: parseChileanNumber(getCell(r, mc + 3)),
          otrosFA: parseChileanNumber(getCell(r, mc + 4)),
          artesanalJibia: parseChileanNumber(getCell(r, mc + 5)),
          artesanalJurel: parseChileanNumber(getCell(r, mc + 6)),
          artesanalMote: parseChileanNumber(getCell(r, mc + 7)),
          artesanalFA: parseChileanNumber(getCell(r, mc + 8)),
          artesanalSA: parseChileanNumber(getCell(r, mc + 9)),
        });
      } else {
        resumenAnual.push({
          mes: mText.toUpperCase(),
          mesNumero,
          industrialJurel: rowNums[0] || 0,
          industrialCaballa: rowNums[1] || 0,
          industrialCongProcesado: rowNums[2] || 0,
          otrosFA: rowNums[3] || 0,
          artesanalJibia: rowNums[4] || 0,
          artesanalJurel: rowNums[5] || 0,
          artesanalMote: rowNums[6] || 0,
          artesanalFA: rowNums[7] || 0,
          artesanalSA: rowNums[8] || 0,
        });
      }
    }
  }

  // 6. Flota Terceros
  const flotaTerceros: Array<Record<string, unknown>> = [];
  const corsarioCell = cells.find((x) => x.norm === 'corsario' || x.norm === 'bucanero');
  if (corsarioCell) {
    const fc = corsarioCell.c;
    let currentEmpresa = 'TERCEROS';
    const knownEmpresas = ['camanchaca', 'landes', 'blumar', 'litoral', 'orizon', 'lota protein', 'foodcorp', 'lazaro', 'pacificblu', 'alimar', 'pelicano'];
    for (let r = Math.max(0, corsarioCell.r - 2); r < Math.min(corsarioCell.r + 45, grid.length); r++) {
      for (let lc = Math.max(0, fc - 4); lc < fc; lc++) {
        const leftLabel = cellText(getCell(r, lc));
        const lNorm = stripAccents(leftLabel);
        if (lNorm && knownEmpresas.some((e) => lNorm.includes(e))) {
          currentEmpresa = leftLabel.toUpperCase();
        }
      }
      const barco = cellText(getCell(r, fc));
      const bNorm = stripAccents(barco);
      if (!barco || bNorm.includes('resumen') || /^\d+$/.test(barco)) continue;
      let estado = '';
      let cit = '';
      for (let rc = fc + 1; rc <= fc + 6; rc++) {
        const t = cellText(getCell(r, rc));
        if (!t) continue;
        if (!estado) estado = t;
        else if (!cit) { cit = t; break; }
      }
      if (estado || cit) {
        flotaTerceros.push({
          empresa: inferThirdPartyCompany(barco, currentEmpresa),
          barco,
          estadoPuerto: estado,
          citOFecha: cit,
        });
      }
    }
  }

  const sectionsFound =
    (pamFleet.length > 0 ? 1 : 0) +
    (resumenAnual.length >= 3 ? 1 : 0) +
    (artesanalesDiarios.length > 0 ? 1 : 0) +
    (descargasPam.length > 0 ? 1 : 0) +
    (totalIndustrialAnual > 0 || harinaTonMes > 0 || industrialJurelMes > 0 || totalArtesanalAnual > 0 ? 1 : 0);

  const totalIndMes =
    industrialJurelMes + industrialCaballaMes + industrialAsOtrosMes ||
    pamFleet.reduce((s, v) => s + Number(v.jurelMensual || 0) + Number(v.cabMensual || 0) + Number(v.otrosMensual || 0), 0);

  const totalArtMes =
    artesanalJibiaMes + artesanalJurelMes + artesanalMoteMes + artesanalAnchoaMes + artesanalFaMes ||
    artesanalesTotales.mesTotal;

  const computedIndAnual =
    totalIndustrialAnual ||
    pamFleet.reduce((s, v) => s + Number(v.totalAnual || 0), 0);

  const computedArtAnual =
    totalArtesanalAnual || artesanalesTotales.anoTotal;

  return {
    sectionsFound,
    data: {
      reportDate,
      prevDate,
      companyName,
      summary: {
        totalIndustrialMes: totalIndMes,
        totalArtesanalMes: totalArtMes,
        totalGeneralMes: totalIndMes + totalArtMes,
        avanceCuotaIndustrialPct: avancePct,
        totalIndustrialAnual: computedIndAnual,
        totalArtesanalAnual: computedArtAnual,
        totalGeneralAnual: computedIndAnual + computedArtAnual,
        harinaTonMes,
        harinaPctMes,
        harinaTonAno,
        harinaPctAno,
        aceiteTonMes,
        aceitePctMes,
        aceiteTonAno,
        aceitePctAno,
        congeladoMes,
        congeladoAnual,
      },
      capturasMes: {
        industrialJurel: industrialJurelMes,
        industrialCaballa: industrialCaballaMes,
        industrialAsOtros: industrialAsOtrosMes,
        artesanalJibia: artesanalJibiaMes,
        artesanalJurel: artesanalJurelMes,
        artesanalMote: artesanalMoteMes,
        artesanalAnchoaSComun: artesanalAnchoaMes,
        artesanalFaunaAcompanante: artesanalFaMes,
      },
      capturasAnuales: {
        jurel: jurelAnualTotal,
        caballa: caballaAnualTotal,
        asYOtros: asOtrosAnual,
        totalIndustrial: computedIndAnual,
        jibiaArtesanal: valAfter(['jibia artesanal']),
        artesanalJurel: valAfter(['artesanal jurel']),
        artesanalAS: valAfter(['artesanal a/s']),
        artesanalMote: valAfter(['artesanal mote']),
        artesanalFA: valAfter(['artesanal f/a']),
        totalArtesanal: computedArtAnual,
        totalAnual: computedIndAnual + computedArtAnual,
      },
      cuotas,
      pamFleet,
      descargasPam,
      artesanalesDiarios,
      artesanalesTotales,
      flotaTerceros,
      resumenAnual,
    },
  };
}

export function tryParseInfodiaExcelWithXlsx(
  xlsx: XlsxModule,
  bytes: Uint8Array,
  fileName: string
): Record<string, unknown> | null {
  const workbook = xlsx.read(bytes, { type: 'array', cellDates: true });
  if (!workbook.SheetNames.length) return null;

  let bestResult: { data: Record<string, unknown>; sectionsFound: number; nonEmpty: number } | null = null;

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    const grid = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '' });
    const nonEmpty = grid.reduce((acc, r) => acc + r.filter((v) => v !== '').length, 0);
    if (nonEmpty < 4) continue;

    const parsed = parseInfodiaGrid(grid, fileName, { xlsx });
    if (
      !bestResult ||
      parsed.sectionsFound > bestResult.sectionsFound ||
      (parsed.sectionsFound === bestResult.sectionsFound && nonEmpty > bestResult.nonEmpty)
    ) {
      bestResult = { ...parsed, nonEmpty };
    }
  }

  if (!bestResult) return null;
  if (bestResult.sectionsFound >= 1 || bestResult.nonEmpty >= 4) {
    return bestResult.data;
  }
  return null;
}

interface PdfSpan {
  str: string;
  norm: string;
  x: number;
  y: number;
}

function isNumericToken(s: string): boolean {
  return /^-?[\d.,\s%]+$/.test(s) && /\d/.test(s);
}

function nearestColIndex(x: number, colXs: number[], maxDist = 28): number {
  let bestIdx = -1;
  let bestDist = maxDist;
  for (let i = 0; i < colXs.length; i++) {
    const d = Math.abs(x - colXs[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export async function tryParseInfodiaPdfWithPdfJs(
  pdfjs: PdfJsLike,
  bytes: Uint8Array,
  fileName: string
): Promise<Record<string, unknown> | null> {
  const loadingTask = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
  const pdfDoc = await loadingTask.promise;

  const allSpans: PdfSpan[] = [];
  let maxY = 0;
  let yOffset = 0;

  for (let p = 1; p <= Math.min(pdfDoc.numPages, 4); p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    if (p === 1) maxY = viewport.height;
    const content = await page.getTextContent();
    for (const item of content.items as PdfJsTextItem[]) {
      const str = (item.str || '').trim();
      if (!str || !item.transform) continue;
      allSpans.push({
        str,
        norm: stripAccents(str),
        x: item.transform[4],
        y: item.transform[5] - yOffset,
      });
    }
    yOffset += viewport.height + 50;
  }

  if (allSpans.length === 0) return null;

  const sortedByY = [...allSpans].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<{ y: number; spans: PdfSpan[] }> = [];
  for (const span of sortedByY) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - span.y) <= 1.8) {
      last.spans.push(span);
    } else {
      rows.push({ y: span.y, spans: [span] });
    }
  }
  for (const r of rows) {
    r.spans.sort((a, b) => a.x - b.x);
  }

  const headerDates: string[] = [];
  for (const sp of allSpans.filter((s) => s.y >= maxY - 95)) {
    const iso = parseDateIso(sp.str);
    if (iso && !headerDates.includes(iso)) headerDates.push(iso);
  }
  headerDates.sort();
  const fileDate = inferDateFromFileName(fileName);
  const isSpecificFileDate = fileDate && !fileDate.endsWith('-01-01');
  const reportDate = isSpecificFileDate
    ? fileDate
    : headerDates.length
    ? headerDates[headerDates.length - 1]
    : fileDate || new Date().toISOString().slice(0, 10);
  const prevDate = headerDates.length >= 2 ? headerDates[0] : '';

  const alimarSpan = allSpans.find((s) => s.norm.includes('alimar'));
  const companyName = (alimarSpan ? alimarSpan.str : 'ALIMAR S.A.').slice(0, 120);

  // 1. PAM Fleet
  const pamFleet: Array<Record<string, unknown>> = [];
  const pamHdrSpan = allSpans.find(
    (s) => (s.norm === 'pam' || s.norm === 'nave' || s.norm === 'embarcacion') && s.x < 260 && s.y > maxY - 120
  );
  if (pamHdrSpan) {
    const hdrRowSpans = allSpans.filter((s) => Math.abs(s.y - pamHdrSpan.y) <= 2.5);
    const findHdrX = (pred: (n: string) => boolean) => hdrRowSpans.find((s) => pred(s.norm))?.x ?? -1;

    const pamX = pamHdrSpan.x;
    const patronX = findHdrX((n) => n.includes('patron'));
    const etdX = findHdrX((n) => n === 'etd');
    const qthX = findHdrX((n) => n === 'qth');
    const condX = findHdrX((n) => n.includes('condic'));
    const numColsX = [
      findHdrX((n) => n.includes('jurel') && n.includes('mens')),
      findHdrX((n) => n.includes('cab') && n.includes('mens')),
      findHdrX((n) => n.includes('otros') && n.includes('mens')),
      findHdrX((n) => n.includes('jurel') && n.includes('anual')),
      findHdrX((n) => n.includes('caballa') && n.includes('anual')),
      findHdrX((n) => n.includes('otros') && n.includes('anual')),
      findHdrX((n) => n.includes('total') && n.includes('anual')),
      findHdrX((n) => n.includes('mareas')),
    ];

    const pamRowSpans = allSpans
      .filter((s) => s.y < pamHdrSpan.y - 2 && s.y > pamHdrSpan.y - 80 && Math.abs(s.x - pamX) <= 14)
      .sort((a, b) => b.y - a.y);

    for (const pSpan of pamRowSpans) {
      if (isNumericToken(pSpan.str) || pSpan.norm.includes('total') || pSpan.norm.includes('captura')) break;
      const rowSpans = allSpans.filter((s) => Math.abs(s.y - pSpan.y) <= 1.8);
      const patronSpan = patronX >= 0 ? rowSpans.find((s) => Math.abs(s.x - patronX) <= 24) : undefined;
      const etdSpan = etdX >= 0 ? rowSpans.find((s) => Math.abs(s.x - etdX) <= 20) : undefined;
      const qthSpan = qthX >= 0 ? rowSpans.find((s) => Math.abs(s.x - qthX) <= 18) : undefined;

      const condMinX = condX >= 0 ? condX - 50 : 255;
      const condMaxX = (numColsX[0] >= 0 ? numColsX[0] : 392) - 28;
      const condSpans = allSpans
        .filter((s) => Math.abs(s.y - pSpan.y) <= 3.5 && s.x >= condMinX && s.x <= condMaxX && !isNumericToken(s.str))
        .sort((a, b) => b.y - a.y || a.x - b.x);

      const vals = [0, 0, 0, 0, 0, 0, 0, 0];
      for (const s of rowSpans) {
        if (!isNumericToken(s.str)) continue;
        const idx = nearestColIndex(s.x, numColsX, 22);
        if (idx >= 0) {
          vals[idx] = parseChileanNumber(s.str);
        }
      }

      if (patronSpan || condSpans.length > 0 || vals[6] > 0) {
        pamFleet.push({
          pam: pSpan.str,
          patron: patronSpan?.str || '',
          etd: etdSpan?.str || '',
          qth: qthSpan?.str || '',
          condicion: condSpans.map((c) => c.str).join(' ').trim(),
          jurelMensual: vals[0],
          cabMensual: vals[1],
          otrosMensual: vals[2],
          jurelAnual: vals[3],
          caballaAnual: vals[4],
          otrosAnual: vals[5],
          totalAnual: vals[6],
          mareasAnuales: Math.round(vals[7]),
        });
      }
    }
  }

  // 2. Left Monthly Capturas & Harina / Aceite / Congelado
  const capMesHdr = allSpans.find((s) => (s.norm === 'capturas' || s.norm === 'captura') && s.x < 250);
  let industrialJurelMes = 0;
  let industrialCaballaMes = 0;
  let industrialAsOtrosMes = 0;
  let artesanalJibiaMes = 0;
  let artesanalJurelMes = 0;
  let artesanalMoteMes = 0;
  let artesanalAnchoaMes = 0;
  let artesanalFaMes = 0;

  const findRowValueRight = (labelSpan: PdfSpan | undefined, maxDx = 70): number => {
    if (!labelSpan) return 0;
    const candidates = allSpans
      .filter(
        (s) =>
          Math.abs(s.y - labelSpan.y) <= 1.8 &&
          s.x > labelSpan.x + 2 &&
          s.x <= labelSpan.x + maxDx &&
          isNumericToken(s.str)
      )
      .sort((a, b) => a.x - b.x);
    return candidates.length ? parseChileanNumber(candidates[0].str) : 0;
  };

  if (capMesHdr) {
    const box = allSpans.filter(
      (s) => s.y <= capMesHdr.y && s.y >= capMesHdr.y - 60 && s.x >= capMesHdr.x - 20 && s.x <= capMesHdr.x + 70
    );
    const indJurel = box.find((s) => s.norm === 'jurel' && s.y >= capMesHdr.y - 14);
    const indCab = box.find((s) => s.norm === 'caballa');
    const indAs = box.find((s) => s.norm.includes('a/s y otros') || s.norm.includes('otros'));
    industrialJurelMes = findRowValueRight(indJurel, 65);
    industrialCaballaMes = findRowValueRight(indCab, 65);
    industrialAsOtrosMes = findRowValueRight(indAs, 65);

    const artJib = box.find((s) => s.norm === 'jibia');
    const artJur = box.find((s) => s.norm === 'jurel' && s.y < capMesHdr.y - 14);
    const artMot = box.find((s) => s.norm === 'mote');
    const artAnc = box.find((s) => s.norm.includes('anchoa') || s.norm.includes('s. comun'));
    const artFa = box.find((s) => s.norm.includes('fauna'));
    artesanalJibiaMes = findRowValueRight(artJib, 65);
    artesanalJurelMes = findRowValueRight(artJur, 65);
    artesanalMoteMes = findRowValueRight(artMot, 65);
    artesanalAnchoaMes = findRowValueRight(artAnc, 65);
    artesanalFaMes = findRowValueRight(artFa, 65);
  }

  let harinaTonMes = 0, harinaPctMes = 0, harinaTonAno = 0, harinaPctAno = 0;
  let aceiteTonMes = 0, aceitePctMes = 0, aceiteTonAno = 0, aceitePctAno = 0;
  let congeladoMes = 0, congeladoAnual = 0;

  const parseProdRow = (labelNorm: string) => {
    const lbl = allSpans.find((s) => s.norm.startsWith(labelNorm) && s.x < 250);
    if (!lbl) return [0, 0, 0, 0];
    const nums = allSpans
      .filter(
        (s) =>
          Math.abs(s.y - lbl.y) <= 1.8 &&
          s.x > lbl.x + 5 &&
          s.x < 240 &&
          isNumericToken(s.str)
      )
      .sort((a, b) => a.x - b.x)
      .map((s) => parseChileanNumber(s.str));
    return [nums[0] || 0, nums[1] || 0, nums[2] || 0, nums[3] || 0];
  };
  [harinaTonMes, harinaPctMes, harinaTonAno, harinaPctAno] = parseProdRow('total harina');
  [aceiteTonMes, aceitePctMes, aceiteTonAno, aceitePctAno] = parseProdRow('total aceite');

  const congMesHdr = allSpans.find((s) => s.norm.includes('congelado mes'));
  if (congMesHdr) {
    const val = allSpans
      .filter((s) => s.y < congMesHdr.y && s.y >= congMesHdr.y - 16 && Math.abs(s.x - congMesHdr.x) <= 22 && isNumericToken(s.str))
      .sort((a, b) => b.y - a.y)[0];
    if (val) congeladoMes = parseChileanNumber(val.str);
  }
  const congAnoHdr = allSpans.find((s) => s.norm.includes('congelado anual'));
  if (congAnoHdr) {
    const val = allSpans
      .filter((s) => s.y < congAnoHdr.y && s.y >= congAnoHdr.y - 16 && Math.abs(s.x - congAnoHdr.x) <= 22 && isNumericToken(s.str))
      .sort((a, b) => b.y - a.y)[0];
    if (val) congeladoAnual = parseChileanNumber(val.str);
  }

  // 3. Center Annual Capturas & Cuotas box
  const capAnualHdr =
    allSpans.find((s) => s.norm.startsWith('capturas 20')) ||
    allSpans.find((s) => s.norm.startsWith('capturas') && s.x >= 380);
  const capAnualXMin = capAnualHdr ? capAnualHdr.x - 25 : 400;
  const capAnualXMax = capAnualHdr ? capAnualHdr.x + 65 : 488;
  const capAnualBox = allSpans.filter(
    (s) => s.x >= capAnualXMin && s.x <= capAnualXMax && s.y <= (capAnualHdr?.y ?? 500) && s.y >= (capAnualHdr?.y ?? 500) - 65
  );
  const valInCapAnual = (patterns: string[]) => {
    const lbl = capAnualBox.find((s) => patterns.some((p) => s.norm === p || s.norm.startsWith(p)));
    return findRowValueRight(lbl, 60);
  };

  const jurelAnualTotal = valInCapAnual(['jurel']) || pamFleet.reduce((s, v) => s + Number(v.jurelAnual || 0), 0);
  const caballaAnualTotal = valInCapAnual(['caballa']) || pamFleet.reduce((s, v) => s + Number(v.caballaAnual || 0), 0);
  const asOtrosAnual = valInCapAnual(['a/s y otros']);
  const totalIndustrialAnual = valInCapAnual(['total industrial']) || pamFleet.reduce((s, v) => s + Number(v.totalAnual || 0), 0);
  const jibiaArtesanalAnual = valInCapAnual(['jibia artesanal']);
  const artesanalJurelAnual = valInCapAnual(['artesanal jurel']);
  const artesanalASAnual = valInCapAnual(['artesanal a/s']);
  const artesanalMoteAnual = valInCapAnual(['artesanal mote']);
  const artesanalFAAnual = valInCapAnual(['artesanal f/a']);
  const totalArtesanalAnual = valInCapAnual(['total artesanal']);
  const totalAnualReport = valInCapAnual(['anual']) || totalIndustrialAnual + totalArtesanalAnual;

  const cuotasHdr = allSpans.find((s) => s.norm.includes('cuotas asignadas'));
  const cuotasXMin = cuotasHdr ? cuotasHdr.x - 15 : 485;
  const cuotasXMax = cuotasHdr ? cuotasHdr.x + 85 : 580;
  const cuotasBox = allSpans.filter(
    (s) => s.x >= cuotasXMin && s.x <= cuotasXMax && s.y <= (cuotasHdr?.y ?? 500) && s.y >= (cuotasHdr?.y ?? 500) - 75
  );
  const valInCuotas = (patterns: string[], exactOnly = false) => {
    const lbl = cuotasBox.find((s) =>
      patterns.some((p) => (exactOnly ? s.norm === p : s.norm === p || s.norm.startsWith(p)))
    );
    return findRowValueRight(lbl, 75);
  };
  const cuotasPorPescarRows = cuotasBox
    .filter((s) => s.norm === 'por pescar')
    .sort((a, b) => b.y - a.y);

  const cuotaAIIIIVLbl =
    cuotasBox.find((s) => s.norm.startsWith('cuota a iii') || s.norm.startsWith('cuota a/s iii')) ||
    cuotasBox.find((s) => s.norm === 'cuota a');

  const cuotas = {
    cuotaJurelLtpAB: valInCuotas(['cuota jurel ltp']),
    jurelOropPs: valInCuotas(['jurel orop']),
    totalJurelCuota: valInCuotas(['total jurel']),
    porPescarJurel: cuotasPorPescarRows.length >= 1 ? findRowValueRight(cuotasPorPescarRows[0], 75) : 0,
    cuotaAsVX: valInCuotas(['cuota a/s']),
    cuotaAIIIIV: findRowValueRight(cuotaAIIIIVLbl, 75),
    porPescarAs: valInCuotas(['por pescar a/s']),
    cuotaArtesanalRae: valInCuotas(['cuota artesanal rae']),
    artesanalCesionIndustrial: valInCuotas(['artesanal cesion']),
    artesanalCompra: valInCuotas(['artesanal compra']),
    totalArtesanalSA: valInCuotas(['total artesanal s/a']),
    porPescarArtesanal: cuotasPorPescarRows.length >= 2 ? findRowValueRight(cuotasPorPescarRows[cuotasPorPescarRows.length - 1], 75) : 0,
  };

  let avancePct = 0;
  const avanceHdr = allSpans.find((s) => s.norm.includes('avance cuota'));
  if (avanceHdr) {
    const pctSpan = allSpans.find(
      (s) =>
        s.y < avanceHdr.y &&
        s.y >= avanceHdr.y - 30 &&
        Math.abs(s.x - avanceHdr.x) <= 28 &&
        s.str.includes('%')
    );
    if (pctSpan) avancePct = Math.round(parseChileanNumber(pctSpan.str));
  }
  if (!avancePct && cuotas.totalJurelCuota > 0 && jurelAnualTotal > 0) {
    avancePct = Math.round((jurelAnualTotal / cuotas.totalJurelCuota) * 100);
  }

  // 4. Destino por descarga PAM
  const descargasPam: Array<Record<string, unknown>> = [];
  const destBarcoHdr = allSpans.find(
    (s) => s.norm === 'barco' && allSpans.some((y) => Math.abs(y.y - s.y) <= 2 && y.norm.includes('anunciado'))
  );
  if (destBarcoHdr) {
    const hdrRow = allSpans.filter((s) => Math.abs(s.y - destBarcoHdr.y) <= 2);
    const colDefs = [
      { key: 'barco', x: destBarcoHdr.x },
      { key: 'fecha', x: hdrRow.find((s) => s.norm === 'fecha')?.x ?? -1 },
      { key: 'hora', x: hdrRow.find((s) => s.norm === 'hora')?.x ?? -1 },
      { key: 'anunciado', x: hdrRow.find((s) => s.norm.includes('anunciado'))?.x ?? -1 },
      { key: 'capturaTon', x: hdrRow.find((s) => s.norm.includes('captura'))?.x ?? -1 },
      { key: 'foodCorp', x: hdrRow.find((s) => s.norm.includes('food'))?.x ?? -1 },
      { key: 'islaQuihua', x: hdrRow.find((s) => s.norm.includes('quihua'))?.x ?? -1 },
      { key: 'landes', x: hdrRow.find((s) => s.norm.includes('landes'))?.x ?? -1 },
      { key: 'congelado', x: hdrRow.find((s) => s.norm.includes('congelado'))?.x ?? -1 },
    ];
    const colXs = colDefs.map((c) => c.x);

    const destRows = rows.filter(
      (r) =>
        r.y < destBarcoHdr.y - 2 &&
        r.y >= destBarcoHdr.y - 170 &&
        r.spans.some((s) => s.x >= destBarcoHdr.x - 16 && s.x <= destBarcoHdr.x + 15)
    );
    for (const r of destRows) {
      const barcoSpan = r.spans.find((s) => Math.abs(s.x - destBarcoHdr.x) <= 16 && !isNumericToken(s.str));
      if (!barcoSpan) continue;
      if (barcoSpan.norm.startsWith('total')) break;

      const rowObj: Record<string, unknown> = {
        barco: barcoSpan.str,
        fecha: '',
        hora: '',
        anunciado: 0,
        capturaTon: 0,
        foodCorp: 0,
        islaQuihua: 0,
        landes: 0,
        congelado: 0,
      };
      for (const sp of r.spans) {
        if (sp === barcoSpan) continue;
        if (sp.x < destBarcoHdr.x - 10 || sp.x > (colXs[8] > 0 ? colXs[8] + 35 : 610)) continue;
        const idx = nearestColIndex(sp.x, colXs, 24);
        if (idx <= 0) continue;
        const key = colDefs[idx].key;
        if (key === 'fecha' || key === 'hora') {
          rowObj[key] = sp.str;
        } else if (isNumericToken(sp.str)) {
          rowObj[key] = parseChileanNumber(sp.str);
        }
      }
      descargasPam.push(rowObj);
    }
  }

  // 5. Acumulado mensual artesanales
  const artesanalesDiarios: Array<Record<string, unknown>> = [];
  const artesanalesTotales = {
    mesLota: 0, mesSVicente: 0, mesTtp: 0, mesJibia: 0, mesTotal: 0,
    anoLota: 0, anoSVicente: 0, anoTtp: 0, anoJibia: 0, anoTotal: 0,
  };
  const lotaHdr = allSpans.find((s) => s.norm === 'lota');
  if (lotaHdr) {
    const hdrRow = allSpans.filter((s) => Math.abs(s.y - lotaHdr.y) <= 2);
    const colXs = [
      lotaHdr.x,
      hdrRow.find((s) => s.norm.includes('vicente'))?.x ?? -1,
      hdrRow.find((s) => s.norm === 'ttp')?.x ?? -1,
      hdrRow.find((s) => s.norm === 'jibia')?.x ?? -1,
      hdrRow.find((s) => s.norm === 'total')?.x ?? -1,
    ];
    const minNumX = lotaHdr.x - 16;
    const maxNumX = (colXs[4] > 0 ? colXs[4] : lotaHdr.x + 140) + 20;

    const artRows = rows.filter((r) => r.y < lotaHdr.y - 2 && r.y >= lotaHdr.y - 175);
    for (const r of artRows) {
      const leftSpan = r.spans.find((s) => s.x >= lotaHdr.x - 36 && s.x < lotaHdr.x - 8);
      if (!leftSpan) continue;
      const vals = [0, 0, 0, 0, 0];
      for (const sp of r.spans) {
        if (sp.x >= minNumX && sp.x <= maxNumX && isNumericToken(sp.str)) {
          const idx = nearestColIndex(sp.x, colXs, 22);
          if (idx >= 0) vals[idx] = parseChileanNumber(sp.str);
        }
      }
      if (leftSpan.norm === 'mes' || leftSpan.norm.includes('total mes')) {
        artesanalesTotales.mesLota = vals[0];
        artesanalesTotales.mesSVicente = vals[1];
        artesanalesTotales.mesTtp = vals[2];
        artesanalesTotales.mesJibia = vals[3];
        artesanalesTotales.mesTotal = vals[4];
        continue;
      }
      if (leftSpan.norm === 'ano' || leftSpan.norm === 'año' || leftSpan.norm.includes('total ano')) {
        artesanalesTotales.anoLota = vals[0];
        artesanalesTotales.anoSVicente = vals[1];
        artesanalesTotales.anoTtp = vals[2];
        artesanalesTotales.anoJibia = vals[3];
        artesanalesTotales.anoTotal = vals[4];
        break;
      }
      if (/^\d{1,2}[-/]\d{1,2}/.test(leftSpan.str) && artesanalesDiarios.length < 31) {
        artesanalesDiarios.push({
          fecha: leftSpan.str,
          lota: vals[0],
          sVicente: vals[1],
          ttp: vals[2],
          jibia: vals[3],
          total: vals[4],
        });
      }
    }
  }

  // 6. Resumen Anual (ENERO..DICIEMBRE)
  const resumenAnual: Array<Record<string, unknown>> = [];
  const eneroSpan = allSpans.find((s) => s.norm === 'enero' || s.norm === 'ene');
  const resumenHdrSpan = allSpans.find((s) => s.norm.startsWith('resumen 20'));
  if (eneroSpan) {
    const totalRowSpan = allSpans.find(
      (s) => s.norm === 'total' && Math.abs(s.x - eneroSpan.x) <= 12 && s.y < eneroSpan.y
    );
    let resColXs: number[] = [];
    if (totalRowSpan) {
      resColXs = allSpans
        .filter((s) => Math.abs(s.y - totalRowSpan.y) <= 1.8 && s.x > eneroSpan.x + 15 && isNumericToken(s.str))
        .sort((a, b) => a.x - b.x)
        .map((s) => s.x);
    }
    if (resColXs.length !== 9) {
      const hdrSpans = allSpans
        .filter((s) => s.y > eneroSpan.y + 4 && s.y <= eneroSpan.y + 13 && s.x > eneroSpan.x + 15)
        .sort((a, b) => a.x - b.x);
      const dedupXs: number[] = [];
      for (const h of hdrSpans) {
        if (!dedupXs.length || Math.abs(h.x - dedupXs[dedupXs.length - 1]) > 10) {
          dedupXs.push(h.x);
        }
      }
      if (dedupXs.length === 9) resColXs = dedupXs;
    }

    const resRows = rows
      .filter((r) => r.y <= eneroSpan.y + 2 && r.y >= eneroSpan.y - 75)
      .sort((a, b) => b.y - a.y);

    for (const r of resRows) {
      const mSpan = r.spans.find((s) => Math.abs(s.x - eneroSpan.x) <= 12);
      if (!mSpan) continue;
      const mesNumero = MONTH_WORD_MAP[mSpan.norm];
      if (!mesNumero) continue;

      const vals = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      const numSpans = r.spans.filter((s) => s.x > eneroSpan.x + 15 && isNumericToken(s.str));
      if (resColXs.length === 9) {
        for (const sp of numSpans) {
          const idx = nearestColIndex(sp.x, resColXs, 18);
          if (idx >= 0) vals[idx] = parseChileanNumber(sp.str);
        }
      } else {
        numSpans.forEach((sp, i) => {
          if (i < 9) vals[i] = parseChileanNumber(sp.str);
        });
      }

      resumenAnual.push({
        mes: mSpan.str.toUpperCase(),
        mesNumero,
        industrialJurel: vals[0],
        industrialCaballa: vals[1],
        industrialCongProcesado: vals[2],
        otrosFA: vals[3],
        artesanalJibia: vals[4],
        artesanalJurel: vals[5],
        artesanalMote: vals[6],
        artesanalFA: vals[7],
        artesanalSA: vals[8],
      });
    }
  }

  // 7. Flota Terceros
  const flotaTerceros: Array<Record<string, unknown>> = [];
  const corsarioSpan = allSpans.find((s) => s.norm === 'corsario' || s.norm === 'bucanero');
  if (corsarioSpan) {
    const fcX = corsarioSpan.x;
    const minY = (resumenHdrSpan ? resumenHdrSpan.y + 12 : eneroSpan ? eneroSpan.y + 30 : 365);
    const fleetRows = rows
      .filter((r) => r.y <= corsarioSpan.y + 12 && r.y >= minY)
      .sort((a, b) => b.y - a.y);

    let currentEmpresa = 'TERCEROS';
    const knownEmpresas = ['camanchaca', 'landes', 'blumar', 'litoral', 'orizon', 'lota protein', 'foodcorp', 'lazaro', 'pacificblu', 'alimar'];

    for (const r of fleetRows) {
      const empSpan = r.spans.find((s) => s.x >= fcX - 45 && s.x < fcX - 10 && !isNumericToken(s.str));
      if (empSpan && knownEmpresas.some((e) => empSpan.norm.includes(e))) {
        currentEmpresa = empSpan.str.toUpperCase();
      }
      const barcoSpan = r.spans.find((s) => Math.abs(s.x - fcX) <= 14 && !isNumericToken(s.str));
      if (!barcoSpan || barcoSpan.norm.includes('resumen') || barcoSpan.norm.includes('total')) continue;

      const rightSpans = r.spans.filter((s) => s.x > fcX + 15);
      const estadoSpan = rightSpans.find((s) => s.x < fcX + 65);
      const citSpans = rightSpans.filter((s) => s.x >= fcX + 65);

      if (estadoSpan || citSpans.length) {
        flotaTerceros.push({
          empresa: inferThirdPartyCompany(barcoSpan.str, currentEmpresa),
          barco: barcoSpan.str,
          estadoPuerto: estadoSpan?.str || '',
          citOFecha: citSpans.map((c) => c.str).join(' ').trim(),
        });
      }
    }
  }

  const sectionsFound =
    (pamFleet.length > 0 ? 1 : 0) +
    (resumenAnual.length >= 3 ? 1 : 0) +
    (artesanalesDiarios.length > 0 ? 1 : 0) +
    (descargasPam.length > 0 ? 1 : 0) +
    (totalIndustrialAnual > 0 || harinaTonMes > 0 || industrialJurelMes > 0 || totalArtesanalAnual > 0 ? 1 : 0);

  if (sectionsFound === 0) return null;

  const totalIndMes =
    industrialJurelMes + industrialCaballaMes + industrialAsOtrosMes ||
    pamFleet.reduce((s, v) => s + Number(v.jurelMensual || 0) + Number(v.cabMensual || 0) + Number(v.otrosMensual || 0), 0);
  const totalArtMes =
    artesanalJibiaMes + artesanalJurelMes + artesanalMoteMes + artesanalAnchoaMes + artesanalFaMes ||
    artesanalesTotales.mesTotal;
  const computedArtAnual = totalArtesanalAnual || artesanalesTotales.anoTotal;

  return {
    reportDate,
    prevDate,
    companyName,
    summary: {
      totalIndustrialMes: totalIndMes,
      totalArtesanalMes: totalArtMes,
      totalGeneralMes: totalIndMes + totalArtMes,
      avanceCuotaIndustrialPct: avancePct,
      totalIndustrialAnual,
      totalArtesanalAnual: computedArtAnual,
      totalGeneralAnual: totalAnualReport || totalIndustrialAnual + computedArtAnual,
      harinaTonMes,
      harinaPctMes,
      harinaTonAno,
      harinaPctAno,
      aceiteTonMes,
      aceitePctMes,
      aceiteTonAno,
      aceitePctAno,
      congeladoMes,
      congeladoAnual,
    },
    capturasMes: {
      industrialJurel: industrialJurelMes,
      industrialCaballa: industrialCaballaMes,
      industrialAsOtros: industrialAsOtrosMes,
      artesanalJibia: artesanalJibiaMes,
      artesanalJurel: artesanalJurelMes,
      artesanalMote: artesanalMoteMes,
      artesanalAnchoaSComun: artesanalAnchoaMes,
      artesanalFaunaAcompanante: artesanalFaMes,
    },
    capturasAnuales: {
      jurel: jurelAnualTotal,
      caballa: caballaAnualTotal,
      asYOtros: asOtrosAnual,
      totalIndustrial: totalIndustrialAnual,
      jibiaArtesanal: jibiaArtesanalAnual,
      artesanalJurel: artesanalJurelAnual,
      artesanalAS: artesanalASAnual,
      artesanalMote: artesanalMoteAnual,
      artesanalFA: artesanalFAAnual,
      totalArtesanal: computedArtAnual,
      totalAnual: totalAnualReport || totalIndustrialAnual + computedArtAnual,
    },
    cuotas,
    pamFleet,
    descargasPam,
    artesanalesDiarios,
    artesanalesTotales,
    flotaTerceros,
    resumenAnual,
  };
}

function safeNum(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '').replace('%', '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function safeStr(val: unknown, maxLen = 180): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function normalizeInfodiaReport(
  raw: Record<string, unknown>,
  fileName: string,
  format: 'pdf' | 'excel'
): InfodiaReportPayload {
  let reportDate = safeStr(raw.reportDate, 16);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
    reportDate = inferDateFromFileName(fileName) || new Date().toISOString().slice(0, 10);
  }
  const [yStr, mStr, dStr] = reportDate.split('-');
  const year = Math.min(2100, Math.max(2020, Number(yStr) || 2026));
  const month = Math.min(12, Math.max(1, Number(mStr) || 1));
  const day = Math.min(31, Math.max(1, Number(dStr) || 1));

  const s = (raw.summary as Record<string, unknown>) || {};
  const cm = (raw.capturasMes as Record<string, unknown>) || {};
  const ca = (raw.capturasAnuales as Record<string, unknown>) || {};
  const cu = (raw.cuotas as Record<string, unknown>) || {};
  const at = (raw.artesanalesTotales as Record<string, unknown>) || {};

  const pamFleet = Array.isArray(raw.pamFleet)
    ? raw.pamFleet.slice(0, 30).map((r: Record<string, unknown>) => {
        const cond = safeStr(r?.condicion, 200);
        const qth = normalizePamQthCode(safeStr(r?.qth, 60), cond);
        return {
          pam: normalizePamCanonicalName(safeStr(r?.pam, 60)),
          patron: safeStr(r?.patron, 80),
          etd: safeStr(r?.etd, 40),
          qth,
          condicion: cond,
          jurelMensual: safeNum(r?.jurelMensual),
          cabMensual: safeNum(r?.cabMensual),
          otrosMensual: safeNum(r?.otrosMensual),
          jurelAnual: safeNum(r?.jurelAnual),
          caballaAnual: safeNum(r?.caballaAnual),
          otrosAnual: safeNum(r?.otrosAnual),
          totalAnual: safeNum(r?.totalAnual),
          mareasAnuales: Math.round(safeNum(r?.mareasAnuales)),
        };
      })
    : [];

  const descargasPam = Array.isArray(raw.descargasPam)
    ? raw.descargasPam.slice(0, 60).map((r: Record<string, unknown>) => ({
        barco: normalizePamCanonicalName(safeStr(r?.barco, 60)),
        fecha: safeStr(r?.fecha, 24),
        hora: safeStr(r?.hora, 16),
        anunciado: safeNum(r?.anunciado),
        capturaTon: safeNum(r?.capturaTon),
        foodCorp: safeNum(r?.foodCorp),
        islaQuihua: safeNum(r?.islaQuihua),
        landes: safeNum(r?.landes),
        congelado: safeNum(r?.congelado),
      }))
    : [];

  const artesanalesDiarios = Array.isArray(raw.artesanalesDiarios)
    ? raw.artesanalesDiarios.slice(0, 35).map((r: Record<string, unknown>) => ({
        fecha: safeStr(r?.fecha, 24),
        lota: safeNum(r?.lota),
        sVicente: safeNum(r?.sVicente),
        ttp: safeNum(r?.ttp),
        jibia: safeNum(r?.jibia),
        total: safeNum(r?.total),
      }))
    : [];

  const flotaTerceros = Array.isArray(raw.flotaTerceros)
    ? raw.flotaTerceros.slice(0, 100).map((r: Record<string, unknown>) => {
        const barco = safeStr(r?.barco, 60);
        const rawEmpresa = safeStr(r?.empresa, 60);
        return {
          empresa: inferThirdPartyCompany(barco, rawEmpresa),
          barco,
          estadoPuerto: safeStr(r?.estadoPuerto, 40),
          citOFecha: safeStr(r?.citOFecha, 60),
        };
      })
    : [];

  const resumenAnual = Array.isArray(raw.resumenAnual)
    ? raw.resumenAnual.slice(0, 15).map((r: Record<string, unknown>, idx: number) => ({
        mes: safeStr(r?.mes, 24),
        mesNumero: Math.min(12, Math.max(1, Math.round(safeNum(r?.mesNumero)) || idx + 1)),
        industrialJurel: safeNum(r?.industrialJurel),
        industrialCaballa: safeNum(r?.industrialCaballa),
        industrialCongProcesado: safeNum(r?.industrialCongProcesado),
        otrosFA: safeNum(r?.otrosFA),
        artesanalJibia: safeNum(r?.artesanalJibia),
        artesanalJurel: safeNum(r?.artesanalJurel),
        artesanalMote: safeNum(r?.artesanalMote),
        artesanalFA: safeNum(r?.artesanalFA),
        artesanalSA: safeNum(r?.artesanalSA),
      }))
    : [];

  return {
    reportId: reportDate,
    reportDate,
    prevDate: safeStr(raw.prevDate, 16),
    year,
    month,
    day,
    sourceFileName: safeStr(fileName, 200) || `INFODIA_${reportDate}`,
    sourceFormat: format,
    companyName: safeStr(raw.companyName, 120) || 'ALIMAR S.A.',
    summary: {
      totalIndustrialMes: safeNum(s.totalIndustrialMes),
      totalArtesanalMes: safeNum(s.totalArtesanalMes),
      totalGeneralMes: safeNum(s.totalGeneralMes),
      avanceCuotaIndustrialPct: safeNum(s.avanceCuotaIndustrialPct),
      totalIndustrialAnual: safeNum(s.totalIndustrialAnual),
      totalArtesanalAnual: safeNum(s.totalArtesanalAnual),
      totalGeneralAnual: safeNum(s.totalGeneralAnual),
      harinaTonMes: safeNum(s.harinaTonMes),
      harinaPctMes: safeNum(s.harinaPctMes),
      harinaTonAno: safeNum(s.harinaTonAno),
      harinaPctAno: safeNum(s.harinaPctAno),
      aceiteTonMes: safeNum(s.aceiteTonMes),
      aceitePctMes: safeNum(s.aceitePctMes),
      aceiteTonAno: safeNum(s.aceiteTonAno),
      aceitePctAno: safeNum(s.aceitePctAno),
      congeladoMes: safeNum(s.congeladoMes),
      congeladoAnual: safeNum(s.congeladoAnual),
    },
    capturasMes: {
      industrialJurel: safeNum(cm.industrialJurel),
      industrialCaballa: safeNum(cm.industrialCaballa),
      industrialAsOtros: safeNum(cm.industrialAsOtros),
      artesanalJibia: safeNum(cm.artesanalJibia),
      artesanalJurel: safeNum(cm.artesanalJurel),
      artesanalMote: safeNum(cm.artesanalMote),
      artesanalAnchoaSComun: safeNum(cm.artesanalAnchoaSComun),
      artesanalFaunaAcompanante: safeNum(cm.artesanalFaunaAcompanante),
    },
    capturasAnuales: {
      jurel: safeNum(ca.jurel),
      caballa: safeNum(ca.caballa),
      asYOtros: safeNum(ca.asYOtros),
      totalIndustrial: safeNum(ca.totalIndustrial),
      jibiaArtesanal: safeNum(ca.jibiaArtesanal),
      artesanalJurel: safeNum(ca.artesanalJurel),
      artesanalAS: safeNum(ca.artesanalAS),
      artesanalMote: safeNum(ca.artesanalMote),
      artesanalFA: safeNum(ca.artesanalFA),
      totalArtesanal: safeNum(ca.totalArtesanal),
      totalAnual: safeNum(ca.totalAnual),
    },
    cuotas: {
      cuotaJurelLtpAB: safeNum(cu.cuotaJurelLtpAB),
      jurelOropPs: safeNum(cu.jurelOropPs),
      totalJurelCuota: safeNum(cu.totalJurelCuota),
      porPescarJurel: safeNum(cu.porPescarJurel),
      cuotaAsVX: safeNum(cu.cuotaAsVX),
      cuotaAIIIIV: safeNum(cu.cuotaAIIIIV),
      porPescarAs: safeNum(cu.porPescarAs),
      cuotaArtesanalRae: safeNum(cu.cuotaArtesanalRae),
      artesanalCesionIndustrial: safeNum(cu.artesanalCesionIndustrial),
      artesanalCompra: safeNum(cu.artesanalCompra),
      totalArtesanalSA: safeNum(cu.totalArtesanalSA),
      porPescarArtesanal: safeNum(cu.porPescarArtesanal),
    },
    pamFleet,
    descargasPam,
    artesanalesDiarios,
    artesanalesTotales: {
      mesLota: safeNum(at.mesLota),
      mesSVicente: safeNum(at.mesSVicente),
      mesTtp: safeNum(at.mesTtp),
      mesJibia: safeNum(at.mesJibia),
      mesTotal: safeNum(at.mesTotal),
      anoLota: safeNum(at.anoLota),
      anoSVicente: safeNum(at.anoSVicente),
      anoTtp: safeNum(at.anoTtp),
      anoJibia: safeNum(at.anoJibia),
      anoTotal: safeNum(at.anoTotal),
    },
    flotaTerceros,
    resumenAnual,
  };
}

const VESSEL_TO_PESQUERA: Array<{ company: string; vessels: string[] }> = [
  { company: 'CAMANCHACA', vessels: ['CORSARIO', 'BUCANERO', 'MARIA JOSE', 'PELICANO', 'PEHUENCO', 'ALBIMER'] },
  { company: 'LANDES', vessels: ['DON BORIS', 'CORAL', 'DON TITO'] },
  { company: 'BLUMAR', vessels: ['ERIKA', 'DON ALFONSO', 'COBRA', 'DON EDMUNDO', 'YELCHO', 'RAPA NUI'] },
  { company: 'LITORAL', vessels: ['TOYITA', 'JAVIER'] },
  { company: 'ORIZON', vessels: ['SAN JOSE', 'VENTISQUERO', 'DON JULIO', 'LONCO', 'LIDER', 'CENTINELA I', 'CENTINELA', 'PIONERO I', 'PIONERO', 'VESTERVEG'] },
  { company: 'LOTA PROTEIN', vessels: ['STA MARIA', 'SANTA MARIA'] },
  { company: 'FOODCORP', vessels: ['CAZADOR', 'ALF', 'RUTH', 'TALBOR'] },
  { company: 'LAZARO', vessels: ['GUANAYE 2', 'GUANAYE II', 'GUANAYE'] },
];

function inferThirdPartyCompany(barco: string, fallbackEmpresa: string): string {
  const bNorm = stripAccents(barco).replace(/[.\-_]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  if (bNorm) {
    for (const entry of VESSEL_TO_PESQUERA) {
      if (entry.vessels.some((v) => bNorm === v || bNorm.includes(v) || v.includes(bNorm))) {
        return entry.company;
      }
    }
  }
  return fallbackEmpresa || 'TERCEROS';
}

