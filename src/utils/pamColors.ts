export const CANONICAL_PAM_ORDER = [
  'VICHUQUEN II',
  'QUERELEMA',
  'DON MANUEL',
  'PANILONCO',
] as const;

/**
 * Normalizes any casing/accent variant of a PAM vessel name (e.g., "Vichuquén II",
 * "Vichuquen II", "VICHUQUEN II") into its single canonical operational name.
 */
export function normalizePamCanonicalName(vesselName: string | undefined | null): string {
  const raw = (vesselName || '').trim();
  if (!raw) return '';

  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.includes('VICHUQUEN')) return 'VICHUQUEN II';
  if (normalized.includes('QUERELEMA')) return 'QUERELEMA';
  if (normalized.includes('DON MANUEL')) return 'DON MANUEL';
  if (normalized.includes('PANILONCO')) return 'PANILONCO';

  return normalized;
}

export function sortCanonicalPamNames(names: Iterable<string>): string[] {
  const unique = Array.from(
    new Set(
      Array.from(names)
        .map((n) => normalizePamCanonicalName(n))
        .filter(Boolean)
    )
  );
  return unique.sort((a, b) => {
    const ia = CANONICAL_PAM_ORDER.indexOf(a as (typeof CANONICAL_PAM_ORDER)[number]);
    const ib = CANONICAL_PAM_ORDER.indexOf(b as (typeof CANONICAL_PAM_ORDER)[number]);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'es');
  });
}

/**
 * Returns Tailwind classes for highlighting ALIMAR S.A. PAM vessel names
 * using the standard operational spreadsheet color palette.
 */
export function getPamBadgeClasses(vesselName: string | undefined | null): string {
  const normalized = normalizePamCanonicalName(vesselName);

  if (normalized.includes('VICHUQUEN')) {
    return 'bg-[#B6D7A8] text-[#071426] border border-[#93BA83]';
  }
  if (normalized.includes('QUERELEMA')) {
    return 'bg-[#FBE098] text-[#071426] border border-[#DEC06E]';
  }
  if (normalized.includes('DON MANUEL')) {
    return 'bg-[#A4C2F4] text-[#071426] border border-[#7CA4E8]';
  }
  if (normalized.includes('PANILONCO')) {
    return 'bg-[#EA9999] text-[#071426] border border-[#D47A7A]';
  }

  return 'bg-[#112B4E] text-white border border-[#1E3A5F]';
}

export function getPamChartPalette(pamName: string | undefined | null): {
  frontColor: string;
  topColor: string;
  sideColor: string;
} {
  const normalized = (pamName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

  if (normalized.includes('VICHUQUEN')) {
    return { frontColor: '#98BE88', topColor: '#B6D7A8', sideColor: '#729763' };
  }
  if (normalized.includes('QUERELEMA')) {
    return { frontColor: '#E8C96B', topColor: '#FBE098', sideColor: '#BD9E46' };
  }
  if (normalized.includes('DON MANUEL')) {
    return { frontColor: '#81A8EA', topColor: '#A4C2F4', sideColor: '#5B81C4' };
  }
  if (normalized.includes('PANILONCO')) {
    return { frontColor: '#D97B7B', topColor: '#EA9999', sideColor: '#AE5555' };
  }
  return { frontColor: '#94A3B8', topColor: '#CBD5E1', sideColor: '#475569' };
}

export function getPamPdfFillRgb(vesselName: string | undefined | null): [number, number, number] {
  const normalized = (vesselName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

  if (normalized.includes('VICHUQUEN')) return [182, 215, 168];
  if (normalized.includes('QUERELEMA')) return [251, 224, 152];
  if (normalized.includes('DON MANUEL')) return [164, 194, 244];
  if (normalized.includes('PANILONCO')) return [234, 153, 153];
  return [228, 228, 231];
}
