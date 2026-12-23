import { useMemo, useState } from 'react';
import {
  Cake,
  Calendar,
  Check,
  Eye,
  Heart,
  Layers,
  MessageCircle,
  Send,
  ShoppingBag,
  Sparkles,
  Type,
} from 'lucide-react';
import { CurrencyCode, Vendor, VendorProduct, buildWhatsAppUrl, formatMoney } from '../data/vendors';
import {
  CAKE_DESIGNS,
  CAKE_FLAVOURS,
  CAKE_SHAPES,
  CAKE_WEIGHTS,
  CakeDesignId,
  CakeFlavourOption,
  CakeShapeId,
  CakeWeightId,
  ComposedCustomCakePayload,
  buildCustomCakeSummaryNotes,
  buildCustomCakeWhatsAppMessage,
  findVendorBaseCakePricing,
} from '../utils/cakeDesigner';
import { EditorialBoxReceipt } from './TactileStorefrontElements';

interface CustomCakeBuilderProps {
  vendor: Vendor;
  currency: CurrencyCode;
  shareUrl?: string;
  leadModeActive?: boolean;
  allowDirectOrder?: boolean;
  onAddCustomCakeToBasket?: (payload: ComposedCustomCakePayload) => void;
  onGetQuote?: (vendor: Vendor, prefillNote?: string) => void;
  onTrackWhatsAppClick?: (vendorId: string) => void;
}

function getDefaultOccasionDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 2);
  return date.toISOString().slice(0, 10);
}

/* -------------------------------------------------------------------------- */
/* Lightweight Pure-SVG Live Cake Artwork (Zero external assets, 60fps CSS)   */
/* -------------------------------------------------------------------------- */

