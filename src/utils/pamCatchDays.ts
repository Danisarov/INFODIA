import type { InfodiaReportDoc } from '../types/infodia';
import { normalizePamCanonicalName } from './pamColors';

export interface PamLandingDayEntry {
  vessel: string;
  capturaTon: number;
  hora: string;
  sourceReportDate: string;
}

export interface PamOnboardDayEntry {
  vessel: string;
  ton: number | null;
  condicion: string;
}

export interface DayPamCatchInfo {
  isoDate: string;
  hasLanding: boolean;
  hasOnboardCatch: boolean;
  hasAnyCatch: boolean;
  totalLandingTon: number;
  totalOnboardTon: number;
  landings: PamLandingDayEntry[];
  onboard: PamOnboardDayEntry[];
}

/**
 * Converts dates from INFODIA tables (YYYY-MM-DD, DD-MM-YY, DD/MM/YYYY, DD-MM)
 * into a normalized YYYY-MM-DD string using fallbackYear when the year is omitted.
 */
export function resolveInfodiaRawDateToIso(
  rawDate: string | undefined | null,
  fallbackYear: number
): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = fallbackYear;
    if (dmyMatch[3]) {
      const rawY = Number(dmyMatch[3]);
      y = rawY < 100 ? 2000 + rawY : rawY;
    }
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

function parseTonFromText(raw: string): number {
  const cleaned = raw.trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, '')) || 0;
  }
  const normalized = cleaned.replace(/\./g, (m, offset, str) => {
    // Keep last decimal point if no comma is present
    if (!str.includes(',') && offset === str.lastIndexOf('.')) return '.';
    return '';
  }).replace(',', '.');
  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) ? val : 0;
}

function extractOnboardCatchFromCondicion(
  condicion: string | undefined | null
): { hasCatch: boolean; ton: number | null } {
  if (!condicion) return { hasCatch: false, ton: null };
  const norm = condicion
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!norm) return { hasCatch: false, ton: null };

  // Explicit "CON 240TON", "CON 320,5 T", "CON 150 TN", "CON 400 TONELADAS"
  const tonMatch = norm.match(
    /\bCON\s+(\d+(?:[.,]\d+)?)\s*(?:TON(?:ELADAS?)?|TN|T(?![A-Z]))/i
  );
  if (tonMatch) {
    const ton = parseTonFromText(tonMatch[1]);
    if (ton > 0) {
      return { hasCatch: true, ton };
    }
    return { hasCatch: false, ton: null };
  }

  if (norm.includes('SIN PESCA')) {
    return { hasCatch: false, ton: null };
  }

  if (/\bCON\s+PESCA\b/.test(norm)) {
    return { hasCatch: true, ton: null };
  }

  return { hasCatch: false, ton: null };
}

/**
 * Builds a Map<YYYY-MM-DD, DayPamCatchInfo> across all loaded INFODIA reports.
 * - Real PAM landings (descargasPam with capturaTon > 0) are matched to their exact discharge date
 *   and deduplicated across consecutive reports (preferring the newest report's entry).
 * - Onboard PAM catches reported in pamFleet.condicion (e.g. "CON 240TON") are matched to report.reportDate.
 */
export function buildPamCatchByDateMap(
  reports: InfodiaReportDoc[]
): Map<string, DayPamCatchInfo> {
  const result = new Map<string, DayPamCatchInfo>();

  const ensureDay = (iso: string): DayPamCatchInfo => {
    let existing = result.get(iso);
    if (!existing) {
      existing = {
        isoDate: iso,
        hasLanding: false,
        hasOnboardCatch: false,
        hasAnyCatch: false,
        totalLandingTon: 0,
        totalOnboardTon: 0,
        landings: [],
        onboard: [],
      };
      result.set(iso, existing);
    }
    return existing;
  };

  // Sort ascending so newer reports cleanly supersede preliminary numbers for the same landing
  const sortedAsc = [...reports].sort((a, b) => a.reportDate.localeCompare(b.reportDate));

  // Map<isoDate, Map<dedupKey, PamLandingDayEntry>>
  const landingDedupByDate = new Map<string, Map<string, PamLandingDayEntry>>();

  for (const report of sortedAsc) {
    // 1. Collect PAM landings from descargasPam (attributed to their actual landing date)
    if (Array.isArray(report.descargasPam)) {
      report.descargasPam.forEach((d) => {
        const ton = Number(d.capturaTon || 0);
        if (ton <= 0) return;
        const iso = resolveInfodiaRawDateToIso(d.fecha, report.year);
        if (!iso) return;

        const vessel = normalizePamCanonicalName(d.barco || '') || (d.barco || 'PAM').trim();
        const horaClean = (d.hora || '').trim();
        const dedupKey = horaClean
          ? `${vessel}|${horaClean}`
          : `${vessel}|${Math.round(ton * 10)}`;

        let byKey = landingDedupByDate.get(iso);
        if (!byKey) {
          byKey = new Map<string, PamLandingDayEntry>();
          landingDedupByDate.set(iso, byKey);
        }
        byKey.set(dedupKey, {
          vessel,
          capturaTon: ton,
          hora: horaClean,
          sourceReportDate: report.reportDate,
        });
      });
    }

    // 2. Collect onboard catch reported by PAM fleet on report.reportDate
    if (Array.isArray(report.pamFleet) && report.reportDate) {
      const onboardEntries: PamOnboardDayEntry[] = [];
      for (const v of report.pamFleet) {
        const parsed = extractOnboardCatchFromCondicion(v.condicion);
        if (!parsed.hasCatch) continue;
        const vessel = normalizePamCanonicalName(v.pam || '') || (v.pam || 'PAM').trim();
        onboardEntries.push({
          vessel,
          ton: parsed.ton,
          condicion: (v.condicion || '').trim(),
        });
      }

      if (onboardEntries.length > 0) {
        const day = ensureDay(report.reportDate);
        day.onboard = onboardEntries;
        day.hasOnboardCatch = true;
        day.hasAnyCatch = true;
        day.totalOnboardTon = onboardEntries.reduce((sum, e) => sum + (e.ton || 0), 0);
      }
    }
  }

  // Finalize deduplicated landings per date
  landingDedupByDate.forEach((byKey, iso) => {
    const landings = Array.from(byKey.values());
    if (landings.length === 0) return;
    const day = ensureDay(iso);
    day.landings = landings;
    day.hasLanding = true;
    day.hasAnyCatch = true;
    day.totalLandingTon = landings.reduce((sum, l) => sum + l.capturaTon, 0);
  });

  return result;
}
