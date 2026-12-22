import { GoogleGenAI } from '@google/genai';

export interface ProductCopyRequest {
  mode?: 'product' | 'store_bio';
  productName?: string;
  category?: string;
  extraCategories?: string[];
  vendorName?: string;
  area?: string;
  city?: string;
  serviceAreas?: string[];
  priceLabel?: string;
  existingNotes?: string;
  foodType?: string;
  dietaryTags?: string[];
  variants?: string[];
  menuItems?: string[];
  deliverySummary?: string;
  imageDataUrl?: string;
}

export interface ProductCopyResponse {
  description: string;
  instagramCaption: string;
  tagline?: string;
}

export class ProductCopyError extends Error {
  readonly httpStatus: number;
  readonly detail: string;

  constructor(httpStatus: number, userMessage: string, detail?: string) {
    super(userMessage);
    this.name = 'ProductCopyError';
    this.httpStatus = httpStatus;
    this.detail = detail || userMessage;
  }
}

const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_BASE64_LENGTH = 2_800_000; // ~2 MB decoded image
const PRIMARY_MODEL = 'gemini-helium';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const INTERACTION_TIMEOUT_MS = 20_000;

const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

function resolveCandidateModels(): string[] {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  const safeConfigured =
    configured && !DEPRECATED_MODELS.has(configured.toLowerCase()) ? configured : '';
  return Array.from(
    new Set([
      ...(safeConfigured ? [safeConfigured] : []),
      PRIMARY_MODEL,
      FALLBACK_MODEL,
    ])
  );
}

function resolveThinkingLevel(modelId: string): 'minimal' | 'low' | undefined {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-helium' || lower === 'gemini-3.5-flash-lite') {
    return 'minimal';
  }
  if (/^gemini-4-/i.test(lower)) {
    return 'low';
  }
  return undefined;
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function parseOptionalImage(
  imageDataUrl?: string
): { mime_type: string; data: string } | null {
  if (typeof imageDataUrl !== 'string' || !imageDataUrl.trim()) return null;
  const trimmed = imageDataUrl.trim();
  const match = DATA_URL_REGEX.exec(trimmed);
  if (!match) return null;
  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length > MAX_BASE64_LENGTH) return null;
  const rawMime = match[1].toLowerCase();
  const mime_type = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  return { mime_type, data: cleanBase64 };
}

