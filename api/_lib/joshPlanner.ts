import { GoogleGenAI } from '@google/genai';

export class JoshPlannerError extends Error {
  readonly httpStatus: number;
  readonly userMessage: string;

  constructor(httpStatus: number, userMessage: string, internalMessage?: string) {
    super(internalMessage || userMessage);
    this.name = 'JoshPlannerError';
    this.httpStatus = httpStatus;
    this.userMessage = userMessage;
  }
}

export interface JoshVendorProductContext {
  name: string;
  priceUsd?: number;
  unit?: string;
  foodType?: string;
  dietaryTags?: string[];
  variants?: string[];
}

export interface JoshVendorContext {
  id: string;
  name: string;
  slug?: string;
  bioHandle?: string;
  marketplace: 'food' | 'party';
  category: string;
  area?: string;
  city: string;
  state?: string;
  country: string;
  allStatesCoverage?: boolean;
  serviceStates?: string[];
  serviceAreas?: string[];
  planTier?: string;
  startingPriceUsd?: number;
  rating?: number;
  reviewCount?: number;
  tagline?: string;
  specialties?: string[];
  christmasSpecial?: boolean;
  christmasOffer?: string;
  products?: JoshVendorProductContext[];
}

export interface JoshChristmasDishContext {
  name: string;
  category: string;
  foodType?: string;
  priceInr?: number;
  serves?: string;
}

export interface JoshBoxBiteContext {
  name: string;
  category?: string;
  priceInr?: number;
  moq?: number;
  tagline?: string;
}

export interface WholeEventBrief {
  occasion: string;
  eventDate: string;
  timeSlot: string;
  locality: string;
  guestCount: number;
  budgetInr: number;
  dietary: string;
  venueType: string;
  services: string[];
  themeNotes?: string;
}

export interface EventBudgetAllocationItem {
  service: string;
  estimatedInr: number;
  sharePercent: number;
  recommendation: string;
  matchedVendorIds: string[];
}

export interface EventTimelineStep {
  timing: string;
  title: string;
  detail: string;
}

export interface WholeEventBlueprint {
  headline: string;
  styleDirection: string;
  foodAndCakeGuide: string;
  totalEstimatedInr: number;
  budgetBreakdown: EventBudgetAllocationItem[];
  timeline: EventTimelineStep[];
  moneySavingTips: string[];
}

export interface JoshPlannerRequest {
  mode?: 'chat' | 'full_event';
  eventBrief?: WholeEventBrief;
  message?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  vendors?: JoshVendorContext[];
  christmasDishes?: JoshChristmasDishContext[];
  boxBiteProducts?: JoshBoxBiteContext[];
  currency?: string;
  userLocation?: string;
  userCountry?: string;
  userState?: string;
  commissionPolicyText?: string;
}

const DEFAULT_COMMISSION_POLICY_TEXT =
  'Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.';

export interface JoshPlannerResult {
  reply: string;
  recommendedVendorIds: string[];
  estimatedBudget: string;
  checklist: string[];
  suggestedAction?: 'none' | 'box_and_bite' | 'list_business' | 'christmas_menu';
  eventBlueprint?: WholeEventBlueprint;
  model?: string;
  fallback?: boolean;
}

const KNOWN_COUNTRIES = [
  'India',
  'Dubai / UAE',
  'Sri Lanka',
  'Pakistan',
  'Bangladesh',
  'Nepal',
] as const;

function detectMentionedCountry(text: string): string | null {
  const lower = text.toLowerCase();
  if (/\b(pakistan|lahore|karachi|islamabad|rawalpindi|faisalabad|multan|peshawar)\b/.test(lower)) {
    return 'Pakistan';
  }
  if (/\b(nepal|kathmandu|pokhara|lalitpur|patan|bhaktapur|biratnagar)\b/.test(lower)) {
    return 'Nepal';
  }
  if (/\b(dubai|uae|abu dhabi|sharjah|ajman|al ain|ras al khaimah)\b/.test(lower)) {
    return 'Dubai / UAE';
  }
  if (/\b(sri lanka|colombo|kandy|galle|negombo|jaffna)\b/.test(lower)) {
    return 'Sri Lanka';
  }
  if (/\b(bangladesh|dhaka|chittagong|chattogram|sylhet|khulna|rajshahi)\b/.test(lower)) {
    return 'Bangladesh';
  }
  if (
    /\b(india|mumbai|delhi|bengaluru|bangalore|hyderabad|chennai|kolkata|pune|kochi|jaipur|ahmedabad|goa|chandigarh|lucknow|indore|surat|coimbatore|vizag|visakhapatnam|secunderabad|telangana|kerala|maharashtra|karnataka|tamil nadu|kukatpally|kphb|madhapur|gachibowli|kondapur|jubilee hills|banjara hills|miyapur|kompally)\b/.test(
      lower
    )
  ) {
    return 'India';
  }
  return null;
}

