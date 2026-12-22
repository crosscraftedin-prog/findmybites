export const FREE_PLAN_MAX_PRODUCTS = 10;
export const LEGAL_CONSENT_VERSION = '2026-12-01';

export const HYDERABAD_LOCALITIES = [
  'Kukatpally',
  'KPHB',
  'Madhapur',
  'Gachibowli',
  'Kondapur',
  'Banjara Hills',
  'Jubilee Hills',
  'Miyapur',
  'Secunderabad',
  'Hitech City',
  'Begumpet',
  'Ameerpet',
  'Manikonda',
  'LB Nagar',
  'Uppal',
  'Toli Chowki',
] as const;

export const HYDERABAD_AREA_DROPDOWN_OPTIONS = [
  'Ameerpet',
  'AS Rao Nagar',
  'Attapur',
  'Bachupally',
  'Banjara Hills',
  'Begumpet',
  'Bowenpally',
  'Chandanagar',
  'Dilsukhnagar',
  'Financial District',
  'Gachibowli',
  'Himayatnagar',
  'Hitech City',
  'Jubilee Hills',
  'Kokapet',
  'Kompally',
  'Kondapur',
  'KPHB',
  'Kukatpally',
  'LB Nagar',
  'Madhapur',
  'Malkajgiri',
  'Manikonda',
  'Mehdipatnam',
  'Miyapur',
  'Nallagandla',
  'Nizampet',
  'Pragathi Nagar',
  'Sainikpuri',
  'Secunderabad',
  'Shamshabad',
  'Somajiguda',
  'Tarnaka',
  'Tellapur',
  'Toli Chowki',
  'Uppal',
  'Alwal',
] as const;

export interface PhoneValidationResult {
  ok: boolean;
  digits: string;
  display: string;
  error?: string;
}

/**
 * Normalizes and validates WhatsApp / mobile numbers.
 * - Handles "+91 98765 43210", "09876543210", "98765-43210", "919876543210"
 * - Enforces Indian mobile format (10 digits starting with 6-9) when country is India
 * - Rejects obvious dummy numbers like 0000000000 / 9999999999 / 1234567890
 */
export function normalizeWhatsAppNumber(
  raw: string,
  country: string = 'India'
): PhoneValidationResult {
  const cleaned = String(raw || '').trim();
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) {
    return {
      ok: false,
      digits: '',
      display: '',
      error: 'Please enter your WhatsApp number (10 digits for India).',
    };
  }

  // Strip international exit prefix "00"
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  const isIndia = !country || country.trim().toLowerCase() === 'india';

  if (isIndia) {
    // Strip leading trunk zeros (e.g. 09876543210 -> 9876543210)
    if (digits.startsWith('0') && digits.length === 11) {
      digits = digits.slice(1);
    } else if (digits.startsWith('910') && digits.length === 13) {
      digits = `91${digits.slice(3)}`;
    }

    if (digits.length === 10) {
      digits = `91${digits}`;
    }

    if (!/^91[6-9]\d{9}$/.test(digits)) {
      return {
        ok: false,
        digits: '',
        display: '',
        error: 'Enter a valid 10-digit Indian WhatsApp number starting with 6, 7, 8, or 9.',
      };
    }

    const local10 = digits.slice(2);
    if (/^(\d)\1{9}$/.test(local10) || local10 === '9876543210' || local10 === '9820001122') {
      return {
        ok: false,
        digits: '',
        display: '',
        error: 'Please enter your real WhatsApp number so customers can reach you.',
      };
    }

    return {
      ok: true,
      digits,
      display: `+91 ${local10.slice(0, 5)} ${local10.slice(5)}`,
    };
  }

  // International numbers (UAE, Sri Lanka, Pakistan, Bangladesh, Nepal, etc.)
  digits = digits.replace(/^0+/, '');
  if (digits.length < 8 || digits.length > 15) {
    return {
      ok: false,
      digits: '',
      display: '',
      error: 'Enter a valid WhatsApp number with country code (8 to 15 digits).',
    };
  }
  if (/^(\d)\1{7,}$/.test(digits)) {
    return {
      ok: false,
      digits: '',
      display: '',
      error: 'Please enter a valid WhatsApp number.',
    };
  }
  return {
    ok: true,
    digits,
    display: `+${digits}`,
  };
}

/**
 * Strips HTML tags, control characters, and trims text to maxLen.
 * Safe for plain-text vendor names, taglines, descriptions, and product names.
 */
export function sanitizePlainText(raw: string, maxLen: number): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const BLOCKED_TEXT_PATTERNS: RegExp[] = [
  /<\s*script/i,
  /javascript\s*:/i,
  /\bonerror\s*=/i,
  /\bonload\s*=/i,
  /\b(porn|xxx|escort|betting\s+app|casino\s+bonus|telegram\s+drugs)\b/i,
];

export function hasDisallowedText(raw: string): boolean {
  const text = String(raw || '');
  return BLOCKED_TEXT_PATTERNS.some((re) => re.test(text));
}

export function isValidUpiId(raw: string): boolean {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return true;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/.test(cleaned);
}

export const STORE_REPORT_REASONS = [
  'Fake or impersonated store',
  'Wrong phone number or unreachable',
  'Suspected scam or advance payment fraud',
  'Stolen photos or copied menu',
  'Offensive or inappropriate content',
  'Other issue',
] as const;

export type StoreReportReason = (typeof STORE_REPORT_REASONS)[number];
