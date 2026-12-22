// Shared location normalization, reliable distance calculation, and clean SEO title helpers.
// Imported by both the React frontend and Express / Vercel API routes.

const LOCATION_TYPO_DISPLAY: Record<string, string> = {
  sesunderabad: 'Secunderabad',
  secunderbad: 'Secunderabad',
  secundrabad: 'Secunderabad',
  secunderabd: 'Secunderabad',
  hyderbad: 'Hyderabad',
  hydrabad: 'Hyderabad',
  hyderabaad: 'Hyderabad',
  hyd: 'Hyderabad',
  gachiboli: 'Gachibowli',
  gacchibowli: 'Gachibowli',
  gachibowili: 'Gachibowli',
  hafeezpet: 'Hafeezpet',
  hafezpet: 'Hafeezpet',
  hafizpet: 'Hafeezpet',
  jeedimetla: 'Jeedimetla',
  jidimetla: 'Jeedimetla',
  kukatpally: 'Kukatpally',
  kukatpaly: 'Kukatpally',
  kphb: 'KPHB',
  'kphb colony': 'KPHB Colony',
  'hitec city': 'HITEC City',
  'hitech city': 'HITEC City',
  hiteccity: 'HITEC City',
  'jubilee hills': 'Jubilee Hills',
  'banjara hills': 'Banjara Hills',
  'lb nagar': 'LB Nagar',
  'l b nagar': 'LB Nagar',
  'l.b. nagar': 'LB Nagar',
  'as rao nagar': 'AS Rao Nagar',
  'a s rao nagar': 'AS Rao Nagar',
  'ec il': 'ECIL',
  ecil: 'ECIL',
  begumpet: 'Begumpet',
  kondapur: 'Kondapur',
  madhapur: 'Madhapur',
  miyapur: 'Miyapur',
  manikonda: 'Manikonda',
  kompally: 'Kompally',
  sainikpuri: 'Sainikpuri',
  dilsukhnagar: 'Dilsukhnagar',
  somajiguda: 'Somajiguda',
  ameerpet: 'Ameerpet',
  uppal: 'Uppal',
  mehdipatnam: 'Mehdipatnam',
  tolichowki: 'Tolichowki',
  nallagandla: 'Nallagandla',
  kokapet: 'Kokapet',
  alwal: 'Alwal',
  malkajgiri: 'Malkajgiri',
  tarnaka: 'Tarnaka',
  habsiguda: 'Habsiguda',
  attapur: 'Attapur',
  chandanagar: 'Chandanagar',
  nizampet: 'Nizampet',
  bachupally: 'Bachupally',
  pragathi: 'Pragathi',
  'pragathi nagar': 'Pragathi Nagar',
  marredpally: 'Marredpally',
  'west marredpally': 'West Marredpally',
  'east marredpally': 'East Marredpally',
  trimulgherry: 'Trimulgherry',
  bowenpally: 'Bowenpally',
  'financial district': 'Financial District',
  nanakramguda: 'Nanakramguda',
  gachibowli: 'Gachibowli',
  prayagraj: 'Prayagraj',
};

const UPPERCASE_ACRONYMS = new Set([
  'KPHB',
  'HITEC',
  'HSR',
  'BTM',
  'NCR',
  'DLF',
  'OMR',
  'JP',
  'LB',
  'AS',
  'ECIL',
  'BHEL',
  'IDPL',
  'RTC',
  'SR',
  'MG',
  'RK',
  'TS',
  'AP',
  'UP',
  'MP',
  'UK',
  'USA',
  'UAE',
]);

const LOWERCASE_CONNECTORS = new Set(['of', 'and', 'the', 'in', 'at', 'by', 'near']);