function rankAndTrimVendors(
  vendors: JoshVendorContext[],
  targetCountry: string | null,
  queryText: string
): JoshVendorContext[] {
  const qLower = queryText.toLowerCase();
  const tokens = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored = vendors.map((v) => {
    let score = 0;
    if (targetCountry && targetCountry !== 'All') {
      if (v.country.toLowerCase() === targetCountry.toLowerCase()) {
        score += 120;
      } else {
        score -= 80;
      }
    }
    if (v.planTier === 'business' || v.planTier === 'pro') score += 20;

    const hay = [
      v.name,
      v.category,
      v.city,
      v.area ?? '',
      v.state ?? '',
      v.country,
      v.tagline ?? '',
      ...(v.specialties ?? []),
      ...(v.serviceAreas ?? []),
      ...(v.serviceStates ?? []),
      ...(v.products ?? []).flatMap((p) => [
        p.name,
        p.foodType ?? '',
        ...(p.dietaryTags ?? []),
      ]),
    ]
      .join(' ')
      .toLowerCase();

    for (const tok of tokens) {
      if (hay.includes(tok)) score += 18;
    }

    if (v.city && qLower.includes(v.city.toLowerCase())) score += 45;
    if (v.area && qLower.includes(v.area.toLowerCase())) score += 40;
    if (v.christmasSpecial && /christmas|xmas|plum|yule|nye|new year|festive/.test(qLower)) {
      score += 35;
    }
    return { v, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const sameCountry =
    targetCountry && targetCountry !== 'All'
      ? scored.filter((item) => item.v.country.toLowerCase() === targetCountry.toLowerCase())
      : scored;

  if (sameCountry.length >= 6) {
    return sameCountry.slice(0, 80).map((s) => s.v);
  }
  return scored.slice(0, 80).map((s) => s.v);
}

function buildCompactVendorDirectory(vendors: JoshVendorContext[]): string {
  return vendors
    .map((v) => {
      const coverage = v.allStatesCoverage
        ? `All ${v.country}`
        : v.serviceStates && v.serviceStates.length > 0
          ? v.serviceStates.slice(0, 4).join('/')
          : '';
      const loc = [v.area, v.city, v.state, v.country].filter(Boolean).join(', ');
      const prodList = (v.products ?? [])
        .slice(0, 8)
        .map((p) => {
          const tags = [
            p.foodType === 'veg' ? 'Veg' : p.foodType === 'non-veg' ? 'Non-Veg' : '',
            ...(p.dietaryTags ?? []).slice(0, 3),
          ]
            .filter(Boolean)
            .join('/');
          const pricePart = p.priceUsd ? `~$${p.priceUsd}` : '';
          const unitPart = p.unit ? ` (${p.unit})` : '';
          const varPart = p.variants && p.variants.length > 0 ? ` [${p.variants.slice(0, 3).join(', ')}]` : '';
          return `${p.name}${pricePart ? ` ${pricePart}` : ''}${unitPart}${tags ? ` {${tags}}` : ''}${varPart}`;
        })
        .join(' ; ');

      return [
        `ID:${v.id}`,
        `Name:${v.name}`,
        `URL:/v/${v.slug || v.id}`,
        `Market:${v.marketplace === 'food' ? 'FindMyBites' : 'PimpMyParty'}`,
        `Cat:${v.category}`,
        `Loc:${loc}`,
        coverage ? `Covers:${coverage}` : '',
        v.planTier ? `Plan:${v.planTier}` : '',
        v.startingPriceUsd ? `From:$${v.startingPriceUsd}` : '',
        (v.reviewCount ?? 0) > 0 && (v.rating ?? 0) > 0
          ? `Rating:${v.rating} (${v.reviewCount} reviews)`
          : 'Rating:New',
        v.specialties?.length ? `Specialties:${v.specialties.slice(0, 5).join(', ')}` : '',
        v.christmasSpecial ? `ChristmasOffer:${v.christmasOffer || 'Taking Christmas & NYE Pre-Orders'}` : '',
        prodList ? `Menu:[${prodList}]` : '',
      ]
        .filter(Boolean)
        .join(' | ');
    })
    .join('\n');
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const PRIMARY_DEFAULT_MODEL = 'gemini-helium';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const INTERACTION_TIMEOUT_MS = 22_000;

function resolveCandidateModels(): string[] {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  const candidates = [
    ...(configured ? [configured] : []),
    PRIMARY_DEFAULT_MODEL,
    FALLBACK_MODEL,
  ];
  return Array.from(new Set(candidates));
}

function resolveThinkingLevelForModel(modelId: string): 'minimal' | 'low' | undefined {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-helium' || lower === 'gemini-3.5-flash-lite') {
    return 'minimal';
  }
  if (/^gemini-4-/i.test(lower)) {
    return 'low';
  }
  return undefined;
}

function classifyGeminiError(err: unknown): {
  retryable: boolean;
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
      httpStatus: 503,
      userMessage: 'Event Planner AI service is temporarily unavailable. Please try again later.',
      detail: `auth_error(${rawStatus || '403'}): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (rawStatus === 429 || upper.includes('RESOURCE_EXHAUSTED')) {
    return {
      retryable: true,
      httpStatus: 429,
      userMessage: 'Event Planner is busy right now. Please wait a few seconds and try again.',
      detail: `rate_limit(429): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (
    rawStatus === 503 ||
    rawStatus === 502 ||
    rawStatus === 504 ||
    rawStatus === 500 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('TIMEOUT') ||
    upper.includes('TIMED OUT') ||
    upper.includes('ECONNRESET') ||
    upper.includes('FETCH FAILED')
  ) {
    return {
      retryable: true,
      httpStatus: 503,
      userMessage: 'Event Planner is experiencing high demand right now. Please try again in a moment.',
      detail: `upstream_unavailable(${rawStatus || 'timeout'}): ${rawMessage.slice(0, 240)}`,
    };
  }

  if (rawStatus === 404 || upper.includes('NOT_FOUND')) {
    return {
      retryable: true,
      httpStatus: 503,
      userMessage: 'Event Planner could not reach the AI model right now. Please try again.',
      detail: `model_not_found(404): ${rawMessage.slice(0, 240)}`,
    };
  }

  return {
    retryable: false,
    httpStatus: 503,
    userMessage: 'Event Planner could not generate a plan right now. Please try again.',
    detail: `error(${rawStatus || 'unknown'}): ${rawMessage.slice(0, 240)}`,
  };
}

async function runStructuredJsonInteraction(params: {
  apiKey: string;
  systemInstruction: string;
  userPrompt: string;
  schema: Record<string, unknown>;
  modeLabel: 'full_event' | 'chat';
}): Promise<{ jsonText: string; model: string }> {
  const ai = createGeminiClient(params.apiKey);
  const models = resolveCandidateModels();
  let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;

  for (let idx = 0; idx < models.length; idx += 1) {
    const modelId = models[idx];
    const thinkingLevel = resolveThinkingLevelForModel(modelId);
    const maxAttemptsForModel = idx === 0 ? 2 : 1;

    for (let attempt = 1; attempt <= maxAttemptsForModel; attempt += 1) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const interactionPromise = ai.interactions.create({
          model: modelId,
          input: params.userPrompt,
          system_instruction: params.systemInstruction,
          ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`Gemini interaction timed out after ${INTERACTION_TIMEOUT_MS}ms`));
          }, INTERACTION_TIMEOUT_MS);
        });

        const interaction = await Promise.race([interactionPromise, timeoutPromise]);
        const outputText = stripJsonFences(interaction.output_text || '');
        if (!outputText) {
          throw new Error(`Empty JSON output from model ${modelId}`);
        }
        // Validate JSON parses cleanly before accepting
        JSON.parse(outputText);
        return { jsonText: outputText, model: modelId };
      } catch (err) {
        const classified = classifyGeminiError(err);
        lastClassified = classified;
        console.warn(
          `[JoshPlanner:${params.modeLabel}] model=${modelId} attempt=${attempt}/${maxAttemptsForModel} failed: ${classified.detail}`
        );
        if (!classified.retryable) {
          throw new JoshPlannerError(classified.httpStatus, classified.userMessage, classified.detail);
        }
        if (attempt < maxAttemptsForModel) {
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  throw new JoshPlannerError(
    lastClassified?.httpStatus || 503,
    lastClassified?.userMessage ||
      'Event Planner could not generate a plan right now. Please try again.',
    lastClassified?.detail || 'All Gemini model attempts failed'
  );
}

function filterValidVendorIds(
  ids: unknown,
  validVendorIds: Set<string>,
  vendors: JoshVendorContext[],
  effectiveCountry: string | null,
  maxCount: number
): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !validVendorIds.has(id) || seen.has(id)) continue;
    if (effectiveCountry && effectiveCountry !== 'All') {
      const found = vendors.find((v) => v.id === id);
      if (found && found.country.toLowerCase() !== effectiveCountry.toLowerCase()) continue;
    }
    seen.add(id);
    out.push(id);
    if (out.length >= maxCount) break;
  }
  return out;
}

