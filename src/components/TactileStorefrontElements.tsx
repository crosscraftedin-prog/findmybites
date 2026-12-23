import { Gift, MessageCircle, Minus, Plus, ShoppingBag } from 'lucide-react';
import { CurrencyCode, VendorProduct, formatMoney } from '../data/vendors';
import { isProductPriceUnconfirmed } from '../utils/vendorCatalogRules';
import { FoodTypeIcon } from './FoodTypeBadge';

/* -------------------------------------------------------------------------- */
/* 1. Wooden Rail Letter Tiles (Menu Board & Order Confirmation Ticket)       */
/* -------------------------------------------------------------------------- */

interface LetterTileStripProps {
  text: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'cream' | 'matcha';
  animate?: boolean;
  className?: string;
}

export function LetterTileStrip({
  text,
  size = 'md',
  tone = 'cream',
  animate = false,
  className = '',
}: LetterTileStripProps) {
  const chars = text.toUpperCase().split('');
  const sizeClass =
    size === 'lg'
      ? 'h-11 min-w-[2.25rem] px-2 text-xl sm:h-13 sm:min-w-[2.6rem] sm:text-2xl'
      : size === 'sm'
        ? 'h-7 min-w-[1.35rem] px-1 text-xs'
        : 'h-8 min-w-[1.6rem] px-1.5 text-sm';

  const tileStyle =
    tone === 'matcha'
      ? 'bg-[#C8DB82] text-[#231510] border-[#B1C864] shadow-[0_2px_0_#1D110C]'
      : 'bg-[#FAF4EA] text-[#2C1B14] border-[#E4D5C1] shadow-[0_2px_0_#1D110C]';

  return (
    <div
      className={`relative inline-flex max-w-full flex-wrap items-center gap-[3px] pb-1.5 ${className}`}
      aria-label={text}
    >
      {/* Subtle walnut rail groove under tiles */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#684534]/80"
      />
      {chars.map((ch, idx) =>
        ch === ' ' ? (
          <span key={idx} className="inline-block w-2.5 shrink-0" aria-hidden="true" />
        ) : (
          <span
            key={idx}
            aria-hidden="true"
            style={animate ? { animationDelay: `${Math.min(idx, 10) * 35}ms` } : undefined}
            className={`inline-grid place-items-center rounded-[4px] border font-bold tracking-tight select-none tabular-nums ${sizeClass} ${tileStyle} ${
              animate ? 'animate-tile-settle' : ''
            }`}
          >
            {ch}
          </span>
        )
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Animated Satin Gift Ribbon Overlay (for 3D Cookie & Snack Boxes)        */
/* -------------------------------------------------------------------------- */

interface GiftRibbonOverlayProps {
  visible: boolean;
  tone?: 'matcha' | 'berry';
  giftNote?: string;
}

export function GiftRibbonOverlay({
  visible,
  tone = 'matcha',
  giftNote,
}: GiftRibbonOverlayProps) {
  if (!visible) return null;

  const ribbonGradient =
    tone === 'berry'
      ? 'linear-gradient(90deg, #7A233A 0%, #B13B57 42%, #C9526D 55%, #7A233A 100%)'
      : 'linear-gradient(90deg, #6E8A38 0%, #A9C463 45%, #BED67B 55%, #6E8A38 100%)';

  const ribbonHorizontalGradient =
    tone === 'berry'
      ? 'linear-gradient(180deg, #7A233A 0%, #B13B57 42%, #C9526D 55%, #7A233A 100%)'
      : 'linear-gradient(180deg, #6E8A38 0%, #A9C463 45%, #BED67B 55%, #6E8A38 100%)';

  const bowAccent = tone === 'berry' ? '#9C2D49' : '#8FAE48';
  const bowHighlight = tone === 'berry' ? '#D96B84' : '#CBE28C';

  return (
    <div
      className="animate-ribbon-wrap pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-2xl"
      aria-hidden="true"
    >
      {/* Vertical satin ribbon band */}
      <div
        className="absolute inset-y-0 left-1/2 w-5 -translate-x-1/2 shadow-[0_0_12px_rgba(20,10,5,0.42)] sm:w-6"
        style={{ background: ribbonGradient }}
      />
      {/* Horizontal satin ribbon band */}
      <div
        className="absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 shadow-[0_4px_12px_rgba(20,10,5,0.38)] sm:h-6"
        style={{ background: ribbonHorizontalGradient }}
      />

      {/* Sculpted Satin Bow at Center Knot */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="relative flex items-center justify-center">
          {/* Left bow loop */}
          <span
            className="h-7 w-10 -rotate-14 rounded-full border border-white/25 shadow-[0_6px_14px_rgba(20,10,5,0.45)] sm:h-8 sm:w-12"
            style={{
              background: `radial-gradient(circle at 35% 35%, ${bowHighlight} 0%, ${bowAccent} 78%)`,
            }}
          />
          {/* Right bow loop */}
          <span
            className="-ml-2 h-7 w-10 rotate-14 rounded-full border border-white/25 shadow-[0_6px_14px_rgba(20,10,5,0.45)] sm:h-8 sm:w-12"
            style={{
              background: `radial-gradient(circle at 65% 35%, ${bowHighlight} 0%, ${bowAccent} 78%)`,
            }}
          />
          {/* Center knot */}
          <span
            className="absolute size-6 rounded-md border border-white/30 shadow-md sm:size-7"
            style={{
              background: `linear-gradient(135deg, ${bowHighlight}, ${bowAccent})`,
            }}
          />
        </div>
      </div>

      {/* Tucked Cream Gift Tag in Top-Right Corner */}
      <div className="absolute right-3 top-3 max-w-[165px] rotate-2 rounded-md border border-[#DECBB5] bg-[#FFFBF4] px-2.5 py-1.5 text-left shadow-[0_8px_16px_rgba(24,12,6,0.35)]">
        <p className="flex items-center gap-1 text-[10px] font-bold text-[#5E3A2A]">
          <Gift className="size-3 shrink-0 text-[#6F8B36]" />
          Gift Wrapped
        </p>
        {giftNote?.trim() ? (
          <p
            className="mt-0.5 line-clamp-2 text-[10px] italic leading-tight text-[#4A3125]"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            &ldquo;{giftNote.trim()}&rdquo;
          </p>
        ) : (
          <p className="mt-0.5 text-[10px] text-[#7D6354]">Includes satin ribbon &amp; card</p>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Clean Editorial Paper Receipt Summary (Cookie & Snack Box Builders)     */
/* -------------------------------------------------------------------------- */

interface BoxReceiptLine {
  id: string;
  label: string;
  qty: number;
  priceText?: string;
}

interface EditorialBoxReceiptProps {
  vendorName: string;
  boxTitle: string;
  lines: BoxReceiptLine[];
  giftWrapped: boolean;
  giftNote?: string;
  totalLabel: string;
  totalValue: string;
  subNote?: string;
}

export function EditorialBoxReceipt({
  vendorName,
  boxTitle,
  lines,
  giftWrapped,
  giftNote,
  totalLabel,
  totalValue,
  subNote,
}: EditorialBoxReceiptProps) {
  return (
    <div className="mt-4 rounded-xl border border-[#E4D7C8] bg-[#FFFDF9] p-4 text-left text-[#2C1D16] shadow-[0_2px_10px_rgba(44,24,16,0.05)] dark:border-[#302620] dark:bg-[#1E1916] dark:text-[#F4ECE4]">
      <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-[#DFCFBE] pb-2.5 dark:border-[#382D26]">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#8A6D5E] dark:text-[#A99589]">
            Order slip · {vendorName}
          </p>
          <p
            className="truncate text-sm font-semibold text-[#2C1D16] dark:text-[#FBF7F4]"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            {boxTitle}
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] font-semibold text-[#6F584B] tabular-nums dark:text-[#B39F93]">
          {lines.reduce((s, l) => s + l.qty, 0)} pcs
        </span>
      </div>

      {lines.length === 0 ? (
        <p className="py-3 text-xs text-[#8A7164] dark:text-[#9E8B80]">
          Select items on the left to build your box receipt live.
        </p>
      ) : (
        <ul className="divide-y divide-[#F0E6DA] py-1.5 dark:divide-[#2C231E]">
          {lines.map((line) => (
            <li
              key={line.id}
              className="flex items-center justify-between gap-2 py-1.5 text-xs"
            >
              <span className="min-w-0 truncate text-[#3E2B22] dark:text-[#E7DDD5]">
                <strong className="mr-1.5 font-mono font-bold tabular-nums text-[#5A372A] dark:text-[#E5C2A9]">
                  {line.qty}×
                </strong>
                {line.label}
              </span>
              {line.priceText && (
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[#5A3E31] tabular-nums dark:text-[#D9C2B3]">
                  {line.priceText}
                </span>
              )}
            </li>
          ))}
          {giftWrapped && (
            <li className="flex items-center justify-between gap-2 py-1.5 text-xs text-[#516A24] dark:text-[#C5DF82]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Gift className="size-3.5 shrink-0" aria-hidden="true" />
                Ribbon gift wrap
                {giftNote?.trim() ? ` · “${giftNote.trim().slice(0, 26)}”` : ''}
              </span>
              <span className="font-mono text-[11px] font-semibold">Included</span>
            </li>
          )}
        </ul>
      )}

      <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-dashed border-[#DFCFBE] pt-2.5 dark:border-[#382D26]">
        <div>
          <span className="text-xs font-semibold text-[#5D463A] dark:text-[#C8B8AD]">
            {totalLabel}
          </span>
          {subNote && (
            <p className="text-[11px] text-[#8B7163] dark:text-[#9D8A7F]">{subNote}</p>
          )}
        </div>
        <span className="font-mono text-base font-bold text-[#2C1D16] tabular-nums dark:text-[#FFF8F2]">
          {totalValue}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Signature Café Letter-Tile Menu Board (Storefront Alternative View)     */
/* -------------------------------------------------------------------------- */

interface LetterTileMenuBoardProps {
  vendorName: string;
  products: VendorProduct[];
  currency: CurrencyCode;
  basket: Record<string, number>;
  allowDirectOrder: boolean;
  hideDirectWhatsApp: boolean;
  onAddProduct: (product: VendorProduct) => void;
  onDecrementProduct: (product: VendorProduct) => void;
  onAskPrice: (product: VendorProduct) => void;
}

export function LetterTileMenuBoard({
  vendorName,
  products,
  currency,
  basket,
  allowDirectOrder,
  hideDirectWhatsApp,
  onAddProduct,
  onDecrementProduct,
  onAskPrice,
}: LetterTileMenuBoardProps) {
  // Group products cleanly by menuSection / builderSection
  const grouped = new Map<string, VendorProduct[]>();
  for (const p of products) {
    const sec = (p.menuSection || p.builderSection || 'Signature Menu').trim();
    const list = grouped.get(sec) || [];
    list.push(p);
    grouped.set(sec, list);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#4B3126] bg-[#2D1B14] p-5 text-[#FAF4EA] shadow-[0_18px_40px_-16px_rgba(24,12,6,0.55)] sm:p-8">
      {/* Walnut Board Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#4D3328] pb-5">
        <div>
          <p className="text-xs font-medium text-[#C8B2A3]">
            Tactile Café Menu Board
          </p>
          <div className="mt-2">
            <LetterTileStrip
              text={vendorName.slice(0, 26)}
              size="md"
              tone="cream"
            />
          </div>
        </div>
        <p className="text-xs text-[#C8B2A3] tabular-nums">
          {products.length} {products.length === 1 ? 'item' : 'items'} listed · Tap any row to add
        </p>
      </div>

      {/* Menu Sections on Wooden Slats */}
      <div className="mt-6 space-y-7">
        {Array.from(grouped.entries()).map(([sectionName, sectionItems]) => (
          <div key={sectionName}>
            <div className="mb-3 flex items-center gap-3">
              <h3
                className="text-base font-semibold text-[#D6E69A]"
                style={{ fontFamily: 'var(--font-editorial)' }}
              >
                {sectionName}
              </h3>
              <span className="h-px flex-1 bg-[#4A3227]" aria-hidden="true" />
              <span className="font-mono text-[11px] text-[#B79D8E] tabular-nums">
                {sectionItems.length}
              </span>
            </div>

            <div className="divide-y divide-[#432B21]">
              {sectionItems.map((product) => {
                const defaultVariant =
                  product.variants && product.variants.length > 0
                    ? product.variants[0]
                    : undefined;
                const basketKey = defaultVariant
                  ? `${product.id}::${defaultVariant.id}`
                  : product.id;
                const activePriceUsd = defaultVariant
                  ? defaultVariant.priceUsd
                  : product.priceUsd;
                const isUnconfirmed =
                  isProductPriceUnconfirmed(product) || !(Number(activePriceUsd) > 0);
                const qty = basket[basketKey] ?? 0;
                const soldOut = product.inStock === false;
                const priceTileText = isUnconfirmed
                  ? 'ASK'
                  : formatMoney(activePriceUsd, currency);

                return (
                  <div
                    key={product.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3.5 transition-colors hover:bg-white/[0.03] sm:flex-nowrap sm:px-2 ${
                      soldOut ? 'opacity-50' : ''
                    }`}
                  >
                    {/* Left: Thumbnail + Tile-Style Name + Clean Unboxed Metadata */}
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="size-12 shrink-0 rounded-full border border-[#5A3D30] object-cover shadow-xs"
                        />
                      ) : (
                        <div className="grid size-12 shrink-0 place-items-center rounded-full border border-[#5A3D30] bg-[#3E271E] text-xs font-bold text-[#EBD9C8]">
                          {product.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {product.foodType && (
                            <FoodTypeIcon foodType={product.foodType} size="xs" />
                          )}
                          <p className="truncate text-sm font-bold tracking-tight text-[#FFF8F0] sm:text-[15px]">
                            {product.name}
                          </p>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-xs text-[#C7B0A1]">
                          {[
                            defaultVariant?.label || product.serves,
                            product.description &&
                            product.description.trim().toLowerCase() !==
                              product.name.trim().toLowerCase()
                              ? product.description.trim()
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>

                    {/* Right: Price Tiles + Single Tactile Control */}
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`inline-flex min-h-[30px] min-w-[64px] items-center justify-center rounded-[5px] border px-2.5 font-mono text-xs font-extrabold tracking-tight tabular-nums shadow-[0_2px_0_#190E0A] ${
                          isUnconfirmed
                            ? 'border-[#B2C964] bg-[#C8DB82] text-[#231510]'
                            : 'border-[#E6D7C3] bg-[#FAF4EA] text-[#2C1B14]'
                        }`}
                      >
                        {priceTileText}
                      </span>

                      {soldOut ? (
                        <span className="min-w-[84px] text-center text-xs font-semibold text-[#B99E8E]">
                          Sold out
                        </span>
                      ) : isUnconfirmed || !allowDirectOrder ? (
                        <button
                          type="button"
                          onClick={() => onAskPrice(product)}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#6E4D3E] bg-[#3D261D] px-3 py-1.5 text-xs font-semibold text-[#FFF8F0] whitespace-nowrap transition-colors hover:border-[#C8DB82] hover:text-[#D8EA98]"
                        >
                          <MessageCircle className="size-3.5" aria-hidden="true" />
                          {isUnconfirmed
                            ? 'Ask price'
                            : hideDirectWhatsApp
                              ? 'Request'
                              : 'Order'}
                        </button>
                      ) : qty > 0 ? (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#6E4D3E] bg-[#3D261D] p-1">
                          <button
                            type="button"
                            onClick={() => onDecrementProduct(product)}
                            aria-label={`Remove one ${product.name}`}
                            className="grid size-7 cursor-pointer place-items-center rounded-md text-[#FAF4EA] hover:bg-[#523428]"
                          >
                            <Minus className="size-3.5" aria-hidden="true" />
                          </button>
                          <span className="min-w-[1.5rem] text-center font-mono text-xs font-bold text-[#D8EA98] tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAddProduct(product)}
                            aria-label={`Add one more ${product.name}`}
                            className="grid size-7 cursor-pointer place-items-center rounded-md text-[#FAF4EA] hover:bg-[#523428]"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddProduct(product)}
                          className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#C8DB82] px-3.5 py-1.5 text-xs font-bold text-[#231510] whitespace-nowrap transition-colors hover:bg-[#D6E797]"
                        >
                          <ShoppingBag className="size-3.5" aria-hidden="true" />
                          Add
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Branded Espresso & Letter-Tile Order Confirmation Ticket                */
/* -------------------------------------------------------------------------- */

interface OrderConfirmationTicketProps {
  customerName: string;
  vendorName: string;
  reference: string;
  orderDateLabel: string;
  timeSlot: string;
  fulfillmentLabel: string;
  totalFormatted: string;
}

export function OrderConfirmationTicket({
  customerName,
  vendorName,
  reference,
  orderDateLabel,
  timeSlot,
  fulfillmentLabel,
  totalFormatted,
}: OrderConfirmationTicketProps) {
  const firstName = customerName.trim().split(/\s+/)[0] || 'Friend';
  // Extract crisp short ticket code (e.g. last 4–6 chars or full compact ref)
  const tileRef = reference.replace(/^#/, '').slice(-7);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#4E3226] bg-[#2C1A13] p-5 text-[#FAF4EA] shadow-[0_18px_36px_-14px_rgba(24,12,6,0.65)] sm:p-6">
      {/* Subtle ticket side notches */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-background"
      />

      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-[#C9B3A4]">
            Confirmed with {vendorName}
          </p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-[#FFF8F0] sm:text-3xl">
            YOU&apos;RE IN, {firstName.toUpperCase()}.
          </h3>
          <p
            className="mt-1 text-base italic text-[#CBE086] sm:text-lg"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            {fulfillmentLabel} · {orderDateLabel} ({timeSlot})
          </p>
        </div>

        <div className="shrink-0 sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[#BFA696]">
            Total
          </p>
          <p className="font-mono text-xl font-bold text-[#FFF8F0] tabular-nums">
            {totalFormatted}
          </p>
        </div>
      </div>

      {/* Perforated divider + Wooden Letter-Tile Order Number */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-dashed border-[#573A2D] pt-4">
        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-[#BFA696]">
            Your Order Ticket
          </p>
          <LetterTileStrip text={tileRef} size="lg" tone="cream" animate />
        </div>
        <p className="max-w-[26ch] text-xs leading-relaxed text-[#C9B3A4]">
          Live on {vendorName}&apos;s Kitchen Board. Send on WhatsApp below for instant
          handover updates.
        </p>
      </div>
    </div>
  );
}