const SLUG_TYPO_MAP: Record<string, string> = {
  sesunderabad: 'secunderabad',
  secunderbad: 'secunderabad',
  secundrabad: 'secunderabad',
  secunderabd: 'secunderabad',
  hyderbad: 'hyderabad',
  hydrabad: 'hyderabad',
  hyderabaad: 'hyderabad',
  gachiboli: 'gachibowli',
  gacchibowli: 'gachibowli',
  gachibowili: 'gachibowli',
  hafezpet: 'hafeezpet',
  hafizpet: 'hafeezpet',
  jidimetla: 'jeedimetla',
  kukatpaly: 'kukatpally',
  'hitech-city': 'hitec-city',
};

// Approximate real centers for Hyderabad & Secunderabad localities (used only when a vendor
// has missing/fallback city-center coordinates, or as the browsing center for locality pages).
export const HYDERABAD_LOCALITY_COORDS: Record<string, { lat: number; lng: number }> = {
  gachibowli: { lat: 17.4401, lng: 78.3489 },
  kondapur: { lat: 17.4622, lng: 78.3568 },
  madhapur: { lat: 17.4483, lng: 78.3915 },
  'hitec-city': { lat: 17.4435, lng: 78.3772 },
  'jubilee-hills': { lat: 17.4319, lng: 78.4071 },
  'banjara-hills': { lat: 17.4156, lng: 78.4347 },
  kukatpally: { lat: 17.4948, lng: 78.3996 },
  kphb: { lat: 17.4933, lng: 78.3914 },
  'kphb-colony': { lat: 17.4933, lng: 78.3914 },
  miyapur: { lat: 17.4968, lng: 78.3614 },
  hafeezpet: { lat: 17.4847, lng: 78.3547 },
  chandanagar: { lat: 17.4945, lng: 78.3271 },
  nizampet: { lat: 17.5165, lng: 78.3879 },
  bachupally: { lat: 17.5453, lng: 78.3849 },
  'pragathi-nagar': { lat: 17.5236, lng: 78.3976 },
  manikonda: { lat: 17.4058, lng: 78.3827 },
  kokapet: { lat: 17.3924, lng: 78.3344 },
  nallagandla: { lat: 17.4663, lng: 78.3133 },
  'financial-district': { lat: 17.4193, lng: 78.3428 },
  nanakramguda: { lat: 17.4173, lng: 78.3458 },
  secunderabad: { lat: 17.4399, lng: 78.4983 },
  begumpet: { lat: 17.4436, lng: 78.4679 },
  jeedimetla: { lat: 17.5159, lng: 78.4586 },
  kompally: { lat: 17.5372, lng: 78.4846 },
  sainikpuri: { lat: 17.4859, lng: 78.5476 },
  'as-rao-nagar': { lat: 17.4806, lng: 78.5567 },
  alwal: { lat: 17.5023, lng: 78.5082 },
  malkajgiri: { lat: 17.4484, lng: 78.5327 },
  tarnaka: { lat: 17.4281, lng: 78.5335 },
  habsiguda: { lat: 17.4184, lng: 78.5416 },
  uppal: { lat: 17.4065, lng: 78.5591 },
  'lb-nagar': { lat: 17.3457, lng: 78.5522 },
  dilsukhnagar: { lat: 17.3688, lng: 78.5247 },
  somajiguda: { lat: 17.4256, lng: 78.4567 },
  ameerpet: { lat: 17.4375, lng: 78.4483 },
  abids: { lat: 17.3917, lng: 78.4773 },
  mehdipatnam: { lat: 17.3958, lng: 78.4312 },
  tolichowki: { lat: 17.3982, lng: 78.4149 },
  attapur: { lat: 17.3694, lng: 78.4357 },
  marredpally: { lat: 17.4486, lng: 78.5042 },
  'west-marredpally': { lat: 17.4486, lng: 78.5042 },
  'east-marredpally': { lat: 17.4472, lng: 78.5137 },
  trimulgherry: { lat: 17.4754, lng: 78.5059 },
  bowenpally: { lat: 17.4686, lng: 78.4812 },
  ecIl: { lat: 17.4735, lng: 78.5733 },
  ecil: { lat: 17.4735, lng: 78.5733 },
};