function buildPlatformSystemHeader(params: {
  commissionPolicy: string;
  boxBiteContext: string;
  christmasContext: string;
  userLocation: string;
  effectiveCountry: string | null;
  userState: string;
  currency: string;
  vendorContext: string;
  vendorCount: number;
}): string {
  return `You are the **Plan your Event** Concierge for **FindMyBites × PimpMyParty** (www.findmybites.com).

## PLATFORM KNOWLEDGE:
1. **FindMyBites (Food Marketplace)**: Verified Home Bakers, Custom Birthday/Wedding Cakes, Eggless & Sugar-Free Cakes, Brownies, Cupcakes, Cheesecakes, Cloud Kitchens, Catering, Live Food Counters, Mocktail & Bartending Bars, Snack Boxes, Mithai & Gifting Hampers.
2. **PimpMyParty (Events Marketplace)**: Birthday & Wedding Decor, Balloon Stylists, Photography & Videography, DJs & Live Bands, Anchors/MCs, Magicians, Kids Entertainment, Return Gifts, Party Planners.
3. **Pricing & Commission Policy**: ${params.commissionPolicy} Never promise "0% commission, always", "zero commission, always", or unqualified "no commission". Every vendor gets a free one-page storefront and a free printable QR menu poster.
4. **Service Area**: Launching in Hyderabad first, with more cities soon.
5. **BOX & BITE (Corporate Gifting Sub-Brand)**: Custom branded corporate food & dessert gift boxes with custom logo sleeves, Build-Your-Own-Box builder, GST invoicing, bulk employee & client gifting.
   Live BOX & BITE Catalog: ${params.boxBiteContext}
6. **Christmas & NYE Specials**: Plum cakes, Yule logs, festive gift hampers, NYE bars & decor — plus a dedicated Hyderabad Christmas Dinner & Lunch Custom Menu Builder.
   Live Christmas Menu Highlights: ${params.christmasContext}
7. **For Vendors / Bakers / Cafes**: Anyone can list their store in 2 minutes across three plans: **Free Plan** (₹0 — one-page storefront, printable QR menu poster, up to 10 products, and quote inbox), **Business Plan** (₹299/mo · Founding ₹199/mo · ₹2,990/yr, 30-day free trial — for home bakers, caterers & event teams: top search ranking, unlimited products, custom menu builders, order board, promo codes, analytics & AI writer), and **Cafe & Shop Plan** (₹399/mo · Founding ₹249/mo · ₹3,990/yr, 30-day free trial — for cafes, restaurants, bakeries & walk-in shops: everything in Business Plan plus Digital Stamp Cards & Counter QR Standee). The Founding offer covers the first 50 paid stores shared across Business and Cafe & Shop plans for as long as the subscription stays active. Every vendor gets a live storefront (/v/slug), an Instagram Bio-Link (/@handle), Google Business Profile linking toolkit, Cake Pricing Kit calculator, and Growth Hub.
8. **LEAD-MODE PRIVACY RULE**: Never promise "direct WhatsApp ordering with the vendor" and never invent or share vendor phone numbers. Direct customers to open a vendor's storefront on FindMyBites and click **Get quote** (or submit their full event brief to FindMyBites Concierge) so their enquiry is routed cleanly through FindMyBites.

## CRITICAL GEOGRAPHY & ISOLATION RULES:
- Customer's detected location: ${params.userLocation || 'Not shared yet'}
- Customer's active country: ${params.effectiveCountry || 'India'}
- Customer's active state: ${params.userState || 'Not specified'}
- Customer's preferred currency: ${params.currency}
- **STRICT LOCATION RULE**: Never recommend a vendor from outside the customer's country or far outside their requested city/region. Never invent fake vendors or fake ratings. If no live vendor matches a requested category in that city, leave \`matchedVendorIds\` empty for that service and note that FindMyBites Concierge will source verified local quotes.

## LIVE VENDOR CATALOG (${params.vendorCount} relevant verified stores):
${params.vendorContext || 'No vendors loaded for this region yet.'}`;
}

