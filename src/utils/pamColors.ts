/**
 * Returns Tailwind classes for highlighting ALIMAR S.A. PAM vessel names
 * using the standard operational spreadsheet color palette.
 */
export function getPamBadgeClasses(vesselName: string | undefined | null): string {
  const normalized = (vesselName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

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
