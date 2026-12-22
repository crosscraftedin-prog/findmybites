/**
 * Logo-based storefront brand color extraction and CSS custom property builder.
 * Lets every baker/vendor customize their standalone storefront palette without losing WCAG contrast.
 */

export interface BrandAccentPreset {
  name: string;
  hex: string;
}

export const CURATED_STOREFRONT_ACCENTS: BrandAccentPreset[] = [
  { name: 'Warm Terracotta', hex: '#ef6c22' },
  { name: 'Berry Jam', hex: '#b91c5c' },
  { name: 'Cocoa Truffle', hex: '#6b3e26' },
  { name: 'Pistachio Sage', hex: '#2f6f4e' },
  { name: 'Velvet Burgundy', hex: '#8f1d3d' },
  { name: 'Royal Saffron', hex: '#c27803' },
  { name: 'Midnight Navy', hex: '#1e3a5f' },
  { name: 'Rose Patisserie', hex: '#c94f7c' },
  { name: 'Studio Charcoal', hex: '#262626' },
  { name: 'Celebration Magenta', hex: '#db2fb2' },
];

export function normalizeHexColor(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  const full = /^#([0-9a-f]{6})$/.exec(trimmed);
  if (full) return `#${full[1]}`;
  const short = /^#([0-9a-f]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / d + 2) / 6;
        break;
      default:
        h = ((rn - gn) / d + 4) / 6;
        break;
    }
  }
  return { h: h * 360, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (h < 60) {
    rn = c;
    gn = x;
  } else if (h < 120) {
    rn = x;
    gn = c;
  } else if (h < 180) {
    gn = c;
    bn = x;
  } else if (h < 240) {
    gn = x;
    bn = c;
  } else if (h < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function mixWithWhite(rgb: { r: number; g: number; b: number }, amount: number): string {
  return rgbToHex(
    rgb.r + (255 - rgb.r) * amount,
    rgb.g + (255 - rgb.g) * amount,
    rgb.b + (255 - rgb.b) * amount
  );
}

function mixWithBlack(rgb: { r: number; g: number; b: number }, amount: number): string {
  return rgbToHex(rgb.r * (1 - amount), rgb.g * (1 - amount), rgb.b * (1 - amount));
}

/**
 * Generates CSS custom properties (`--brand`, `--brand-hover`, `--brand-foreground`, etc.)
 * to scope a vendor's custom accent palette onto their standalone storefront container.
 */
export function buildBrandThemeCssVars(
  rawHex?: string | null
): Record<string, string> | undefined {
  const normalized = normalizeHexColor(rawHex);
  if (!normalized) return undefined;

  const rgb = hexToRgb(normalized);
  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
  const foreground = lum > 0.44 ? '#111111' : '#fcfcfc';
  const hover = lum > 0.25 ? mixWithBlack(rgb, 0.14) : mixWithWhite(rgb, 0.14);
  const soft = mixWithWhite(rgb, 0.88);
  const softForeground = mixWithBlack(rgb, 0.35);
  const border = mixWithWhite(rgb, 0.62);

  return {
    '--brand': normalized,
    '--brand-hover': hover,
    '--brand-foreground': foreground,
    '--brand-soft': soft,
    '--brand-soft-foreground': softForeground,
    '--brand-border': border,
  };
}

/**
 * Extracts a harmonious, readable dominant brand hex color from a vendor logo image in the browser.
 * Filters out transparent, near-white, near-black, and muddy neutral pixels, and clamps lightness
 * so the resulting storefront button/accent color stays crisp and legible.
 */
export async function extractDominantBrandColorFromImage(
  imageSrc: string
): Promise<string | null> {
  if (!imageSrc || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<
          string,
          { score: number; rSum: number; gSum: number; bSum: number; count: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const { s, l } = rgbToHsl(r, g, b);
          // Skip near-white backgrounds and near-black outlines
          if (l > 0.9 || l < 0.08) continue;

          // Quantize into coarse RGB bins to cluster brand colors
          const rq = Math.round(r / 24) * 24;
          const gq = Math.round(g / 24) * 24;
          const bq = Math.round(b / 24) * 24;
          const key = `${rq},${gq},${bq}`;
          // Favor saturated brand accents over dull grays
          const weight = 0.25 + s * 2.5;

          const bucket = buckets.get(key);
          if (bucket) {
            bucket.score += weight;
            bucket.rSum += r;
            bucket.gSum += g;
            bucket.bSum += b;
            bucket.count += 1;
          } else {
            buckets.set(key, { score: weight, rSum: r, gSum: g, bSum: b, count: 1 });
          }
        }

        if (buckets.size === 0) {
          resolve(null);
          return;
        }

        let best: { score: number; rSum: number; gSum: number; bSum: number; count: number } | null =
          null;
        for (const b of buckets.values()) {
          if (!best || b.score > best.score) {
            best = b;
          }
        }
        if (!best || best.count === 0) {
          resolve(null);
          return;
        }

        const avgR = best.rSum / best.count;
        const avgG = best.gSum / best.count;
        const avgB = best.bSum / best.count;
        const hsl = rgbToHsl(avgR, avgG, avgB);
        // Clamp lightness into a rich, readable accent range [0.24, 0.56]
        const clampedL = Math.max(0.24, Math.min(0.56, hsl.l));
        const clampedS = hsl.s < 0.12 ? hsl.s : Math.max(0.32, Math.min(0.85, hsl.s));
        const adjusted = hslToRgb(hsl.h, clampedS, clampedL);
        resolve(rgbToHex(adjusted.r, adjusted.g, adjusted.b));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageSrc;
  });
}