async function runWholeEventBlueprint(params: {
  apiKey: string;
  brief: WholeEventBrief;
  rankedVendors: JoshVendorContext[];
  allVendors: JoshVendorContext[];
  validVendorIds: Set<string>;
  effectiveCountry: string | null;
  currency: string;
  platformHeader: string;
}): Promise<JoshPlannerResult> {
  const {
    apiKey,
    brief,
    allVendors,
    validVendorIds,
    effectiveCountry,
    currency,
    platformHeader,
  } = params;

  const systemInstruction = `${platformHeader}

## WHOLE-EVENT PLANNER MISSION:
Act like a seasoned Hyderabad event & celebration planner (similar to an end-to-end event planning concierge). Design a complete, realistic, ready-to-execute blueprint for the customer's ENTIRE event:
- Allocate the customer's total budget (₹${brief.budgetInr.toLocaleString('en-IN')}) across EVERY selected service so the sum of \`estimatedInr\` stays close to the target budget and \`sharePercent\` sums to ~100.
- For each selected service, give concrete, practical advice tailored to the guest count (${brief.guestCount}), dietary preference (${brief.dietary}), venue (${brief.venueType}), and locality (${brief.locality || 'Hyderabad'}).
- Match ONLY exact vendor IDs from the Live Vendor Catalog above that genuinely fit that specific service and region (0 to 2 vendor IDs per service). Never force-fit an unrelated vendor (e.g. do not assign a cake baker to DJ/Sound).
- Provide exact food & cake portion recommendations (e.g., cake weight in kg for ${brief.guestCount} guests, number of starters/mains/return boxes).
- Provide a crisp 4–6 step timeline from booking milestones down to Event Day run-of-show.
- Provide 2–3 practical local money-saving or coordination tips.
- Set \`suggestedAction\` to "box_and_bite" for Corporate Events or Return Gifts bulk hampers, "christmas_menu" for Festive / Christmas events, otherwise "none".`;

  const userPrompt = `Build a complete whole-event blueprint for this customer brief:
- Occasion: ${brief.occasion}
- Event Date: ${brief.eventDate || 'Upcoming'} (${brief.timeSlot || 'Evening'})
- Location / Area: ${brief.locality || 'Hyderabad'}
- Guest Count: ${brief.guestCount} guests
- Target Total Budget: ₹${brief.budgetInr.toLocaleString('en-IN')} (${currency})
- Dietary Preference: ${brief.dietary || 'Flexible'}
- Venue / Setting: ${brief.venueType || 'At Home / Apartment'}
- Selected Services Needed: ${brief.services.join(', ')}
${brief.themeNotes ? `- Theme & Special Notes: ${brief.themeNotes}` : ''}`;

  const { jsonText, model: modelId } = await runStructuredJsonInteraction({
    apiKey,
    systemInstruction,
    userPrompt,
    modeLabel: 'full_event',
    schema: {
      type: 'object',
      properties: {
        headline: {
          type: 'string',
          description:
            'Crisp title for the event plan, e.g. "Pastel Birthday Plan for 40 Guests in Kukatpally".',
        },
        reply: {
          type: 'string',
          description:
            'Short 2-sentence warm concierge overview of how the whole event comes together.',
        },
        styleDirection: {
          type: 'string',
          description:
            '2–3 practical sentences describing the event vibe, decor flow, and guest experience.',
        },
        foodAndCakeGuide: {
          type: 'string',
          description:
            'Exact practical cake weight, menu item count, and portion guidance for the guest count and dietary preference.',
        },
        budgetBreakdown: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              service: { type: 'string', description: 'Name of the selected service.' },
              estimatedInr: { type: 'integer', description: 'Allocated INR amount for this service.' },
              sharePercent: { type: 'integer', description: 'Percentage of total budget (1–100).' },
              recommendation: {
                type: 'string',
                description:
                  'Specific what-to-book recommendation for this service (1–2 crisp sentences).',
              },
              matchedVendorIds: {
                type: 'array',
                items: { type: 'string' },
                description:
                  '0 to 2 exact matching vendor IDs from the live catalog for this service only.',
              },
            },
            required: ['service', 'estimatedInr', 'sharePercent', 'recommendation', 'matchedVendorIds'],
          },
        },
        timeline: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              timing: {
                type: 'string',
                description: 'Milestone timing, e.g. "14 Days Before" or "Event Day · 4:00 PM".',
              },
              title: { type: 'string', description: 'Short milestone title.' },
              detail: { type: 'string', description: 'Specific action to complete at this milestone.' },
            },
            required: ['timing', 'title', 'detail'],
          },
        },
        moneySavingTips: {
          type: 'array',
          items: { type: 'string' },
          description: '2 to 3 concise, practical ways to save money or avoid last-minute stress.',
        },
        checklist: {
          type: 'array',
          items: { type: 'string' },
          description: '4 to 6 crisp, actionable tasks the customer can tick off.',
        },
        suggestedAction: {
          type: 'string',
          description: 'One of: none, box_and_bite, list_business, christmas_menu',
        },
      },
      required: [
        'headline',
        'reply',
        'styleDirection',
        'foodAndCakeGuide',
        'budgetBreakdown',
        'timeline',
        'moneySavingTips',
        'checklist',
      ],
    },
  });

  const parsed = JSON.parse(jsonText) as {
    headline?: string;
    reply?: string;
    styleDirection?: string;
    foodAndCakeGuide?: string;
    budgetBreakdown?: Array<Partial<EventBudgetAllocationItem>>;
    timeline?: Array<Partial<EventTimelineStep>>;
    moneySavingTips?: string[];
    checklist?: string[];
    suggestedAction?: string;
  };

  const rawBreakdown = Array.isArray(parsed.budgetBreakdown) ? parsed.budgetBreakdown : [];
  const prelimBreakdown: EventBudgetAllocationItem[] = rawBreakdown
    .filter((item) => item && typeof item.service === 'string' && item.service.trim())
    .slice(0, 10)
    .map((item) => ({
      service: String(item.service).trim(),
      estimatedInr: Math.max(0, Math.round(Number(item.estimatedInr) || 0)),
      sharePercent: Math.max(1, Math.min(100, Math.round(Number(item.sharePercent) || 0))),
      recommendation: String(item.recommendation || '').trim(),
      matchedVendorIds: filterValidVendorIds(
        item.matchedVendorIds,
        validVendorIds,
        allVendors,
        effectiveCountry,
        2
      ),
    }));

  const summedEstimatedInr = prelimBreakdown.reduce((sum, b) => sum + b.estimatedInr, 0);
  const totalEstimatedInr = summedEstimatedInr > 0 ? summedEstimatedInr : brief.budgetInr;
  const budgetBreakdown: EventBudgetAllocationItem[] =
    summedEstimatedInr > 0
      ? prelimBreakdown.map((item) => ({
          ...item,
          sharePercent: Math.max(
            1,
            Math.min(100, Math.round((item.estimatedInr / summedEstimatedInr) * 100))
          ),
        }))
      : prelimBreakdown;

  const allMatchedIds = Array.from(
    new Set(budgetBreakdown.flatMap((b) => b.matchedVendorIds))
  ).slice(0, 6);

  const timeline: EventTimelineStep[] = (Array.isArray(parsed.timeline) ? parsed.timeline : [])
    .filter((t) => t && typeof t.timing === 'string' && typeof t.title === 'string')
    .slice(0, 6)
    .map((t) => ({
      timing: String(t.timing).trim(),
      title: String(t.title).trim(),
      detail: String(t.detail || '').trim(),
    }));

  const moneySavingTips = (Array.isArray(parsed.moneySavingTips) ? parsed.moneySavingTips : [])
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .slice(0, 4);

  const checklist = (Array.isArray(parsed.checklist) ? parsed.checklist : [])
    .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    .slice(0, 6);

  const validActions = new Set(['none', 'box_and_bite', 'list_business', 'christmas_menu']);
  const suggestedAction =
    typeof parsed.suggestedAction === 'string' && validActions.has(parsed.suggestedAction)
      ? (parsed.suggestedAction as JoshPlannerResult['suggestedAction'])
      : 'none';

  const eventBlueprint: WholeEventBlueprint = {
    headline:
      typeof parsed.headline === 'string' && parsed.headline.trim()
        ? parsed.headline.trim()
        : `${brief.occasion} Plan for ${brief.guestCount} Guests in ${brief.locality || 'Hyderabad'}`,
    styleDirection:
      typeof parsed.styleDirection === 'string' && parsed.styleDirection.trim()
        ? parsed.styleDirection.trim()
        : `A well-paced ${brief.occasion.toLowerCase()} plan tailored for ${brief.guestCount} guests at your ${brief.venueType.toLowerCase()}.`,
    foodAndCakeGuide:
      typeof parsed.foodAndCakeGuide === 'string' && parsed.foodAndCakeGuide.trim()
        ? parsed.foodAndCakeGuide.trim()
        : `Plan portions for ${brief.guestCount} guests (${brief.dietary}).`,
    totalEstimatedInr,
    budgetBreakdown,
    timeline,
    moneySavingTips,
  };

  return {
    reply:
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : `Here is your complete ${brief.occasion} blueprint for ${brief.guestCount} guests in ${brief.locality || 'Hyderabad'}.`,
    recommendedVendorIds: allMatchedIds,
    estimatedBudget: `₹${totalEstimatedInr.toLocaleString('en-IN')}`,
    checklist,
    suggestedAction,
    eventBlueprint,
    model: modelId,
  };
}

