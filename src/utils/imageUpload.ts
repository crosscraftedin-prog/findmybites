export interface CompressImageOptions {
  maxWidth: number;
  maxHeight: number;
  quality?: number;
  maxChars: number;
}

/**
 * Compresses an existing image data URL to a lightweight JPEG data URL
 * sized safely for Cloud Firestore documents (1MB document cap & low read/write units).
 */
export async function compressDataUrlImage(
  rawDataUrl: string,
  { maxWidth, maxHeight, quality = 0.72, maxChars }: CompressImageOptions
): Promise<string> {
  if (!rawDataUrl.startsWith('data:image/')) {
    return rawDataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image data.'));
    el.src = rawDataUrl;
  });

  let { width, height } = img;
  const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
  width = Math.max(1, Math.round(width * ratio));
  height = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let q = quality;
  let output = canvas.toDataURL('image/jpeg', q);
  while (output.length > maxChars && q > 0.35) {
    q = Number((q - 0.1).toFixed(2));
    output = canvas.toDataURL('image/jpeg', q);
  }

  if (output.length > maxChars) {
    const scale = Math.sqrt(maxChars / output.length) * 0.88;
    canvas.width = Math.max(80, Math.round(width * scale));
    canvas.height = Math.max(80, Math.round(height * scale));
    const ctx2 = canvas.getContext('2d');
    if (ctx2) {
      ctx2.fillStyle = '#ffffff';
      ctx2.fillRect(0, 0, canvas.width, canvas.height);
      ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
      output = canvas.toDataURL('image/jpeg', 0.58);
    }
  }

  return output;
}

/**
 * Compresses an uploaded image file to a lightweight JPEG data URL
 * sized safely for Cloud Firestore documents (1MB document cap).
 */
export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB raw file limit

export async function compressImageFile(
  file: File,
  options: CompressImageOptions
): Promise<string> {
  if (!file || !file.type || !file.type.toLowerCase().startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('Image file is too large (maximum 15 MB). Please choose a smaller photo.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return compressDataUrlImage(rawDataUrl, options);
}

const GOOGLE_MAPS_URL_IN_TEXT_RE =
  /https?:\/\/(?:(?:www\.)?(?:google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6})|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|share\.google)[^\s"'<>]*/i;

/**
 * Extracts a clean Google Maps URL from a raw paste (including mobile share text
 * like "VK Home Foods https://maps.app.goo.gl/...").
 */
export function extractGoogleMapsUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(GOOGLE_MAPS_URL_IN_TEXT_RE);
  if (!match) return null;
  const cleaned = match[0].replace(/[),.;]+$/, '');
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts latitude & longitude from a Google Maps link or plain "lat, lng" paste.
 * Prefers exact place pin (!3dlat!4dlng) over map viewport center (@lat,lng).
 */
export function parseCoordsFromMapsLink(
  input: string
): { lat: number; lng: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const patterns = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|ll|query)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
      }
    }
  }
  return null;
}

/**
 * Resolves exact GPS coordinates from either a full Google Maps URL, plain "lat, lng",
 * or a short Google Maps share link (maps.app.goo.gl, goo.gl/maps, g.page, share.google)
 * via the server-side redirect resolver.
 */
export async function resolveCoordsFromMapsLink(
  input: string
): Promise<{ lat: number; lng: number; resolvedUrl?: string } | null> {
  const local = parseCoordsFromMapsLink(input);
  if (local) return local;

  const mapsUrl = extractGoogleMapsUrl(input);
  if (!mapsUrl) return null;

  try {
    const resp = await fetch(
      `/api/db/resolve-maps-link?url=${encodeURIComponent(mapsUrl)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      lat?: number;
      lng?: number;
      resolvedUrl?: string;
    };
    if (
      data.ok &&
      typeof data.lat === 'number' &&
      typeof data.lng === 'number' &&
      Number.isFinite(data.lat) &&
      Number.isFinite(data.lng)
    ) {
      return {
        lat: Number(data.lat.toFixed(6)),
        lng: Number(data.lng.toFixed(6)),
        resolvedUrl: data.resolvedUrl,
      };
    }
  } catch {
    // Ignore transient network errors; caller can still keep the URL
  }
  return null;
}