function classifyError(err: unknown): {
  retryable: boolean;
  isImageBadRequest: boolean;
  httpStatus: number;
  userMessage: string;
  detail: string;
} {
  const rawStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? Number((err as { status: number }).status)
      : 0;
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  const upper = rawMessage.toUpperCase();

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('INVALID_API_KEY')
  ) {
    return {
      retryable: false,
      isImageBadRequest: false,
      httpStatus: 503,
      userMessage: 'AI Writer is temporarily unavailable due to API key configuration. Please check GEMINI_API_KEY in Settings > Secrets.',
      detail: `auth_error(${rawStatus || '403'}): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (rawStatus === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return {
      retryable: true,
      isImageBadRequest: false,
      httpStatus: 429,
      userMessage: 'AI Writer is busy right now. Please wait a few seconds and try again.',
      detail: `rate_limit(429): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (rawStatus === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      retryable: true,
      isImageBadRequest: true,
      httpStatus: 503,
      userMessage: 'AI Writer could not process that request. Please try again.',
      detail: `bad_request(400): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (rawStatus === 404 || upper.includes('NOT_FOUND')) {
    return {
      retryable: true,
      isImageBadRequest: false,
      httpStatus: 503,
      userMessage: 'AI Writer could not reach the AI model right now. Please try again.',
      detail: `model_not_found(404): ${rawMessage.slice(0, 240)}`,
    };
  }

  return {
    retryable: true,
    isImageBadRequest: false,
    httpStatus: 503,
    userMessage: 'AI Writer could not generate copy right now. Please try again.',
    detail: `upstream_error(${rawStatus || 'unknown'}): ${rawMessage.slice(0, 240)}`,
  };
}

export async function generateProductCopy(
  input: ProductCopyRequest
): Promise<ProductCopyResponse> {
  const mode = input.mode === 'store_bio' ? 'store_bio' : 'product';
  const productName = String(input.productName || '').trim().slice(0, 120);
  const vendorName = String(input.vendorName || '').trim().slice(0, 100);
  if (mode === 'store_bio') {
    if (!vendorName) {
      throw new ProductCopyError(400, 'Business or bakery name is required to write a store bio.');
    }
  } else if (!productName) {
    throw new ProductCopyError(400, 'Product name is required to write copy.');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ProductCopyError(
      503,
      'AI Writer is not configured yet (missing GEMINI_API_KEY on the server).'
    );
  }

  const category = String(input.category || 'Home Bakery & Catering').trim().slice(0, 80);
  const extraCategories = Array.isArray(input.extraCategories)
    ? input.extraCategories.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 5)
    : [];
  const area = String(input.area || '').trim().slice(0, 80);
  const city = String(input.city || 'Hyderabad').trim().slice(0, 60);
  const serviceAreas = Array.isArray(input.serviceAreas)
    ? input.serviceAreas.map((a) => String(a || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const priceLabel = String(input.priceLabel || '').trim().slice(0, 40);
  const existingNotes = String(input.existingNotes || '').trim().slice(0, 400);
  const foodType =
    input.foodType === 'veg' ? 'Vegetarian' : input.foodType === 'non-veg' ? 'Non-Veg' : '';
  const dietaryTags = Array.isArray(input.dietaryTags)
    ? input.dietaryTags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const variants = Array.isArray(input.variants)
    ? input.variants.map((vr) => String(vr || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const menuItems = Array.isArray(input.menuItems)
    ? input.menuItems.map((m) => String(m || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  const deliverySummary = String(input.deliverySummary || '').trim().slice(0, 120);
  const cityTag = city.replace(/[^a-zA-Z0-9]/g, '') || 'Hyderabad';
  const parsedImage = mode === 'store_bio' ? null : parseOptionalImage(input.imageDataUrl);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction =
    mode === 'store_bio'
      ? 'You write warm, natural, factual "About" bios for local home bakers, cake artists, cloud kitchens, caterers, and party vendors on FindMyBites. Ground every sentence strictly in the provided store name, category, area/city, actual listed menu items, dietary tags, and vendor notes. NEVER invent years of experience, awards, FSSAI/certifications, unmentioned neighborhoods, or unmentioned dietary claims (such as eggless, sugar-free, vegan, or gluten-free). Never use generic filler phrases like "Discover local homemade" or "trusted local vendor". Always return valid JSON matching the requested schema.'
      : 'You are a concise, authentic menu copywriter for local home bakers, cake artists, caterers, and event vendors on FindMyBites. Preserve every factual detail from the vendor notes, dietary tags, and sizes, and never fabricate dietary claims (like eggless, sugar-free, vegan, or gluten-free) unless stated in the input. Always return valid JSON matching the requested schema.';

  const buildPromptText = (withImage: boolean) =>
    mode === 'store_bio'
      ? [
          `Write an authentic, customer-friendly storefront "About" bio and short tagline for this local vendor:`,
          `Business Name: ${vendorName}`,
          `Primary Category: ${category}`,
          extraCategories.length > 0 ? `Other Categories: ${extraCategories.join(', ')}` : '',
          area && area.toLowerCase() !== city.toLowerCase()
            ? `Location: ${area}, ${city}`
            : `Location: ${city}`,
          serviceAreas.length > 0 ? `Service Areas: ${serviceAreas.join(', ')}` : '',
          menuItems.length > 0 ? `Listed Menu Items: ${menuItems.join(', ')}` : '',
          dietaryTags.length > 0 ? `Vendor-Marked Dietary Options: ${dietaryTags.join(', ')}` : '',
          deliverySummary ? `Fulfillment: ${deliverySummary}` : '',
          existingNotes ? `Vendor Draft / Notes to polish: ${existingNotes}` : '',
          ``,
          `Return JSON with exactly two fields:`,
          `1. "description": 2–3 natural, inviting sentences (120–320 characters) describing what this vendor makes or offers, highlighting specific listed items/styles and their locality if provided. Keep it 100% factual—do not invent unmentioned dishes, neighborhoods, years of experience, or dietary claims.`,
          `2. "tagline": A crisp 1-line storefront subtitle (max 75 characters) capturing their specialty and locality.`,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Write appetizing, accurate sales copy for this local celebration product:`,
          `Product Name: ${productName}`,
          vendorName ? `Store Name: ${vendorName}` : '',
          `Category: ${category}`,
          `City: ${city}`,
          priceLabel ? `Price: ${priceLabel}` : '',
          foodType ? `Food Type: ${foodType}` : '',
          dietaryTags.length > 0 ? `Dietary / Sweetener Tags: ${dietaryTags.join(', ')}` : '',
          variants.length > 0 ? `Sizes / Variants: ${variants.join(' | ')}` : '',
          existingNotes ? `Vendor Draft / Notes to polish: ${existingNotes}` : '',
          ``,
          `Return JSON with exactly two fields:`,
          `1. "description": 1–2 short, mouth-watering sentences (max 200 characters) polishing the product details (ingredients, dietary traits, weight/size, taste, or inclusions) for a menu card. Keep it natural and factual — no hype spam or unmentioned claims.`,
          `2. "instagramCaption": A warm, engaging Instagram caption (2–3 short lines + 5–7 relevant local hashtags including #${cityTag}) inviting customers to order directly via link in bio or WhatsApp.`,
          withImage
            ? `Use the attached product photo to accurately describe visible details (frosting, toppings, colours, packaging, or presentation).`
            : '',
        ]
          .filter(Boolean)
          .join('\n');

  const responseSchema =
    mode === 'store_bio'
      ? {
          type: 'object',
          properties: {
            description: {
              type: 'string',
              description: 'Warm, factual 2-3 sentence storefront About bio (120-340 chars).',
            },
            tagline: {
              type: 'string',
              description: 'Concise 1-line storefront tagline (max 80 chars).',
            },
          },
          required: ['description', 'tagline'],
        }
      : {
          type: 'object',
          properties: {
            description: {
              type: 'string',
              description: 'Short 1-2 sentence storefront product description (max 220 chars).',
            },
            instagramCaption: {
              type: 'string',
              description: 'Ready-to-post Instagram caption with local hashtags.',
            },
          },
          required: ['description', 'instagramCaption'],
        };

  const models = resolveCandidateModels();
  let lastError: ReturnType<typeof classifyError> | null = null;

  const invokeModel = async (modelId: string, includeImage: boolean): Promise<ProductCopyResponse> => {
    const thinkingLevel = resolveThinkingLevel(modelId);
    const promptText = buildPromptText(includeImage && Boolean(parsedImage));
    const interactionInput =
      includeImage && parsedImage
        ? [
            {
              type: 'image' as const,
              mime_type: parsedImage.mime_type,
              data: parsedImage.data,
            },
            {
              type: 'text' as const,
              text: promptText,
            },
          ]
        : promptText;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const interactionPromise = ai.interactions.create({
        model: modelId,
        input: interactionInput,
        system_instruction: systemInstruction,
        ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini interaction timed out after ${INTERACTION_TIMEOUT_MS}ms`));
        }, INTERACTION_TIMEOUT_MS);
      });

      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      const rawText = stripJsonFences(interaction.output_text || '');
      if (!rawText) {
        throw new Error(`Empty response from model ${modelId}`);
      }

      const parsed = JSON.parse(rawText) as Partial<ProductCopyResponse>;
      const description = String(parsed.description || '')
        .trim()
        .slice(0, mode === 'store_bio' ? 450 : 260);
      const instagramCaption = String(parsed.instagramCaption || '').trim().slice(0, 700);
      const tagline = String(parsed.tagline || '').trim().slice(0, 90);
      if (mode === 'store_bio') {
        if (!description) {
          throw new Error(`No store bio returned from model ${modelId}`);
        }
        return { description, tagline, instagramCaption: '' };
      }
      if (!description && !instagramCaption) {
        throw new Error(`No copy fields returned from model ${modelId}`);
      }
      return { description, instagramCaption };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  for (const modelId of models) {
    // Try with image first if present; if a 400 occurs on the image, automatically retry text-only
    let includeImage = Boolean(parsedImage);
    const maxAttempts = includeImage ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await invokeModel(modelId, includeImage);
      } catch (err) {
        const classified = classifyError(err);
        lastError = classified;
        console.warn(
          `[AI Product Copy] model=${modelId} withImage=${includeImage} attempt=${attempt}/${maxAttempts} failed: ${classified.detail}`
        );

        if (!classified.retryable) {
          throw new ProductCopyError(classified.httpStatus, classified.userMessage, classified.detail);
        }

        if (includeImage && attempt < maxAttempts) {
          includeImage = false;
          continue;
        }
        break;
      }
    }
  }

  throw new ProductCopyError(
    lastError?.httpStatus ?? 503,
    lastError?.userMessage ?? 'AI Writer could not generate copy right now. Please try again.',
    lastError?.detail
  );
}