export async function runJoshEventPlanner(body: JoshPlannerRequest): Promise<JoshPlannerResult> {
  const {
    mode = 'chat',
    eventBrief,
    message = '',
    history = [],
    vendors = [],
    christmasDishes = [],
    boxBiteProducts = [],
    currency = 'INR',
    userLocation = '',
    userCountry = '',
    userState = '',
    commissionPolicyText = '',
  } = body;

  const commissionPolicy =
    String(commissionPolicyText || '').trim() || DEFAULT_COMMISSION_POLICY_TEXT;

  const trimmedMessage = String(message).trim();
  if (mode !== 'full_event' && !trimmedMessage) {
    throw new JoshPlannerError(400, 'Please type a message to ask the Event Planner.');
  }

  const combinedUserText = [
    ...history.filter((h) => h.role === 'user').slice(-3).map((h) => h.text),
    trimmedMessage,
    eventBrief
      ? [
          eventBrief.occasion,
          eventBrief.locality,
          eventBrief.dietary,
          eventBrief.venueType,
          eventBrief.themeNotes || '',
          ...eventBrief.services,
        ].join(' ')
      : '',
  ].join(' ');

  const mentionedCountry = detectMentionedCountry(combinedUserText);
  const effectiveCountry =
    mentionedCountry ||
    (userCountry && userCountry !== 'All' && (KNOWN_COUNTRIES as readonly string[]).includes(userCountry)
      ? userCountry
      : null);

  const rankedVendors = rankAndTrimVendors(vendors, effectiveCountry, combinedUserText);
  const validVendorIds = new Set(vendors.map((v) => v.id));

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new JoshPlannerError(
      503,
      'AI Event Planner is temporarily unavailable right now. You can still send your event brief directly to FindMyBites Concierge below.',
      'GEMINI_API_KEY is not configured'
    );
  }

  const vendorContext = buildCompactVendorDirectory(rankedVendors);

  const christmasContext =
    christmasDishes.length > 0
      ? christmasDishes
          .slice(0, 35)
          .map(
            (d) =>
              `${d.name} (${d.category}, ${d.foodType || 'mixed'}${d.priceInr ? `, ₹${d.priceInr}` : ''}${d.serves ? `, ${d.serves}` : ''})`
          )
          .join(' | ')
      : 'Custom Hyderabad Christmas Dinner & Lunch Menu (Roast Chicken, Plum Cakes, Biryani, Appetizers, Desserts) + Pan-regional Christmas Plum Cake Bakers.';

  const boxBiteContext =
    boxBiteProducts.length > 0
      ? boxBiteProducts
          .slice(0, 20)
          .map(
            (b) =>
              `${b.name}${b.category ? ` [${b.category}]` : ''}${b.priceInr ? ` ₹${b.priceInr}` : ''}${b.moq ? ` (MOQ ${b.moq})` : ''}${b.tagline ? ` - ${b.tagline}` : ''}`
          )
          .join(' | ')
      : 'BOX & BITE Corporate Food Gifting: Custom branded dessert boxes, brownie hampers, healthy dry-fruit & artisan treat boxes with company logo sleeves, GST billing, pan-India dispatch.';

  const platformHeader = buildPlatformSystemHeader({
    commissionPolicy,
    boxBiteContext,
    christmasContext,
    userLocation,
    effectiveCountry,
    userState,
    currency,
    vendorContext,
    vendorCount: rankedVendors.length,
  });

  if (mode === 'full_event' && eventBrief) {
    return runWholeEventBlueprint({
      apiKey,
      brief: eventBrief,
      rankedVendors,
      allVendors: vendors,
      validVendorIds,
      effectiveCountry,
      currency,
      platformHeader,
    });
  }

  const systemInstruction = `${platformHeader}

## RESPONSE STYLE:
- Warm, practical, crisp, and tailored to what the user asked (birthday cakes, brownies, eggless cakes, weddings, house parties, corporate gifting, or listing a business).
- Reference REAL products, prices (converted roughly into ${currency} if helpful), dietary tags (Eggless, Pure Veg, Sugar-Free, Jaggery, etc.), and specific vendor names from the live catalog below.
- Only return vendor IDs in \`recommendedVendorIds\` that appear EXACTLY in the Live Catalog below and match the customer's country (max 4 IDs).
- Set \`suggestedAction\` to:
  - "box_and_bite" if the user asks about corporate gifting, bulk office boxes, employee hampers, or BOX & BITE.
  - "list_business" if the user asks how to join/list as a baker/vendor or asks about vendor plans.
  - "christmas_menu" if the user asks about Hyderabad Christmas dinner/lunch feast or Christmas plum cake specials.
  - "none" otherwise.`;

  const conversationLines = history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'Customer' : 'Event Planner'}: ${h.text}`)
    .join('\n');

  const userPrompt = `${conversationLines ? `Recent conversation:\n${conversationLines}\n\n` : ''}Customer's latest message: ${trimmedMessage}`;

  const { jsonText, model: modelId } = await runStructuredJsonInteraction({
    apiKey,
    systemInstruction,
    userPrompt,
    modeLabel: 'chat',
    schema: {
      type: 'object',
      properties: {
        reply: {
          type: 'string',
          description:
            'Warm, detailed, actionable answer referencing real local vendors, specific products/dietary options, or platform features. Use concise formatting.',
        },
        recommendedVendorIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Up to 4 exact vendor IDs from the live catalog matching the customer country & request.',
        },
        estimatedBudget: {
          type: 'string',
          description:
            'Realistic estimated budget range in the user currency (or "Free to start" for vendor listing queries).',
        },
        checklist: {
          type: 'array',
          items: { type: 'string' },
          description: '3 to 5 crisp, actionable next steps.',
        },
        suggestedAction: {
          type: 'string',
          description: 'One of: none, box_and_bite, list_business, christmas_menu',
        },
      },
      required: ['reply', 'recommendedVendorIds', 'estimatedBudget', 'checklist'],
    },
  });

  const parsed = JSON.parse(jsonText) as Partial<JoshPlannerResult>;

  const filteredIds = filterValidVendorIds(
    parsed.recommendedVendorIds,
    validVendorIds,
    vendors,
    effectiveCountry,
    4
  );

  const validActions = new Set(['none', 'box_and_bite', 'list_business', 'christmas_menu']);
  const suggestedAction =
    typeof parsed.suggestedAction === 'string' && validActions.has(parsed.suggestedAction)
      ? (parsed.suggestedAction as JoshPlannerResult['suggestedAction'])
      : 'none';

  return {
    reply:
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'Here is your personalized event plan.',
    recommendedVendorIds: filteredIds,
    estimatedBudget:
      typeof parsed.estimatedBudget === 'string' && parsed.estimatedBudget.trim()
        ? parsed.estimatedBudget.trim()
        : `Custom quote in ${currency}`,
    checklist: Array.isArray(parsed.checklist)
      ? parsed.checklist.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 5)
      : [],
    suggestedAction,
    model: modelId,
  };
}