// Generic fallback coordinates that older records received when geocoding was unavailable.
const GENERIC_FALLBACK_CENTERS: Array<{ lat: number; lng: number }> = [
  { lat: 17.385, lng: 78.4867 }, // Hyderabad default fallback
  { lat: 19.076, lng: 72.8777 }, // Mumbai default fallback
  { lat: 28.6139, lng: 77.209 }, // Delhi default fallback
  { lat: 12.9716, lng: 77.5946 }, // Bengaluru default fallback
];

const GENERIC_AREA_SLUGS = new Set([
  'hyderabad',
  'telangana',
  'india',
  'pan-india',
  'all-india',
  'all-hyderabad',
  'greater-hyderabad',
  'andhra-pradesh',
  'uttar-pradesh',
  'maharashtra',
  'karnataka',
  'tamil-nadu',
  'delhi-ncr',
  'kerala',
  'west-bengal',
  'gujarat',
  'rajasthan',
]);

const MUNICIPAL_WARD_PREFIX_RE = /\bward\s*(?:no\.?\s*)?\d+\b[\s,:-]*/gi;

export function stripMunicipalWardPrefix(raw?: string | null): string {
  return String(raw || '')
    .replace(MUNICIPAL_WARD_PREFIX_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyLocationSegment(raw: string): string {
  return stripMunicipalWardPrefix(raw)
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeLocationSlug(raw: string): string {
  const slug = slugifyLocationSegment(raw);
  if (!slug) return '';
  return SLUG_TYPO_MAP[slug] || slug;
}

function titleCaseToken(token: string, index: number): string {
  if (!token) return '';
  const cleaned = token.toLowerCase();
  const exactMapped = LOCATION_TYPO_DISPLAY[cleaned];
  if (exactMapped) return exactMapped;

  const upper = token.toUpperCase();
  if (UPPERCASE_ACRONYMS.has(upper)) return upper;

  if (index > 0 && LOWERCASE_CONNECTORS.has(cleaned)) {
    return cleaned;
  }

  // Handle hyphenated sub-words like "Hitec-City" or "Banjara-Hills"
  if (token.includes('-')) {
    return token
      .split('-')
      .map((part, i) => titleCaseToken(part, index + i))
      .join('-');
  }

  // Preserve intentional internal capitalization (e.g. McDonald's) only if first char is already upper
  if (/[A-Z]/.test(token.charAt(0)) && /[a-z]/.test(token.slice(1))) {
    return token;
  }

  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function normalizeLocationDisplay(raw?: string | null): string {
  const trimmed = stripMunicipalWardPrefix(raw);
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (LOCATION_TYPO_DISPLAY[lower]) {
    return LOCATION_TYPO_DISPLAY[lower];
  }

  // Normalize comma-separated segments independently (e.g., "hafeezpet, sesunderabad")
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((seg) => normalizeLocationDisplay(seg))
      .filter(Boolean)
      .join(', ');
  }

  const words = trimmed.split(' ');
  return words.map((word, idx) => titleCaseToken(word, idx)).join(' ');
}

export function normalizeServiceAreas(areas?: string[] | null): string[] {
  if (!Array.isArray(areas)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of areas) {
    const clean = normalizeLocationDisplay(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Rewrites legacy typo URL paths (e.g. `/hyderabad/sesunderabad/custom-cakes`)
 * to their canonical form (`/hyderabad/secunderabad/custom-cakes`).
 * Returns `null` if no redirect is needed.
 */
export function getCanonicalLocationRedirectPath(pathname: string): string | null {
  const clean = String(pathname || '/');
  const [pathOnly, query] = clean.split('?');
  const segments = pathOnly.split('/');
  let changed = false;
  const fixedSegments = segments.map((seg) => {
    if (!seg) return seg;
    const lower = seg.toLowerCase();
    const wardMatch = lower.match(/^ward-(?:no-)?\d+-(.+)$/);
    if (wardMatch && wardMatch[1]) {
      changed = true;
      const stripped = wardMatch[1];
      return SLUG_TYPO_MAP[stripped] || stripped;
    }
    const mapped = SLUG_TYPO_MAP[lower];
    if (mapped && mapped !== lower) {
      changed = true;
      return mapped;
    }
    return seg;
  });
  if (!changed) return null;
  const nextPath = fixedSegments.join('/') || '/';
  return query ? `${nextPath}?${query}` : nextPath;
}

export function isGenericFallbackCoords(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return true;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return true;
  if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) return true;
  return GENERIC_FALLBACK_CENTERS.some(
    (c) => Math.abs(lat - c.lat) < 0.0025 && Math.abs(lng - c.lng) < 0.0025
  );
}

export interface VendorLocationLike {
  area?: string | null;
  city?: string | null;
  state?: string | null;
  serviceAreas?: string[] | null;
  lat?: number | null;
  lng?: number | null;
  allStatesCoverage?: boolean | null;
}

/**
 * Resolves reliable coordinates for a vendor. If the vendor only has the generic Hyderabad/city
 * fallback coordinates (17.385, 78.4867), falls back to the known center of `vendor.area` when
 * available, or returns `null` so we never fabricate a fake "0 m away" distance.
 */
export function resolveReliableVendorCoords(
  vendor: VendorLocationLike
): { lat: number; lng: number } | null {
  const lat = typeof vendor.lat === 'number' ? vendor.lat : Number(vendor.lat);
  const lng = typeof vendor.lng === 'number' ? vendor.lng : Number(vendor.lng);

  if (Number.isFinite(lat) && Number.isFinite(lng) && !isGenericFallbackCoords(lat, lng)) {
    return { lat, lng };
  }

  const areaSlug = normalizeLocationSlug(vendor.area || '');
  if (areaSlug && HYDERABAD_LOCALITY_COORDS[areaSlug]) {
    return HYDERABAD_LOCALITY_COORDS[areaSlug];
  }

  const citySlug = normalizeLocationSlug(vendor.city || '');
  if (citySlug === 'secunderabad' && HYDERABAD_LOCALITY_COORDS.secunderabad) {
    return HYDERABAD_LOCALITY_COORDS.secunderabad;
  }

  return null;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Computes a reliable distance in km from `fromCoords` to `vendor`.
 * Returns `null` whenever distance cannot be trusted (e.g. generic fallback coords, or a
 * different locality yielding an impossible ~0 m result).
 */
export function computeReliableDistanceKm(
  fromCoords: { lat: number; lng: number } | null | undefined,
  vendor: VendorLocationLike,
  fromLocalitySlug?: string | null
): number | null {
  if (!fromCoords || !Number.isFinite(fromCoords.lat) || !Number.isFinite(fromCoords.lng)) {
    return null;
  }
  const vendorCoords = resolveReliableVendorCoords(vendor);
  if (!vendorCoords) return null;

  // Never compute distance when both the user's location and the vendor's stored pin are generic city-center fallbacks.
  if (
    isGenericFallbackCoords(fromCoords.lat, fromCoords.lng) &&
    isGenericFallbackCoords(vendor.lat, vendor.lng)
  ) {
    return null;
  }

  const km = haversineDistanceKm(
    fromCoords.lat,
    fromCoords.lng,
    vendorCoords.lat,
    vendorCoords.lng
  );
  if (!Number.isFinite(km) || km < 0.2) return null;

  // Guard: never display ~0 m for a vendor whose normalized area is clearly different from
  // the browsing locality.
  const normFromLocality = normalizeLocationSlug(fromLocalitySlug || '');
  const normVendorArea = normalizeLocationSlug(vendor.area || '');
  if (
    normFromLocality &&
    normVendorArea &&
    normFromLocality !== normVendorArea &&
    !normVendorArea.includes(normFromLocality) &&
    !normFromLocality.includes(normVendorArea) &&
    km < 0.25
  ) {
    return null;
  }

  // Guard: if distance is unrealistically far for a local area card (> 150 km) when browsing a
  // specific locality, hide it rather than showing confusing cross-state distances.
  if (normFromLocality && km > 150) {
    return null;
  }

  return km;
}

/**
 * Strict city match for city and locality landing pages.
 * - `hyderabad` includes `hyderabad` and twin-city `secunderabad` (and Hyderabad localities).
 * - Never leaks out-of-state / Pan-India vendors (e.g. Prayagraj) into Hyderabad pages.
 */
export function isVendorInCity(vendor: VendorLocationLike, citySlug: string): boolean {
  const target = normalizeLocationSlug(citySlug);
  if (!target) return true;

  const vCity = normalizeLocationSlug(vendor.city || '');
  const vArea = normalizeLocationSlug(vendor.area || '');
  const vState = normalizeLocationSlug(vendor.state || '');

  if (target === 'hyderabad') {
    if (vCity === 'hyderabad' || vCity === 'secunderabad') return true;
    if (vArea && Boolean(HYDERABAD_LOCALITY_COORDS[vArea])) return true;
    // Allow Hyderabad metro vendors stored with city="Telangana" only when area is a known Hyd locality
    if (vState === 'telangana' && vCity === '' && vArea && Boolean(HYDERABAD_LOCALITY_COORDS[vArea])) {
      return true;
    }
    return false;
  }

  if (target === 'secunderabad') {
    return vCity === 'secunderabad' || vArea === 'secunderabad';
  }

  return vCity === target || vArea === target;
}

/**
 * Primary locality match: true ONLY when the vendor is actually located in `localitySlug`
 * (based on normalized `area`, or `city` for twin-city `secunderabad`).
 */
export function isVendorLocatedInLocality(
  vendor: VendorLocationLike,
  localitySlug: string
): boolean {
  const target = normalizeLocationSlug(localitySlug);
  if (!target) return false;

  const vArea = normalizeLocationSlug(vendor.area || '');
  const vCity = normalizeLocationSlug(vendor.city || '');

  if (vArea === target) return true;
  if (target === 'secunderabad' && vCity === 'secunderabad') return true;

  // Match compound area names like "Gachibowli, Hyderabad" or "KPHB Colony"
  if (vArea) {
    const areaTokens = vArea.split('-');
    const targetTokens = target.split('-');
    if (targetTokens.length >= 1 && vArea.startsWith(`${target}-`)) return true;
    if (areaTokens.length >= 1 && target.startsWith(`${vArea}-`) && vArea.length >= 4) return true;
  }

  return false;
}

/**
 * Secondary locality match: true when the vendor is in the same city, is NOT primarily located
 * in `localitySlug`, AND explicitly lists `localitySlug` in `serviceAreas` (ignoring broad
 * city/state placeholders like "Hyderabad" or "Telangana").
 */
export function doesVendorExplicitlyServeLocality(
  vendor: VendorLocationLike,
  localitySlug: string,
  citySlug?: string
): boolean {
  const target = normalizeLocationSlug(localitySlug);
  if (!target) return false;
  if (citySlug && !isVendorInCity(vendor, citySlug)) return false;
  if (isVendorLocatedInLocality(vendor, target)) return false;

  const serviceAreas = Array.isArray(vendor.serviceAreas) ? vendor.serviceAreas : [];
  for (const raw of serviceAreas) {
    const slug = normalizeLocationSlug(raw);
    if (!slug || GENERIC_AREA_SLUGS.has(slug)) continue;
    if (slug === target || slug.startsWith(`${target}-`) || target.startsWith(`${slug}-`)) {
      return true;
    }
  }
  return false;
}

const TRAILING_DANGLING_WORDS = new Set([
  'in',
  'at',
  'on',
  'for',
  'by',
  'of',
  'to',
  'with',
  'from',
  'and',
  'or',
  'near',
  'the',
  'a',
  'an',
]);

/**
 * Trims text at a word boundary without ever leaving a trailing dangling preposition,
 * conjunction, or separator (e.g. `"The Sweet Tooth Cakes – Bakers & Cakes in"`).
 */
export function trimTitleCleanly(text: string, maxLen: number): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  let cut = clean;
  if (clean.length > maxLen) {
    cut = clean.slice(0, maxLen).trim();
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > Math.floor(maxLen * 0.45)) {
      cut = cut.slice(0, lastSpace);
    }
  }

  // Strip trailing punctuation/separators and dangling prepositions/conjunctions.
  for (let i = 0; i < 6; i++) {
    cut = cut.replace(/[\s\-–—:|,/&]+$/g, '').trim();
    const parts = cut.split(' ');
    const last = (parts[parts.length - 1] || '').toLowerCase();
    if (parts.length > 1 && TRAILING_DANGLING_WORDS.has(last)) {
      parts.pop();
      cut = parts.join(' ');
    } else {
      break;
    }
  }

  return cut.replace(/[\s\-–—:|,/&]+$/g, '').trim();
}

export function hasDanglingTitleEnding(title?: string | null): boolean {
  const clean = String(title || '')
    .replace(/\s*\|\s*FindMyBites\s*$/i, '')
    .replace(/[\s\-–—:|,/&]+$/g, '')
    .trim();
  if (!clean) return true;
  const parts = clean.split(/\s+/);
  const last = (parts[parts.length - 1] || '').toLowerCase();
  return TRAILING_DANGLING_WORDS.has(last);
}

/**
 * Builds a complete, clean vendor page title that always preserves the vendor's location
 * and never leaves a dangling preposition like `"Bakers & Cakes in | FindMyBites"`.
 */
export function buildVendorPageTitle(params: {
  name: string;
  category?: string | null;
  area?: string | null;
  city?: string | null;
  brand?: string;
}): string {
  const brand = (params.brand || 'FindMyBites').trim();
  const suffix = ` | ${brand}`;
  const name = String(params.name || 'Local Vendor').trim();
  const category = String(params.category || '').trim();
  const area = normalizeLocationDisplay(params.area || '');
  const city = normalizeLocationDisplay(params.city || '') || 'Hyderabad';

  const fullPlace =
    area && city && area.toLowerCase() !== city.toLowerCase()
      ? `${area}, ${city}`
      : area || city;
  const shortPlace = area || city;

  const candidates: string[] = [];
  if (category && fullPlace) {
    candidates.push(`${name} – ${category} in ${fullPlace}`);
  }
  if (category && shortPlace && shortPlace !== fullPlace) {
    candidates.push(`${name} – ${category} in ${shortPlace}`);
  }
  if (fullPlace) {
    candidates.push(`${name} in ${fullPlace}`);
  }
  if (shortPlace && shortPlace !== fullPlace) {
    candidates.push(`${name} in ${shortPlace}`);
  }
  candidates.push(name);

  // Pick the richest complete candidate that fits cleanly within 72 chars total
  for (const candidate of candidates) {
    if (candidate.length + suffix.length <= 72) {
      return `${candidate}${suffix}`;
    }
  }

  // If even `name in shortPlace` exceeds 72 chars, preserve `in shortPlace` by trimming name
  const tail = shortPlace ? ` in ${shortPlace}` : '';
  const maxNameLen = Math.max(18, 72 - suffix.length - tail.length);
  const trimmedName = trimTitleCleanly(name, maxNameLen);
  return `${trimmedName}${tail}${suffix}`;
}
