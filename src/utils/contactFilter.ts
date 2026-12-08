import type { Vendor } from '../data/vendors';

export const VENDOR_CONTACT_BLOCK_MESSAGE =
  "Please don't add phone numbers or WhatsApp links. Customers contact you through FindMyBites.";

const CONTACT_LINK_RE =
  /(?:https?:\/\/)?(?:www\.)?(?:wa\.me(?:\/[^\s<>"']*)?|api\.whatsapp\.com(?:\/[^\s<>"']*)?|whatsapp\.com\/send[^\s<>"']*|chat\.whatsapp\.com(?:\/[^\s<>"']*)?)|\btel\s*:\s*\+?[\d\s\-().]{0,20}/i;

// Calendar dates: YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, DD-MM-YY, DD/MM/YY
const DATE_PATTERN_RE =
  /\b(?:(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:(?:19|20)\d{2}|\d{2}))\b/g;

// Currency amounts (₹ / Rs / Rs. / INR, with commas, decimals, or ranges like ₹1,200 - ₹2,500)
const CURRENCY_PATTERN_RE =
  /(?:₹|\b(?:rs\.?|inr)\b)\s*(?:\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.\d+)?(?:\s*(?:[-–/]|\bto\b)\s*(?:₹|\b(?:rs\.?|inr)\b)?\s*(?:\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.\d+)?)?/gi;

// Standalone comma-formatted numbers (e.g. 1,200 or 1,50,000)
const COMMA_NUMBER_RE = /\b\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\b/g;

// Percentages & percentage ranges (e.g. 100%, 50%, 10-20%, 10 percent)
const PERCENT_PATTERN_RE =
  /\b\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?\s*(?:%|\bpercent\b)/gi;

// Weights, volumes, piece counts, serving sizes & time units (including ranges like 10-12 pax, 500g-1kg, 50+ guests)
const UNIT_PATTERN_RE =
  /\b\d+(?:\.\d+)?(?:\s*[-–/]\s*\d+(?:\.\d+)?)?\+?\s*(?:g|gm|gms|gram|grams|kg|kgs|kilo|kilos|ml|l|ltr|ltrs|liter|liters|litre|litres|pc|pcs|piece|pieces|pax|guest|guests|people|person|persons|servings?|plates?|boxes?|cups?|tiers?|inch|inches|hr|hrs|hour|hours|mins?|minutes?|days?)\b/gi;

// Indian mobile: optional (+91 / 91 / 0) + 10 digits starting with 6-9, with optional single spaces or dashes inside
const INDIAN_MOBILE_RE =
  /(?<!\d)(?:\+91[ -]?|91[ -]?|0[ -]?)?[6-9](?:[ -]?\d){9}(?!\d)/g;

// Indian landline with area code: 0 + 2-4 digits + 6-8 digits (with optional parens / single space or dash)
const INDIAN_LANDLINE_RE =
  /(?<!\d)(?:\(?0[1-9]\d{1,3}\)?[ -]+\d(?:[ -]?\d){5,7}|0[1-9]\d{1,3}\d{6,8})(?!\d)/g;

// Reject false-positive mobile matches that are actually space-separated short ranges like "6-8 10-12 15-20"
const MULTI_RANGE_RE = /^\d{1,3}-\d{1,3}(?: \d{1,3}-\d{1,3})+$/;

const DIGIT_WORD_VALUES: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

const AMBIGUOUS_ZERO_WORDS = new Set(['oh', 'o']);

function normalizeUnicodeDigits(input: string): string {
  return input
    .replace(/[\uFE0E\uFE0F\u20E3]/g, '')
    .replace(/[\uFF10-\uFF19]/g, (ch) => String(ch.charCodeAt(0) - 0xff10))
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0C66-\u0C6F]/g, (ch) => String(ch.charCodeAt(0) - 0x0c66));
}

function maskSpanWithNulls(text: string, re: RegExp): string {
  return text.replace(re, (match) => '\u0000'.repeat(match.length));
}

function maskAllowedNumericPatterns(normalized: string): string {
  let masked = normalized;
  masked = maskSpanWithNulls(masked, DATE_PATTERN_RE);
  masked = maskSpanWithNulls(masked, CURRENCY_PATTERN_RE);
  masked = maskSpanWithNulls(masked, COMMA_NUMBER_RE);
  masked = maskSpanWithNulls(masked, PERCENT_PATTERN_RE);
  masked = maskSpanWithNulls(masked, UNIT_PATTERN_RE);
  return masked;
}

function cleanMatchedSnippet(snippet: string): string {
  const trimmed = snippet.trim().replace(/^[{"']+|[),.;:"'\]]+$/g, '').trim();
  if (trimmed.startsWith('(') && !trimmed.includes(')')) {
    return trimmed.slice(1).trim();
  }
  return trimmed;
}

function isPlausibleSpelledPhoneDigits(digits: string, wordTokenCount: number): boolean {
  if (wordTokenCount >= 5 && digits.length >= 7) return true;
  if (wordTokenCount >= 1 && /^(?:91|0)?[6-9]\d{9}$/.test(digits)) return true;
  if (wordTokenCount >= 1 && /^0[1-9]\d{7,11}$/.test(digits)) return true;
  return false;
}

function findSpelledOutPhoneMatch(masked: string): string | null {
  interface Token {
    word: string;
    start: number;
    end: number;
  }

  const tokens: Token[] = [];
  const tokenRe = /[A-Za-z]+|\d+/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(masked)) !== null) {
    tokens.push({
      word: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  if (tokens.length === 0) return null;

  let runDigits = '';
  let runWordCount = 0;
  let runStart = -1;
  let runEnd = -1;
  let i = 0;

  const flushCheck = (): string | null => {
    if (runStart >= 0 && runEnd > runStart && isPlausibleSpelledPhoneDigits(runDigits, runWordCount)) {
      return cleanMatchedSnippet(masked.slice(runStart, runEnd));
    }
    return null;
  };

  const resetRun = () => {
    runDigits = '';
    runWordCount = 0;
    runStart = -1;
    runEnd = -1;
  };

  while (i < tokens.length) {
    const tok = tokens[i];

    if (runStart >= 0) {
      const gap = masked.slice(runEnd, tok.start);
      if (gap.includes('\u0000') || /[\r\n;!?]/.test(gap)) {
        const hit = flushCheck();
        if (hit) return hit;
        resetRun();
      }
    }

    if (tok.word === 'plus' && runStart < 0 && i + 1 < tokens.length) {
      const next = tokens[i + 1];
      const gap = masked.slice(tok.end, next.start);
      if (!gap.includes('\u0000') && (next.word in DIGIT_WORD_VALUES || /^\d+$/.test(next.word))) {
        runStart = tok.start;
        runEnd = tok.end;
        i += 1;
        continue;
      }
    }

    if ((tok.word === 'double' || tok.word === 'triple') && i + 1 < tokens.length) {
      const next = tokens[i + 1];
      const gap = masked.slice(tok.end, next.start);
      const nextDigit =
        DIGIT_WORD_VALUES[next.word] ??
        (AMBIGUOUS_ZERO_WORDS.has(next.word) ? '0' : /^\d$/.test(next.word) ? next.word : null);
      if (!gap.includes('\u0000') && nextDigit !== null) {
        const mult = tok.word === 'double' ? 2 : 3;
        if (runStart < 0) runStart = tok.start;
        runDigits += nextDigit.repeat(mult);
        runWordCount += 2;
        runEnd = next.end;
        i += 2;
        continue;
      }
    }

    if (tok.word in DIGIT_WORD_VALUES) {
      if (runStart < 0) runStart = tok.start;
      runDigits += DIGIT_WORD_VALUES[tok.word];
      runWordCount += 1;
      runEnd = tok.end;
      i += 1;
      continue;
    }

    if (/^\d+$/.test(tok.word)) {
      if (runStart < 0) runStart = tok.start;
      runDigits += tok.word;
      runEnd = tok.end;
      i += 1;
      continue;
    }

    if (AMBIGUOUS_ZERO_WORDS.has(tok.word)) {
      const next = tokens[i + 1];
      const nextGap = next ? masked.slice(tok.end, next.start) : '';
      const nextIsDigit =
        Boolean(next) &&
        !nextGap.includes('\u0000') &&
        (next.word in DIGIT_WORD_VALUES ||
          /^\d+$/.test(next.word) ||
          next.word === 'double' ||
          next.word === 'triple');
      if (runDigits.length > 0 || nextIsDigit) {
        if (runStart < 0) runStart = tok.start;
        runDigits += '0';
        runWordCount += 1;
        runEnd = tok.end;
        i += 1;
        continue;
      }
    }

    const hit = flushCheck();
    if (hit) return hit;
    resetRun();
    i += 1;
  }

  return flushCheck();
}

/**
 * Returns the exact blocked substring if text contains a wa.me / WhatsApp / tel: link
 * OR a realistic Indian mobile number, landline with area code, or spelled-out phone number.
 * Ignores currency amounts, weights/units, short ranges, percentages, and dates.
 */
export function findPhoneOrContactMatch(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const linkMatch = trimmed.match(CONTACT_LINK_RE);
  if (linkMatch) {
    return cleanMatchedSnippet(linkMatch[0]);
  }

  const normalized = normalizeUnicodeDigits(trimmed);
  const masked = maskAllowedNumericPatterns(normalized);

  INDIAN_MOBILE_RE.lastIndex = 0;
  let mobileMatch: RegExpExecArray | null;
  while ((mobileMatch = INDIAN_MOBILE_RE.exec(masked)) !== null) {
    const candidate = mobileMatch[0].trim();
    const bodyWithoutPrefix = candidate.replace(/^(?:\+91[ -]?|91[ -]?|0[ -]?)/, '');
    if (MULTI_RANGE_RE.test(bodyWithoutPrefix)) {
      continue;
    }
    return cleanMatchedSnippet(candidate);
  }

  INDIAN_LANDLINE_RE.lastIndex = 0;
  const landlineMatch = INDIAN_LANDLINE_RE.exec(masked);
  if (landlineMatch) {
    return cleanMatchedSnippet(landlineMatch[0]);
  }

  const spelledMatch = findSpelledOutPhoneMatch(masked);
  if (spelledMatch) {
    return spelledMatch;
  }

  return null;
}

export function containsPhoneOrContactLink(raw: unknown): boolean {
  return findPhoneOrContactMatch(raw) !== null;
}

export function formatVendorContactBlockMessage(matched: string, fieldLabel?: string): string {
  const safeQuote = matched.length > 60 ? `${matched.slice(0, 57)}…` : matched;
  if (fieldLabel) {
    return `${VENDOR_CONTACT_BLOCK_MESSAGE} Blocked in ${fieldLabel}: "${safeQuote}"`;
  }
  return `${VENDOR_CONTACT_BLOCK_MESSAGE} Blocked text: "${safeQuote}"`;
}

/**
 * Returns true if a custom link URL should be hidden on lead-mode-ON stores
 * (contains wa.me, api.whatsapp.com, whatsapp.com/send, tel:, or a 10-digit phone number).
 */
export function isBlockedContactCustomLinkUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  let decoded = rawUrl.trim();
  if (!decoded) return false;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw string if malformed percent-encoding
  }
  if (CONTACT_LINK_RE.test(decoded)) return true;
  const normalized = normalizeUnicodeDigits(decoded).replace(DATE_PATTERN_RE, ' ');
  INDIAN_MOBILE_RE.lastIndex = 0;
  if (INDIAN_MOBILE_RE.test(normalized)) return true;
  INDIAN_LANDLINE_RE.lastIndex = 0;
  if (INDIAN_LANDLINE_RE.test(normalized)) return true;
  return false;
}

export interface VendorContactViolation {
  field: string;
  snippet: string;
}

export function scanVendorForContactInfo(vendor: Vendor): VendorContactViolation[] {
  const hits: VendorContactViolation[] = [];
  const trimSnippet = (s: string) => (s.length > 90 ? `${s.slice(0, 87)}…` : s);

  const tagHit = findPhoneOrContactMatch(vendor.tagline);
  if (tagHit) {
    hits.push({ field: 'Tagline', snippet: `Matched "${trimSnippet(tagHit)}"` });
  }
  const descHit = findPhoneOrContactMatch(vendor.description);
  if (descHit) {
    hits.push({ field: 'Description', snippet: `Matched "${trimSnippet(descHit)}"` });
  }
  if (vendor.promoBanner) {
    const bannerHit = findPhoneOrContactMatch(vendor.promoBanner);
    if (bannerHit) {
      hits.push({ field: 'Promo banner', snippet: `Matched "${trimSnippet(bannerHit)}"` });
    }
  }
  if (Array.isArray(vendor.customLinks)) {
    for (const link of vendor.customLinks) {
      const hit =
        (isBlockedContactCustomLinkUrl(link.url) ? findPhoneOrContactMatch(link.url) || link.url : null) ||
        findPhoneOrContactMatch(link.url) ||
        findPhoneOrContactMatch(link.title) ||
        findPhoneOrContactMatch(link.badge);
      if (hit) {
        hits.push({
          field: `Custom link "${link.title || 'Link'}"`,
          snippet: `Matched "${trimSnippet(hit)}"`,
        });
      }
    }
  }
  if (Array.isArray(vendor.products)) {
    for (const prod of vendor.products) {
      const prodHit = prod.description ? findPhoneOrContactMatch(prod.description) : null;
      if (prodHit) {
        hits.push({
          field: `Product "${prod.name}"`,
          snippet: `Matched "${trimSnippet(prodHit)}"`,
        });
      }
    }
  }
  return hits;
}

export function validateVendorLeadModeContactText(payload: {
  tagline?: unknown;
  description?: unknown;
  promoBanner?: unknown;
  customLinks?: unknown;
  products?: unknown;
}): string | null {
  const taglineHit = findPhoneOrContactMatch(payload.tagline);
  if (taglineHit) return formatVendorContactBlockMessage(taglineHit, 'Tagline');

  const descHit = findPhoneOrContactMatch(payload.description);
  if (descHit) return formatVendorContactBlockMessage(descHit, 'Description');

  const bannerHit = findPhoneOrContactMatch(payload.promoBanner);
  if (bannerHit) return formatVendorContactBlockMessage(bannerHit, 'Promo banner');

  if (Array.isArray(payload.customLinks)) {
    for (const rawLink of payload.customLinks) {
      if (!rawLink || typeof rawLink !== 'object') continue;
      const link = rawLink as Record<string, unknown>;
      const linkLabel =
        typeof link.title === 'string' && link.title.trim()
          ? `Custom link "${link.title.trim()}"`
          : 'Custom link';
      if (isBlockedContactCustomLinkUrl(link.url)) {
        const hit = findPhoneOrContactMatch(link.url) || String(link.url || '').trim();
        return formatVendorContactBlockMessage(hit, linkLabel);
      }
      const urlHit = findPhoneOrContactMatch(link.url);
      if (urlHit) return formatVendorContactBlockMessage(urlHit, linkLabel);
      const titleHit = findPhoneOrContactMatch(link.title);
      if (titleHit) return formatVendorContactBlockMessage(titleHit, linkLabel);
      const badgeHit = findPhoneOrContactMatch(link.badge);
      if (badgeHit) return formatVendorContactBlockMessage(badgeHit, linkLabel);
    }
  }

  if (Array.isArray(payload.products)) {
    for (const rawProd of payload.products) {
      if (!rawProd || typeof rawProd !== 'object') continue;
      const prod = rawProd as Record<string, unknown>;
      const prodHit = findPhoneOrContactMatch(prod.description);
      if (prodHit) {
        const prodLabel =
          typeof prod.name === 'string' && prod.name.trim()
            ? `Product "${prod.name.trim()}"`
            : 'Product description';
        return formatVendorContactBlockMessage(prodHit, prodLabel);
      }
    }
  }

  return null;
}

export function buildRemoveContactInfoWhatsAppMessage(
  vendorName: string,
  violations: VendorContactViolation[]
): string {
  const fieldsList = Array.from(new Set(violations.map((v) => v.field))).join(', ');
  return `Hi ${vendorName}, quick note from the FindMyBites team: we noticed a phone number or WhatsApp link in your storefront text (${fieldsList}). Could you please remove it from your dashboard? Customers send enquiries to you directly through FindMyBites so your number stays protected. Thank you!`;
}
