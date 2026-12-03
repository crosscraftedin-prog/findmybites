import { GoogleGenAI, Type } from '@google/genai';

export interface ProductCopyRequest {
  productName: string;
  category?: string;
  vendorName?: string;
  city?: string;
  priceLabel?: string;
  imageDataUrl?: string;
}

export interface ProductCopyResponse {
  description: string;
  instagramCaption: string;
}

const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_BASE64_LENGTH = 2_800_000; // ~2 MB decoded image

export async function generateProductCopy(
  input: ProductCopyRequest
): Promise<ProductCopyResponse> {
  const productName = String(input.productName || '').trim().slice(0, 120);
  if (!productName) {
    throw new Error('Product name is required to write copy.');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'AI Writer is not configured yet (missing GEMINI_API_KEY on the server).'
    );
  }

  const category = String(input.category || 'Home Bakery & Catering').trim().slice(0, 80);
  const vendorName = String(input.vendorName || '').trim().slice(0, 100);
  const city = String(input.city || 'Hyderabad').trim().slice(0, 60);
  const priceLabel = String(input.priceLabel || '').trim().slice(0, 40);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const promptText = [
    `Write concise, authentic, appetizing sales copy for a local celebration food/event vendor on FindMyBites.`,
    `Product Name: ${productName}`,
    vendorName ? `Store Name: ${vendorName}` : '',
    `Category: ${category}`,
    `City: ${city}`,
    priceLabel ? `Price: ${priceLabel}` : '',
    ``,
    `Return JSON with exactly two fields:`,
    `1. "description": 1–2 short, mouth-watering sentences (max 200 characters) describing the taste, texture, or inclusions for a menu card. No hype spam or fake claims.`,
    `2. "instagramCaption": A warm, engaging Instagram caption (2–3 short lines + 5–7 relevant local hashtags including #${city.replace(/[^a-zA-Z0-9]/g, '') || 'Hyderabad'}) inviting customers to order directly via link in bio or WhatsApp.`,
    input.imageDataUrl
      ? `Use the attached product photo to accurately describe visible details (frosting, toppings, colours, packaging, or presentation).`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: promptText }];

  if (typeof input.imageDataUrl === 'string' && input.imageDataUrl.trim()) {
    const trimmed = input.imageDataUrl.trim();
    const match = DATA_URL_REGEX.exec(trimmed);
    if (match && match[2].length <= MAX_BASE64_LENGTH) {
      const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
      parts.push({
        inlineData: {
          mimeType,
          data: match[2],
        },
      });
    }
  }

  const modelId = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim() || 'gemini-2.5-flash';

  let response;
  try {
    response = await ai.models.generateContent({
      model: modelId,
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            description: {
              type: Type.STRING,
              description: 'Short 1-2 sentence storefront product description (max 220 chars).',
            },
            instagramCaption: {
              type: Type.STRING,
              description: 'Ready-to-post Instagram caption with local hashtags.',
            },
          },
          required: ['description', 'instagramCaption'],
        },
      },
    });
  } catch (err) {
    const errObj = err as { status?: number; code?: string | number; message?: string };
    console.error('[AI Product Copy] Gemini request failed:', {
      model: modelId,
      status: errObj?.status,
      code: errObj?.code,
      message: errObj?.message || String(err),
    });
    throw new Error(
      `AI Writer failed with model "${modelId}". Please verify GEMINI_API_KEY and GEMINI_MODEL on the server.`
    );
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('AI Writer returned an empty response. Please try again.');
  }

  let parsed: Partial<ProductCopyResponse>;
  try {
    parsed = JSON.parse(rawText) as Partial<ProductCopyResponse>;
  } catch {
    throw new Error('AI Writer returned an unreadable response. Please try again.');
  }

  const description = String(parsed.description || '').trim().slice(0, 260);
  const instagramCaption = String(parsed.instagramCaption || '').trim().slice(0, 700);
  if (!description && !instagramCaption) {
    throw new Error('AI Writer did not generate copy. Please try again.');
  }

  return { description, instagramCaption };
}
