import type { FlotaTercero } from '../types/infodia';

export interface CompanyLogoMeta {
  key: string;
  label: string;
  logoSrc: string;
  aliases: string[];
  vessels: string[];
}

export const ALIMAR_LOGO_SRC = './assets/logos/alimar_emblem.png';
export const ALIMAR_WHITE_LOGO_SRC = './assets/logos/alimar_white_emblem.png';

export const PESQUERA_COMPANIES: CompanyLogoMeta[] = [
  {
    key: 'camanchaca',
    label: 'Camanchaca',
    logoSrc: './assets/logos/camanchaca.png',
    aliases: ['CAMANCHACA'],
    vessels: ['CORSARIO', 'BUCANERO', 'MARIA JOSE', 'PELICANO', 'PEHUENCO', 'ALBIMER'],
  },
  {
    key: 'landes',
    label: 'Landes',
    logoSrc: './assets/logos/landes.png',
    aliases: ['LANDES'],
    vessels: ['DON BORIS', 'CORAL', 'DON TITO'],
  },
  {
    key: 'blumar',
    label: 'Blumar',
    logoSrc: './assets/logos/blumar.png',
    aliases: ['BLUMAR'],
    vessels: ['ERIKA', 'DON ALFONSO', 'COBRA', 'DON EDMUNDO', 'YELCHO', 'RAPA NUI'],
  },
  {
    key: 'litoral',
    label: 'Litoral',
    logoSrc: './assets/logos/litoral.png',
    aliases: ['LITORAL'],
    vessels: ['TOYITA', 'JAVIER'],
  },
  {
    key: 'orizon',
    label: 'Orizon',
    logoSrc: './assets/logos/orizon.png',
    aliases: ['ORIZON'],
    vessels: [
      'SAN JOSE',
      'VENTISQUERO',
      'DON JULIO',
      'LONCO',
      'LIDER',
      'CENTINELA I',
      'CENTINELA',
      'PIONERO I',
      'PIONERO',
      'VESTERVEG',
    ],
  },
  {
    key: 'lota_protein',
    label: 'Lota Protein',
    logoSrc: './assets/logos/lota_protein.png',
    aliases: ['LOTA PROTEIN', 'LOTA'],
    vessels: ['STA MARIA', 'SANTA MARIA'],
  },
  {
    key: 'foodcorp',
    label: 'FoodCorp',
    logoSrc: './assets/logos/foodcorp.png',
    aliases: ['FOODCORP', 'FOOD CORP'],
    vessels: ['CAZADOR', 'ALF', 'RUTH', 'TALBOR'],
  },
  {
    key: 'lazaro',
    label: 'San Lázaro',
    logoSrc: './assets/logos/lazaro.png',
    aliases: ['SAN LAZARO', 'LAZARO', 'LAZARO S A'],
    vessels: ['GUANAYE 2', 'GUANAYE II', 'GUANAYE'],
  },
];

export function normalizeFleetText(value: string | undefined | null): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase()
    .trim();
}

export function resolvePesqueraCompany(vessel: Pick<FlotaTercero, 'empresa' | 'barco'>): CompanyLogoMeta | null {
  const normBarco = normalizeFleetText(vessel.barco);
  const normEmp = normalizeFleetText(vessel.empresa);

  // 1. Direct vessel name match takes precedence when empresa is generic/missing/mislabeled
  // (PDF parsers often label rows as 'TERCEROS' because company names are embedded raster logos)
  if (normBarco) {
    for (const meta of PESQUERA_COMPANIES) {
      if (
        meta.vessels.some(
          (known) => normBarco === known || normBarco.includes(known) || known.includes(normBarco)
        )
      ) {
        return meta;
      }
    }
  }

  // 2. Fallback to company alias match
  if (normEmp) {
    for (const meta of PESQUERA_COMPANIES) {
      if (meta.aliases.some((alias) => normEmp.includes(alias))) {
        return meta;
      }
    }
  }

  return null;
}

export function groupThirdPartyFleet(
  flotaTerceros: FlotaTercero[],
  searchQuery = ''
): Array<{
  key: string;
  label: string;
  logoSrc?: string;
  vessels: FlotaTercero[];
}> {
  const query = normalizeFleetText(searchQuery);
  const groups = new Map<
    string,
    {
      key: string;
      label: string;
      logoSrc?: string;
      vessels: FlotaTercero[];
    }
  >();

  for (const meta of PESQUERA_COMPANIES) {
    groups.set(meta.key, {
      key: meta.key,
      label: meta.label,
      logoSrc: meta.logoSrc,
      vessels: [],
    });
  }

  for (const vessel of flotaTerceros) {
    const resolved = resolvePesqueraCompany(vessel);
    const matchesSearch =
      !query ||
      normalizeFleetText(vessel.barco).includes(query) ||
      normalizeFleetText(vessel.empresa).includes(query) ||
      normalizeFleetText(resolved?.label).includes(query) ||
      normalizeFleetText(vessel.estadoPuerto).includes(query) ||
      normalizeFleetText(vessel.citOFecha).includes(query);

    if (!matchesSearch) continue;

    if (resolved) {
      groups.get(resolved.key)?.vessels.push(vessel);
    } else {
      const fallbackKey = normalizeFleetText(vessel.empresa) || 'OTRAS';
      if (!groups.has(fallbackKey)) {
        groups.set(fallbackKey, {
          key: fallbackKey,
          label: vessel.empresa || 'Otras Flotas',
          vessels: [],
        });
      }
      groups.get(fallbackKey)?.vessels.push(vessel);
    }
  }

  return Array.from(groups.values()).filter((g) =>
    query ? g.vessels.length > 0 : Boolean(g.logoSrc) || g.vessels.length > 0
  );
}

export async function preloadAllBrandLogos(): Promise<Record<string, string>> {
  const entries: Array<[string, string]> = [
    ['alimar', ALIMAR_LOGO_SRC],
    ['alimar_white', ALIMAR_WHITE_LOGO_SRC],
    ...PESQUERA_COMPANIES.map((c): [string, string] => [c.key, c.logoSrc]),
  ];

  const results: Record<string, string> = {};

  await Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUrl = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          results[key] = dataUrl;
        }
      } catch {
        // Ignore missing optional asset
      }
    })
  );

  return results;
}