function SideCakeIllustration({
  flavour,
  tiers,
  design,
  cakeText,
}: {
  flavour: CakeFlavourOption;
  tiers: 1 | 2;
  design: CakeDesignId;
  cakeText: string;
}) {
  const isTwoTier = tiers === 2;
  const trimmedText = cakeText.trim();

  return (
    <svg
      viewBox="0 0 360 280"
      className="h-auto w-full max-w-[330px] select-none drop-shadow-[0_14px_20px_rgba(44,24,14,0.16)]"
      role="img"
      aria-label={`${flavour.name} ${isTwoTier ? 'two-tier' : 'single-tier'} custom cake preview`}
    >
      <defs>
        <linearGradient id={`frost-${flavour.id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={flavour.frostingShade} />
          <stop offset="32%" stopColor={flavour.frosting} />
          <stop offset="72%" stopColor={flavour.frosting} />
          <stop offset="100%" stopColor={flavour.frostingShade} />
        </linearGradient>
        <linearGradient id="cake-stand" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#D8C8B8" />
          <stop offset="50%" stopColor="#F8F2EA" />
          <stop offset="100%" stopColor="#CBB7A4" />
        </linearGradient>
      </defs>

      {/* Soft ambient shadow on tabletop */}
      <ellipse cx="180" cy="254" rx="116" ry="12" fill="rgba(44,24,14,0.14)" />

      {/* Ceramic Cake Stand */}
      <path d="M148 228 L212 228 L202 250 L158 250 Z" fill="url(#cake-stand)" />
      <ellipse cx="180" cy="250" rx="54" ry="8" fill="#E9DEC9" stroke="#CBB7A4" strokeWidth="1" />
      <ellipse cx="180" cy="226" rx="124" ry="15" fill="url(#cake-stand)" stroke="#D4C2B0" strokeWidth="1.2" />

      {/* Base Tier */}
      <g>
        <rect
          x="74"
          y={isTwoTier ? 148 : 122}
          width="212"
          height={isTwoTier ? 74 : 100}
          rx="14"
          fill={`url(#frost-${flavour.id})`}
        />
        {/* Subtle bottom rim ellipse */}
        <ellipse
          cx="180"
          cy="222"
          rx="106"
          ry="11"
          fill={flavour.frostingShade}
          opacity="0.55"
        />
        {/* Piped pearl border along cake base */}
        {Array.from({ length: 15 }).map((_, i) => (
          <circle
            key={i}
            cx={82 + i * 14}
            cy={221}
            r="4.2"
            fill={flavour.frosting}
            stroke={flavour.frostingShade}
            strokeWidth="0.8"
          />
        ))}
        {/* Top surface of base tier */}
        <ellipse
          cx="180"
          cy={isTwoTier ? 148 : 122}
          rx="106"
          ry="16"
          fill={flavour.frosting}
          stroke={flavour.frostingShade}
          strokeWidth="1"
        />

        {/* Base Tier Design Finishes */}
        {design === 'drip' && (
          <path
            d={
              isTwoTier
                ? 'M74 148 Q180 162 286 148 L286 168 Q276 186 266 166 Q256 192 244 168 Q230 180 218 164 Q202 195 186 168 Q170 185 156 165 Q138 190 122 167 Q108 182 96 164 Q85 185 74 166 Z'
                : 'M74 122 Q180 136 286 122 L286 146 Q276 172 264 146 Q252 178 238 148 Q224 164 210 144 Q194 182 178 148 Q162 168 148 145 Q132 176 116 148 Q102 164 90 144 Q82 166 74 144 Z'
            }
            fill={flavour.drip}
            opacity="0.92"
          />
        )}

        {design === 'sprinkles' && (
          <g>
            {[
              { x: 96, y: 174, r: 24, c: '#E6677C' },
              { x: 118, y: 196, r: -18, c: '#F2B84B' },
              { x: 142, y: 180, r: 40, c: '#7AB874' },
              { x: 168, y: 202, r: -30, c: '#FFF5E8' },
              { x: 196, y: 178, r: 15, c: '#E6677C' },
              { x: 222, y: 198, r: -22, c: '#F2B84B' },
              { x: 248, y: 176, r: 35, c: '#7AB874' },
              { x: 266, y: 196, r: -14, c: '#FFF5E8' },
              { x: 130, y: 162, r: 10, c: '#F2B84B' },
              { x: 212, y: 164, r: -35, c: '#FFF5E8' },
            ].map((sp, i) => (
              <rect
                key={i}
                x={sp.x}
                y={isTwoTier ? sp.y + 8 : sp.y}
                width="9"
                height="3.2"
                rx="1.6"
                fill={sp.c}
                transform={`rotate(${sp.r} ${sp.x} ${isTwoTier ? sp.y + 8 : sp.y})`}
              />
            ))}
          </g>
        )}

        {design === 'flowers' && (
          <g>
            {[94, 126, 234, 266].map((cx, i) => {
              const cy = isTwoTier ? 152 : 126;
              return (
                <g key={i} transform={`translate(${cx}, ${cy})`}>
                  <ellipse cx="-8" cy="5" rx="7" ry="3.5" fill="#7D9B56" transform="rotate(-24)" />
                  <ellipse cx="8" cy="5" rx="7" ry="3.5" fill="#7D9B56" transform="rotate(24)" />
                  <circle cx="0" cy="0" r="9" fill={flavour.accent} />
                  <circle cx="-2" cy="-2" r="5" fill="#FFF8F0" opacity="0.35" />
                  <circle cx="0" cy="0" r="2.5" fill="#F6CF6B" />
                </g>
              );
            })}
          </g>
        )}

        {design === 'classic' && (
          <path
            d={isTwoTier ? 'M78 184 Q180 194 282 184' : 'M78 174 Q180 184 282 174'}
            fill="none"
            stroke={flavour.accent}
            strokeWidth="2.2"
            strokeDasharray="6 6"
            opacity="0.65"
          />
        )}
      </g>

      {/* Optional Second Tier */}
      {isTwoTier && (
        <g>
          <rect
            x="110"
            y="80"
            width="140"
            height="66"
            rx="12"
            fill={`url(#frost-${flavour.id})`}
          />
          <ellipse
            cx="180"
            cy="80"
            rx="70"
            ry="11"
            fill={flavour.frosting}
            stroke={flavour.frostingShade}
            strokeWidth="1"
          />
          {Array.from({ length: 10 }).map((_, i) => (
            <circle
              key={i}
              cx={117 + i * 14}
              cy={146}
              r="3.4"
              fill={flavour.frosting}
              stroke={flavour.frostingShade}
              strokeWidth="0.7"
            />
          ))}
          {design === 'drip' && (
            <path
              d="M110 80 Q180 92 250 80 L250 98 Q240 116 230 98 Q218 122 204 98 Q190 112 178 96 Q164 118 150 98 Q136 112 124 96 Q116 112 110 98 Z"
              fill={flavour.drip}
              opacity="0.92"
            />
          )}
          {design === 'flowers' && (
            <g>
              {[136, 180, 224].map((cx, i) => (
                <g key={i} transform={`translate(${cx}, 80)`}>
                  <ellipse cx="-7" cy="4" rx="6" ry="3" fill="#7D9B56" transform="rotate(-20)" />
                  <ellipse cx="7" cy="4" rx="6" ry="3" fill="#7D9B56" transform="rotate(20)" />
                  <circle cx="0" cy="0" r="8" fill={flavour.accent} />
                  <circle cx="0" cy="0" r="2.2" fill="#F6CF6B" />
                </g>
              ))}
            </g>
          )}
          {design === 'sprinkles' && (
            <g>
              {[
                { x: 126, y: 102, r: 22, c: '#E6677C' },
                { x: 152, y: 118, r: -16, c: '#F2B84B' },
                { x: 184, y: 104, r: 30, c: '#7AB874' },
                { x: 214, y: 120, r: -25, c: '#FFF5E8' },
                { x: 234, y: 104, r: 12, c: '#E6677C' },
              ].map((sp, i) => (
                <rect
                  key={i}
                  x={sp.x}
                  y={sp.y}
                  width="7.5"
                  height="2.8"
                  rx="1.4"
                  fill={sp.c}
                  transform={`rotate(${sp.r} ${sp.x} ${sp.y})`}
                />
              ))}
            </g>
          )}
        </g>
      )}

      {/* Taper Birthday Candle on Top */}
      <g transform={`translate(180, ${isTwoTier ? 72 : 114})`}>
        <rect x="-4.5" y="-34" width="9" height="34" rx="3" fill="#FFF8EE" stroke="#DFC7AC" strokeWidth="1" />
        <path d="M-4.5 -24 L4.5 -18 M-4.5 -14 L4.5 -8" stroke="#C87556" strokeWidth="1.6" />
        <path d="M0 -34 L0 -39" stroke="#5A3929" strokeWidth="1.3" />
        {/* Warm golden candle flame */}
        <path
          d="M0 -54 C5 -47 6 -41 0 -38 C-6 -41 -5 -47 0 -54 Z"
          fill="#F5A623"
        />
        <path
          d="M0 -49 C2.5 -45 3 -42 0 -40 C-3 -42 -2.5 -45 0 -49 Z"
          fill="#FFF3B0"
        />
      </g>

      {/* Chocolate Plaque showing live text right on the cake front */}
      {trimmedText && (
        <g transform={`translate(180, ${isTwoTier ? 190 : 176})`}>
          <rect
            x="-68"
            y="-18"
            width="136"
            height="36"
            rx="8"
            fill="#FFFDF9"
            stroke="#DFCEBC"
            strokeWidth="1.4"
          />
          <text
            x="0"
            y="4"
            textAnchor="middle"
            fill="#3B231A"
            fontSize={trimmedText.length > 22 ? '9.5' : trimmedText.length > 15 ? '11' : '12.5'}
            fontWeight="600"
            fontStyle="italic"
            style={{ fontFamily: 'var(--font-editorial), Georgia, serif' }}
          >
            {trimmedText.length > 28 ? `${trimmedText.slice(0, 27)}…` : trimmedText}
          </text>
        </g>
      )}
    </svg>
  );
}

function TopDownCakeIllustration({
  flavour,
  shape,
  design,
  cakeText,
}: {
  flavour: CakeFlavourOption;
  shape: CakeShapeId;
  design: CakeDesignId;
  cakeText: string;
}) {
  const displayText = cakeText.trim() || 'Happy Birthday!';
  const words = displayText.split(/\s+/);
  // Split nicely into up to 3 lines for legible cake top piping
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length <= 14) {
      current = (current + ' ' + word).trim();
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  const clampedLines = lines.slice(0, 3);

  return (
    <svg
      viewBox="0 0 320 280"
      className="h-auto w-full max-w-[300px] select-none drop-shadow-[0_14px_22px_rgba(44,24,14,0.16)]"
      role="img"
      aria-label={`Top-down view of ${shape} ${flavour.name} cake with text ${displayText}`}
    >
      {/* Porcelain Cake Plate */}
      <circle cx="160" cy="140" r="126" fill="#FBF7F2" stroke="#E0D2C1" strokeWidth="2" />
      <circle cx="160" cy="140" r="115" fill="none" stroke="#EFE4D6" strokeWidth="1" />

      {/* Cake Shape Body */}
      {shape === 'round' && (
        <>
          <circle
            cx="160"
            cy="140"
            r="96"
            fill={flavour.frosting}
            stroke={flavour.frostingShade}
            strokeWidth="3"
          />
          {design === 'drip' && (
            <circle
              cx="160"
              cy="140"
              r="92"
              fill="none"
              stroke={flavour.drip}
              strokeWidth="7"
              strokeDasharray="18 6 10 5"
              opacity="0.88"
            />
          )}
          <circle
            cx="160"
            cy="140"
            r="84"
            fill="none"
            stroke={flavour.frostingShade}
            strokeWidth="2.5"
            strokeDasharray="4 6"
          />
        </>
      )}

      {shape === 'square' && (
        <>
          <rect
            x="66"
            y="46"
            width="188"
            height="188"
            rx="20"
            fill={flavour.frosting}
            stroke={flavour.frostingShade}
            strokeWidth="3"
          />
          {design === 'drip' && (
            <rect
              x="71"
              y="51"
              width="178"
              height="178"
              rx="16"
              fill="none"
              stroke={flavour.drip}
              strokeWidth="6"
              strokeDasharray="16 6"
              opacity="0.88"
            />
          )}
          <rect
            x="80"
            y="60"
            width="160"
            height="160"
            rx="12"
            fill="none"
            stroke={flavour.frostingShade}
            strokeWidth="2"
            strokeDasharray="4 6"
          />
        </>
      )}

      {shape === 'heart' && (
        <>
          <path
            d="M160 228 C160 228 62 168 62 106 C62 68 91 46 121 46 C140 46 154 57 160 72 C166 57 180 46 199 46 C229 46 258 68 258 106 C258 168 160 228 160 228 Z"
            fill={flavour.frosting}
            stroke={flavour.frostingShade}
            strokeWidth="3.2"
          />
          {design === 'drip' && (
            <path
              d="M160 220 C160 220 70 164 70 107 C70 74 96 54 122 54 C140 54 153 65 160 79 C167 65 180 54 198 54 C224 54 250 74 250 107 C250 164 160 220 160 220 Z"
              fill="none"
              stroke={flavour.drip}
              strokeWidth="5.5"
              strokeDasharray="14 6"
              opacity="0.86"
            />
          )}
        </>
      )}

      {/* Design Accents around perimeter */}
      {design === 'flowers' && (
        <g>
          {[
            { x: 102, y: 84 },
            { x: 218, y: 84 },
            { x: 104, y: 192 },
            { x: 216, y: 192 },
          ].map((pt, i) => (
            <g key={i} transform={`translate(${pt.x}, ${pt.y})`}>
              <ellipse cx="-8" cy="4" rx="7" ry="3.5" fill="#7D9B56" transform="rotate(-25)" />
              <ellipse cx="8" cy="4" rx="7" ry="3.5" fill="#7D9B56" transform="rotate(25)" />
              <circle cx="0" cy="0" r="10" fill={flavour.accent} />
              <circle cx="-2" cy="-2" r="5.5" fill="#FFF8F0" opacity="0.35" />
              <circle cx="0" cy="0" r="2.8" fill="#F6CF6B" />
            </g>
          ))}
        </g>
      )}

      {design === 'sprinkles' && (
        <g>
          {[
            { x: 112, y: 78, r: 20, c: '#E6677C' },
            { x: 160, y: 66, r: -15, c: '#F2B84B' },
            { x: 208, y: 80, r: 35, c: '#7AB874' },
            { x: 92, y: 140, r: -30, c: '#F2B84B' },
            { x: 228, y: 142, r: 22, c: '#E6677C' },
            { x: 118, y: 202, r: 14, c: '#7AB874' },
            { x: 162, y: 212, r: -24, c: '#E6677C' },
            { x: 202, y: 198, r: 40, c: '#F2B84B' },
          ].map((sp, i) => (
            <rect
              key={i}
              x={sp.x}
              y={sp.y}
              width="9"
              height="3.4"
              rx="1.7"
              fill={sp.c}
              transform={`rotate(${sp.r} ${sp.x} ${sp.y})`}
            />
          ))}
        </g>
      )}

      {/* Piped Live Cake Lettering */}
      <g>
        {clampedLines.map((line, idx) => {
          const offset = (idx - (clampedLines.length - 1) / 2) * 24;
          return (
            <text
              key={idx}
              x="160"
              y={142 + offset}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={flavour.textColor}
              fontSize={clampedLines.length === 3 ? '17' : '20'}
              fontWeight="600"
              fontStyle="italic"
              style={{ fontFamily: 'var(--font-editorial), Georgia, serif' }}
            >
              {line}
            </text>
          );
        })}
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Visual Custom Cake Designer Studio                                    */
/* -------------------------------------------------------------------------- */

export function CustomCakeBuilder({
  vendor,
  currency,
  shareUrl,
  leadModeActive = false,
  allowDirectOrder = false,
  onAddCustomCakeToBasket,
  onGetQuote,
  onTrackWhatsAppClick,
}: CustomCakeBuilderProps) {
  const [flavourId, setFlavourId] = useState<string>(CAKE_FLAVOURS[0].id);
  const [weightId, setWeightId] = useState<CakeWeightId>('1kg');
  const [shapeId, setShapeId] = useState<CakeShapeId>('round');
  const [designId, setDesignId] = useState<CakeDesignId>('drip');
  const [eggless, setEggless] = useState<boolean>(true);
  const [cakeText, setCakeText] = useState<string>('Happy Birthday!');
  const [cardMessage, setCardMessage] = useState<string>('');
  const [occasionDate, setOccasionDate] = useState<string>(getDefaultOccasionDate);
  const [previewAngle, setPreviewAngle] = useState<'top' | 'side'>('side');
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);

  const selectedFlavour = useMemo(
    () => CAKE_FLAVOURS.find((f) => f.id === flavourId) || CAKE_FLAVOURS[0],
    [flavourId]
  );
  const selectedWeight = useMemo(
    () => CAKE_WEIGHTS.find((w) => w.id === weightId) || CAKE_WEIGHTS[1],
    [weightId]
  );
  const selectedShape = useMemo(
    () => CAKE_SHAPES.find((s) => s.id === shapeId) || CAKE_SHAPES[0],
    [shapeId]
  );
  const selectedDesign = useMemo(
    () => CAKE_DESIGNS.find((d) => d.id === designId) || CAKE_DESIGNS[0],
    [designId]
  );

  const basePricing = useMemo(() => findVendorBaseCakePricing(vendor), [vendor]);

  const estimatedUsd = useMemo(() => {
    if (!basePricing) return null;
    const designAddon = selectedDesign.id === 'flowers' ? 1.08 : 1;
    return Number((basePricing.pricePerKgUsd * selectedWeight.multiplier * designAddon).toFixed(2));
  }, [basePricing, selectedWeight.multiplier, selectedDesign.id]);

  const summaryNotes = useMemo(
    () =>
      buildCustomCakeSummaryNotes({
        flavourName: selectedFlavour.name,
        weightLabel: selectedWeight.label,
        shapeLabel: selectedShape.label,
        designLabel: selectedDesign.label,
        eggless,
        cakeText,
        cardMessage,
        occasionDate,
      }),
    [
      selectedFlavour.name,
      selectedWeight.label,
      selectedShape.label,
      selectedDesign.label,
      eggless,
      cakeText,
      cardMessage,
      occasionDate,
    ]
  );

  const whatsappHref = useMemo(() => {
    const msg = buildCustomCakeWhatsAppMessage({
      vendor,
      currency,
      shareUrl,
      flavour: selectedFlavour,
      weight: selectedWeight,
      shape: selectedShape,
      design: selectedDesign,
      eggless,
      cakeText,
      cardMessage,
      occasionDate,
      estimatedUsd,
    });
    return buildWhatsAppUrl(vendor, msg);
  }, [
    vendor,
    currency,
    shareUrl,
    selectedFlavour,
    selectedWeight,
    selectedShape,
    selectedDesign,
    eggless,
    cakeText,
    cardMessage,
    occasionDate,
    estimatedUsd,
  ]);

  const canAddDirectToBasket = Boolean(
    allowDirectOrder && onAddCustomCakeToBasket && estimatedUsd !== null && estimatedUsd > 0
  );

  const fallbackReferenceProduct: VendorProduct = useMemo(() => {
    if (basePricing?.referenceProduct) return basePricing.referenceProduct;
    return (
      vendor.products[0] || {
        id: `custom-cake-${vendor.id}`,
        name: `Custom Cake · ${selectedFlavour.shortName}`,
        serves: selectedWeight.serves,
        unitQuantity: selectedWeight.label,
        priceUsd: estimatedUsd || 0,
        description: summaryNotes,
        image: vendor.image,
        foodType: eggless ? 'veg' : 'non-veg',
      }
    );
  }, [basePricing, vendor, selectedFlavour.shortName, estimatedUsd, selectedWeight.serves, selectedWeight.label, summaryNotes, eggless]);

  const handleAddToBasket = () => {
    if (!canAddDirectToBasket || !onAddCustomCakeToBasket || estimatedUsd === null) return;
    const textSnippet = cakeText.trim() ? ` · "${cakeText.trim()}"` : '';
    const displayName = `Custom ${selectedWeight.label} ${selectedFlavour.shortName} Cake (${selectedShape.label}, ${selectedDesign.label}${eggless ? ', Eggless' : ''}${textSnippet})`;
    onAddCustomCakeToBasket({
      displayName,
      flavour: selectedFlavour,
      weight: selectedWeight,
      shape: selectedShape,
      design: selectedDesign,
      eggless,
      cakeText: cakeText.trim(),
      cardMessage: cardMessage.trim(),
      occasionDate,
      estimatedUsd,
      referenceProduct: fallbackReferenceProduct,
      summaryNotes,
    });
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 2200);
  };

  return (
    <section
      aria-label="Visual Custom Cake Designer"
      className="overflow-hidden rounded-2xl border border-[#E7DCD0] bg-[#FAF6F1] shadow-[0_6px_28px_rgba(44,24,14,0.06)] dark:border-[#2F241E] dark:bg-[#16110E]"
    >
      {/* Editorial Studio Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E7DCD0] bg-[#FFFDF9] px-5 py-4 sm:px-6 dark:border-[#2F241E] dark:bg-[#1C1613]">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#8C5B42] uppercase dark:text-[#D9B49B]">
            <Cake className="size-3.5" aria-hidden="true" />
            Custom Cake Studio · {vendor.name}
          </p>
          <h3
            className="mt-1 text-xl font-semibold tracking-tight text-[#2C1A13] sm:text-2xl dark:text-[#FBF6F1]"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            Design your celebration cake live
          </h3>
        </div>
        <p className="text-xs text-[#735B4E] dark:text-[#AFA096]">
          Pick flavour, tiers, shape, cake writing &amp; gift card note — watch it update live.
        </p>
      </div>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        {/* LEFT: Live Cake Stage + Tactile Message Card + Editorial Receipt */}
        <div className="flex flex-col justify-between border-b border-[#E7DCD0] bg-[#F5EDE4]/70 p-5 sm:p-6 lg:border-b-0 lg:border-r dark:border-[#2F241E] dark:bg-[#191310]">
          <div>
            {/* Preview Angle Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[#DFD2C3] bg-[#FFFDF9] p-0.5 dark:border-[#332721] dark:bg-[#231B17]">
                <button
                  type="button"
                  onClick={() => setPreviewAngle('side')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    previewAngle === 'side'
                      ? 'bg-[#2C1A13] text-[#FAF6F1] dark:bg-[#EFE2D3] dark:text-[#231510]'
                      : 'text-[#6C5346] hover:text-[#2C1A13] dark:text-[#B5A296] dark:hover:text-[#FBF6F1]'
                  }`}
                >
                  <Layers className="size-3.5" aria-hidden="true" />
                  Side Tiers
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAngle('top')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    previewAngle === 'top'
                      ? 'bg-[#2C1A13] text-[#FAF6F1] dark:bg-[#EFE2D3] dark:text-[#231510]'
                      : 'text-[#6C5346] hover:text-[#2C1A13] dark:text-[#B5A296] dark:hover:text-[#FBF6F1]'
                  }`}
                >
                  <Eye className="size-3.5" aria-hidden="true" />
                  Top View &amp; Text
                </button>
              </div>

              <span className="font-mono text-[11px] font-semibold text-[#7A6154] tabular-nums dark:text-[#B5A296]">
                {selectedWeight.label} · {selectedShape.label} · {eggless ? 'Eggless' : 'With Egg'}
              </span>
            </div>

            {/* Live Cake Canvas */}
            <div className="relative mt-4 flex min-h-[290px] flex-col items-center justify-center rounded-2xl border border-[#E4D6C6] bg-[radial-gradient(circle_at_50%_38%,#FFFDF9_0%,#F4E9DC_100%)] p-5 dark:border-[#30251F] dark:bg-[radial-gradient(circle_at_50%_38%,#271E19_0%,#191310_100%)]">
              {previewAngle === 'side' ? (
                <SideCakeIllustration
                  flavour={selectedFlavour}
                  tiers={selectedWeight.tiers}
                  design={selectedDesign.id}
                  cakeText={cakeText}
                />
              ) : (
                <TopDownCakeIllustration
                  flavour={selectedFlavour}
                  shape={selectedShape.id}
                  design={selectedDesign.id}
                  cakeText={cakeText}
                />
              )}

              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-[#6B5144] dark:text-[#BFAEA3]">
                <span className="font-semibold text-[#2C1A13] dark:text-[#FBF6F1]">
                  {selectedFlavour.name}
                </span>
                <span aria-hidden="true">·</span>
                <span>{selectedFlavour.description}</span>
              </div>
            </div>

            {/* Live Personal Message Card (Bakery Enclosure Note) */}
            <div className="mt-4 rounded-xl border border-[#E5D3A8] bg-[#FFF9E6] p-4 text-[#43301A] shadow-[0_3px_12px_rgba(92,62,24,0.08)] dark:border-[#493D23] dark:bg-[#272115] dark:text-[#F3E6C8]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide text-[#8A6732] uppercase dark:text-[#D9BD82]">
                <span className="inline-flex items-center gap-1.5">
                  <Heart className="size-3.5 fill-current" aria-hidden="true" />
                  Complimentary Message Card
                </span>
                <span>{occasionDate}</span>
              </div>
              <p
                className="mt-2 min-h-[2.25rem] text-base italic leading-snug text-[#3B2814] dark:text-[#F8ECCE]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {cardMessage.trim()
                  ? `“${cardMessage.trim()}”`
                  : '“Type a personal note on the right — we hand-write it on a keepsake bakery card.”'}
              </p>
            </div>
          </div>

          {/* Editorial Paper Order Slip */}
          <EditorialBoxReceipt
            vendorName={vendor.name}
            boxTitle={`Custom ${selectedWeight.label} ${selectedFlavour.shortName} Cake`}
            lines={[
              { id: 'flavour', label: `Flavour: ${selectedFlavour.name}`, qty: 1 },
              {
                id: 'size',
                label: `${selectedWeight.label} (${selectedWeight.serves}) · ${selectedShape.label}`,
                qty: 1,
              },
              {
                id: 'design',
                label: `${selectedDesign.label} · ${eggless ? '100% Eggless' : 'Regular'}`,
                qty: 1,
              },
              ...(cakeText.trim()
                ? [{ id: 'writing', label: `On cake: “${cakeText.trim()}”`, qty: 1 }]
                : []),
            ]}
            giftWrapped={Boolean(cardMessage.trim())}
            giftNote={cardMessage.trim() || undefined}
            totalLabel={estimatedUsd !== null ? 'Estimated Total' : 'Baker Quote'}
            totalValue={
              estimatedUsd !== null
                ? formatMoney(estimatedUsd, currency)
                : 'Custom quote'
            }
            subNote={
              estimatedUsd !== null
                ? `Based on ${vendor.name}'s confirmed cake pricing`
                : `Final price confirmed directly by ${vendor.name}`
            }
          />
        </div>

        {/* RIGHT: Interactive Controls */}
        <div className="space-y-5 bg-[#FFFDF9] p-5 sm:p-6 dark:bg-[#1C1613]">
          {/* 1. Flavour Swatches */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-bold tracking-wide text-[#4E3529] uppercase dark:text-[#DFCEC1]">
                1. Flavour &amp; Frosting
              </label>
              <span className="text-xs font-semibold text-[#7A5949] dark:text-[#C9B3A5]">
                {selectedFlavour.name}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CAKE_FLAVOURS.map((flavour) => {
                const active = flavour.id === selectedFlavour.id;
                return (
                  <button
                    key={flavour.id}
                    type="button"
                    onClick={() => setFlavourId(flavour.id)}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#2C1A13] bg-[#F5ECE2] text-[#2C1A13] dark:border-[#EFE0D2] dark:bg-[#2C211C] dark:text-[#FBF6F1]'
                        : 'border-[#E7DCD0] bg-transparent text-[#5D463A] hover:border-[#CBB7A4] dark:border-[#312620] dark:text-[#BCA99D] dark:hover:border-[#4D3B32]'
                    }`}
                  >
                    <span
                      className="size-5 shrink-0 rounded-full border shadow-inner"
                      style={{
                        background: `linear-gradient(135deg, ${flavour.frosting} 0%, ${flavour.drip} 100%)`,
                        borderColor: flavour.swatchRing,
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold">{flavour.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Size & Tiers */}
          <div>
            <label className="text-xs font-bold tracking-wide text-[#4E3529] uppercase dark:text-[#DFCEC1]">
              2. Weight &amp; Tiers
            </label>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CAKE_WEIGHTS.map((w) => {
                const active = w.id === selectedWeight.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setWeightId(w.id);
                      if (w.tiers === 2) setPreviewAngle('side');
                    }}
                    className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#2C1A13] bg-[#2C1A13] text-[#FAF6F1] dark:border-[#EFE0D2] dark:bg-[#EFE0D2] dark:text-[#231510]'
                        : 'border-[#E7DCD0] bg-[#FAF6F1]/60 text-[#3F2C23] hover:border-[#CBB7A4] dark:border-[#312620] dark:bg-[#231B17] dark:text-[#D9C9BE]'
                    }`}
                  >
                    <p className="text-xs font-bold tabular-nums">{w.label}</p>
                    <p
                      className={`mt-0.5 text-[10px] ${
                        active
                          ? 'text-[#E3D3C3] dark:text-[#5B4235]'
                          : 'text-[#82685A] dark:text-[#9F8D82]'
                      }`}
                    >
                      {w.serves}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Shape + Eggless Preference */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold tracking-wide text-[#4E3529] uppercase dark:text-[#DFCEC1]">
                3. Shape
              </label>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CAKE_SHAPES.map((s) => {
                  const active = s.id === selectedShape.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setShapeId(s.id);
                        setPreviewAngle('top');
                      }}
                      className={`cursor-pointer rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#2C1A13] bg-[#2C1A13] text-[#FAF6F1] dark:border-[#EFE0D2] dark:bg-[#EFE0D2] dark:text-[#231510]'
                          : 'border-[#E7DCD0] text-[#5B4337] hover:border-[#CBB7A4] dark:border-[#312620] dark:text-[#C3B1A6]'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold tracking-wide text-[#4E3529] uppercase dark:text-[#DFCEC1]">
                Dietary Preference
              </label>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEggless(true)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition-colors ${
                    eggless
                      ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-[#E7DCD0] text-[#5B4337] hover:border-[#CBB7A4] dark:border-[#312620] dark:text-[#C3B1A6]'
                  }`}
                >
                  100% Eggless
                </button>
                <button
                  type="button"
                  onClick={() => setEggless(false)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition-colors ${
                    !eggless
                      ? 'border-[#2C1A13] bg-[#2C1A13] text-[#FAF6F1] dark:border-[#EFE0D2] dark:bg-[#EFE0D2] dark:text-[#231510]'
                      : 'border-[#E7DCD0] text-[#5B4337] hover:border-[#CBB7A4] dark:border-[#312620] dark:text-[#C3B1A6]'
                  }`}
                >
                  Contains Egg
                </button>
              </div>
            </div>
          </div>

          {/* 4. Decoration Style */}
          <div>
            <label className="text-xs font-bold tracking-wide text-[#4E3529] uppercase dark:text-[#DFCEC1]">
              4. Frosting Finish &amp; Decor
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {CAKE_DESIGNS.map((d) => {
                const active = d.id === selectedDesign.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDesignId(d.id)}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#2C1A13] bg-[#F5ECE2] text-[#2C1A13] dark:border-[#EFE0D2] dark:bg-[#2C211C] dark:text-[#FBF6F1]'
                        : 'border-[#E7DCD0] text-[#5B4337] hover:border-[#CBB7A4] dark:border-[#312620] dark:text-[#C3B1A6]'
                    }`}
                  >
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Sparkles className="size-3 shrink-0 opacity-75" aria-hidden="true" />
                      {d.label}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-75">{d.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Live Name on Cake + Personal Message Card + Date */}
          <div className="space-y-3 border-t border-[#ECE1D5] pt-4 dark:border-[#2E231D]">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
              <div>
                <label
                  htmlFor="custom-cake-text"
                  className="flex items-center justify-between text-xs font-bold text-[#4E3529] dark:text-[#DFCEC1]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Type className="size-3.5" aria-hidden="true" />
                    Name / Text on Cake
                  </span>
                  <span className="font-mono text-[10px] font-normal text-[#8A7164] tabular-nums">
                    {cakeText.length}/36
                  </span>
                </label>
                <input
                  id="custom-cake-text"
                  type="text"
                  maxLength={36}
                  value={cakeText}
                  onFocus={() => setPreviewAngle('top')}
                  onChange={(e) => setCakeText(e.target.value)}
                  placeholder="e.g., Happy Birthday Ananya"
                  className="mt-1.5 w-full rounded-xl border border-[#DFD1C1] bg-[#FAF6F1]/70 px-3.5 py-2.5 text-sm text-[#2C1A13] placeholder:text-[#9E887B] focus:border-[#2C1A13] focus:outline-none dark:border-[#362922] dark:bg-[#241C18] dark:text-[#FBF6F1] dark:focus:border-[#EFE0D2]"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-cake-date"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4E3529] dark:text-[#DFCEC1]"
                >
                  <Calendar className="size-3.5" aria-hidden="true" />
                  Occasion Date
                </label>
                <input
                  id="custom-cake-date"
                  type="date"
                  value={occasionDate}
                  onChange={(e) => setOccasionDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DFD1C1] bg-[#FAF6F1]/70 px-3 py-2.5 text-xs font-semibold text-[#2C1A13] focus:border-[#2C1A13] focus:outline-none dark:border-[#362922] dark:bg-[#241C18] dark:text-[#FBF6F1]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="custom-cake-card"
                className="flex items-center justify-between text-xs font-bold text-[#4E3529] dark:text-[#DFCEC1]"
              >
                <span>Personal Message Card (Optional)</span>
                <span className="font-mono text-[10px] font-normal text-[#8A7164] tabular-nums">
                  {cardMessage.length}/120
                </span>
              </label>
              <textarea
                id="custom-cake-card"
                rows={2}
                maxLength={120}
                value={cardMessage}
                onChange={(e) => setCardMessage(e.target.value)}
                placeholder="e.g., Wishing you the sweetest year ahead — Love, Mom & Dad"
                className="mt-1.5 w-full resize-none rounded-xl border border-[#DFD1C1] bg-[#FAF6F1]/70 px-3.5 py-2 text-sm text-[#2C1A13] placeholder:text-[#9E887B] focus:border-[#2C1A13] focus:outline-none dark:border-[#362922] dark:bg-[#241C18] dark:text-[#FBF6F1] dark:focus:border-[#EFE0D2]"
              />
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#ECE1D5] pt-4 dark:border-[#2E231D]">
            {canAddDirectToBasket && (
              <button
                type="button"
                onClick={handleAddToBasket}
                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2C1A13] px-4 py-2.5 text-sm font-bold text-[#FAF6F1] transition-colors hover:bg-[#3F261C] dark:bg-[#EFE0D2] dark:text-[#231510] dark:hover:bg-[#E3CEBA]"
              >
                {addedFeedback ? (
                  <>
                    <Check className="size-4" aria-hidden="true" />
                    Added to Order Basket
                  </>
                ) : (
                  <>
                    <ShoppingBag className="size-4" aria-hidden="true" />
                    Add Custom Cake · {formatMoney(estimatedUsd!, currency)}
                  </>
                )}
              </button>
            )}

            {leadModeActive && onGetQuote ? (
              <button
                type="button"
                onClick={() => onGetQuote(vendor, `Custom Cake Design — ${summaryNotes}`)}
                className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  canAddDirectToBasket
                    ? 'border border-[#D8C7B6] bg-transparent text-[#2C1A13] hover:bg-[#F3EAE0] dark:border-[#3D3028] dark:text-[#EFE0D2] dark:hover:bg-[#2A201B]'
                    : 'flex-1 bg-brand text-brand-foreground hover:bg-brand-hover'
                }`}
              >
                <Send className="size-4" aria-hidden="true" />
                Request Custom Cake Quote
              </button>
            ) : (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackWhatsAppClick?.(vendor.id)}
                className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  canAddDirectToBasket
                    ? 'border border-[#D8C7B6] bg-transparent text-[#2C1A13] hover:bg-[#F3EAE0] dark:border-[#3D3028] dark:text-[#EFE0D2] dark:hover:bg-[#2A201B]'
                    : 'flex-1 bg-[#25D366] text-white hover:bg-[#1EB958]'
                }`}
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {canAddDirectToBasket ? 'WhatsApp Baker' : 'Send Cake Design on WhatsApp'}
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
