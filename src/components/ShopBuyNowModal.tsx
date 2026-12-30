import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  DEFAULT_SITE_SETTINGS,
  SiteSettings,
  Vendor,
  VendorProduct,
  buildWhatsAppUrl,
  formatMoney,
  isVendorLeadModeActive,
} from '../data/vendors';
import { normalizeSupportPhoneDigits } from '../utils/discoverySettings';
import { normalizeLocationDisplay } from '../utils/locationNormalization';
import {
  buildShopProductSlug,
  formatPerGuestPriceLabel,
  getEffectiveProductPriceUsd,
  getProductShopEligibility,
} from '../utils/shopVisibility';

interface ShopBuyNowModalProps {
  isOpen: boolean;
  vendor: Vendor | null;
  product: VendorProduct | null;
  initialVariantIndex?: number;
  currency: CurrencyCode;
  siteSettings?: SiteSettings;
  onClose: () => void;
}

const TIME_SLOTS = [
  'Morning (10am – 1pm)',
  'Afternoon (1pm – 5pm)',
  'Evening (5pm – 9pm)',
  'Late Evening / Midnight',
] as const;

function getLocalDateIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function ShopBuyNowModal({
  isOpen,
  vendor,
  product,
  initialVariantIndex = 0,
  currency,
  siteSettings = DEFAULT_SITE_SETTINGS,
  onClose,
}: ShopBuyNowModalProps) {
  const variants = useMemo(
    () => (product?.variants && product.variants.length > 0 ? product.variants : []),
    [product]
  );

  const minQty = useMemo(() => {
    const raw = product?.minOrderQty;
    return typeof raw === 'number' && raw > 1 ? Math.floor(raw) : 1;
  }, [product]);

  const [variantIdx, setVariantIdx] = useState(initialVariantIndex);
  const [qty, setQty] = useState(minQty);
  const [fulfillment, setFulfillment] = useState<'Delivery' | 'Self Pickup'>('Delivery');
  const [neededDate, setNeededDate] = useState(() => getLocalDateIso(0));
  const [timeSlot, setTimeSlot] = useState<string>(TIME_SLOTS[2]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [areaAddress, setAreaAddress] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen || !product) return;
    setVariantIdx(
      initialVariantIndex >= 0 && initialVariantIndex < variants.length ? initialVariantIndex : 0
    );
    setQty(minQty);
    setNeededDate(getLocalDateIso(0));
  }, [isOpen, product, initialVariantIndex, variants.length, minQty]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const activeVariant = variants[variantIdx] ?? variants[0] ?? null;
  const activeVariantLabel = activeVariant?.label || activeVariant?.serves || '';
  const unitPriceUsd = useMemo(() => {
    if (!product) return 0;
    if (activeVariant && typeof activeVariant.priceUsd === 'number' && activeVariant.priceUsd > 0) {
      return activeVariant.priceUsd;
    }
    return getEffectiveProductPriceUsd(product);
  }, [product, activeVariant]);

  const isPerGuest = Boolean(
    vendor && product && getProductShopEligibility(vendor, product).isPerGuest
  );

  const totalPriceUsd = unitPriceUsd * qty;

  const quickDates = useMemo(
    () => [
      { value: getLocalDateIso(0), label: 'Today' },
      { value: getLocalDateIso(1), label: 'Tomorrow' },
      { value: '2026-12-31', label: 'Dec 31 (NYE)' },
      { value: '2027-01-01', label: 'Jan 1' },
    ],
    []
  );

  const adminWhatsappDigits = normalizeSupportPhoneDigits(siteSettings.contactPhone);
  const routeDirectToVendor = Boolean(
    vendor && !isVendorLeadModeActive(vendor, siteSettings) && vendor.whatsappNumber?.trim()
  );

  const productUrl = useMemo(() => {
    if (!vendor || !product) return 'https://www.findmybites.com/shop';
    return `https://www.findmybites.com/shop/p/${encodeURIComponent(
      vendor.slug
    )}/${encodeURIComponent(buildShopProductSlug(product, vendor.products))}`;
  }, [vendor, product]);

  const whatsappUrl = useMemo(() => {
    if (!vendor || !product) return '#';
    const areaDisplay = normalizeLocationDisplay(vendor.area || '');
    const cityDisplay = normalizeLocationDisplay(vendor.city || '') || vendor.city;
    const vendorLocation =
      areaDisplay && cityDisplay && areaDisplay.toLowerCase() !== cityDisplay.toLowerCase()
        ? `${areaDisplay}, ${cityDisplay}`
        : areaDisplay || cityDisplay || 'Hyderabad';

    const unitFormatted = isPerGuest
      ? formatPerGuestPriceLabel(formatMoney(unitPriceUsd, currency), product)
      : formatMoney(unitPriceUsd, currency);
    const totalFormatted = formatMoney(totalPriceUsd, currency);

    const isGiftingVendor = /(corporate\s*gifting|gifting|hamper)/i.test(vendor.category || '');
    const lines = [
      routeDirectToVendor
        ? `Hi ${vendor.name}! I want to order this item from your FindMyBites Shop:`
        : 'Hi FindMyBites! I want to buy this item from the Shop:',
      '',
      '*Product:* ' + product.name,
      activeVariantLabel ? `*Option / Size:* ${activeVariantLabel}` : '',
      `*Quantity:* ${qty}${isPerGuest ? ' guests' : ''}`,
      unitPriceUsd > 0 ? `*Price:* ${unitFormatted}${qty > 1 ? ` (Est. Total: ${totalFormatted})` : ''}` : '',
      `*${isGiftingVendor ? 'Gifting Store' : 'Baker / Store'}:* ${vendor.name} (${vendorLocation})`,
      `*Link:* ${productUrl}`,
      '',
      '*Order Details:*',
      `• Fulfillment: ${fulfillment}`,
      neededDate ? `• Needed Date: ${neededDate} (${timeSlot})` : '',
      fulfillment === 'Delivery' && areaAddress.trim()
        ? `• Delivery Area / Address: ${areaAddress.trim()}`
        : '',
      customerName.trim() ? `• Name: ${customerName.trim()}` : '',
      customerPhone.trim() ? `• Phone: ${customerPhone.trim()}` : '',
      notes.trim()
        ? `• ${isGiftingVendor ? 'Logo / Engraving / Customization Notes' : 'Message on Cake / Notes'}: ${notes.trim()}`
        : '',
      '',
      'Please confirm availability & share payment details!',
    ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));

    const message = lines.join('\n');
    if (routeDirectToVendor) {
      return buildWhatsAppUrl(vendor, message);
    }
    return `https://wa.me/${adminWhatsappDigits}?text=${encodeURIComponent(message)}`;
  }, [
    vendor,
    product,
    productUrl,
    routeDirectToVendor,
    activeVariantLabel,
    qty,
    isPerGuest,
    unitPriceUsd,
    totalPriceUsd,
    currency,
    fulfillment,
    neededDate,
    timeSlot,
    areaAddress,
    customerName,
    customerPhone,
    notes,
    adminWhatsappDigits,
  ]);

  const handleSendOrderClick = () => {
    if (vendor && product) {
      try {
        void fetch('/api/db/orders/shop-notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            vendorId: vendor.id,
            productId: product.id,
            productName: product.name,
            variantLabel: activeVariantLabel,
            qty,
            fulfillment,
            neededDate,
            timeSlot,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            areaAddress: areaAddress.trim(),
            notes: notes.trim(),
            directToVendorWhatsApp: routeDirectToVendor,
          }),
        }).catch(() => {
          // Never block customer WhatsApp flow on background notification errors
        });
      } catch {
        // ignore
      }
    }
    onClose();
  };

  if (!isOpen || !vendor || !product) return null;

  const formattedUnitPrice = isPerGuest
    ? formatPerGuestPriceLabel(formatMoney(unitPriceUsd, currency), product)
    : formatMoney(unitPriceUsd, currency);
  const formattedTotalPrice = formatMoney(totalPriceUsd, currency);
  const vendorArea = normalizeLocationDisplay(vendor.area || '');
  const vendorCity = normalizeLocationDisplay(vendor.city || '') || vendor.city;
  const vendorPlace =
    vendorArea && vendorCity && vendorArea.toLowerCase() !== vendorCity.toLowerCase()
      ? `${vendorArea}, ${vendorCity}`
      : vendorArea || vendorCity;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Buy ${product.name}`}
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <ShoppingBag className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <h2 className="truncate text-base font-extrabold text-foreground">
              Order via WhatsApp
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order form"
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Selected Item Summary */}
          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/35 p-3">
            {product.image ? (
              <img
                src={product.image}
                alt={product.name}
                width={72}
                height={72}
                referrerPolicy="no-referrer"
                className="size-16 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-muted text-brand">
                <ShoppingBag className="size-6" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-sm font-extrabold text-foreground">{product.name}</p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                <Store className="size-3 shrink-0 text-brand" aria-hidden="true" />
                <span className="truncate">{vendor.name}</span>
                {vendorPlace && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{vendorPlace}</span>
                  </>
                )}
              </p>
              <p className="mt-1 font-mono text-sm font-extrabold tabular-nums text-foreground">
                {formattedUnitPrice}
              </p>
            </div>
          </div>

          {/* Size / Option Selector */}
          {variants.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Select Size / Option
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {variants.map((v, idx) => {
                  const selected = idx === variantIdx;
                  return (
                      <button
                        key={v.id || v.label || `opt-${idx}`}
                        type="button"
                        onClick={() => setVariantIdx(idx)}
                        className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                          selected
                            ? 'border-brand bg-brand text-brand-foreground'
                            : 'border-border bg-background text-foreground hover:border-brand'
                        }`}
                      >
                        {v.label || v.serves || `Option ${idx + 1}`}
                        {typeof v.priceUsd === 'number' && v.priceUsd > 0
                          ? ` · ${formatMoney(v.priceUsd, currency)}`
                          : ''}
                      </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Delivery/Pickup */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {isPerGuest ? 'Guests' : 'Quantity'}
              </label>
              <div className="mt-1.5 inline-flex items-center rounded-xl border border-border bg-background p-1">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(minQty, q - 1))}
                  disabled={qty <= minQty}
                  aria-label="Decrease quantity"
                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground hover:bg-muted disabled:opacity-40"
                >
                  <Minus className="size-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-[40px] text-center font-mono text-sm font-extrabold tabular-nums text-foreground">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground hover:bg-muted"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Fulfillment
              </label>
              <div className="mt-1.5 grid grid-cols-2 rounded-xl border border-border bg-muted/40 p-1">
                {(['Delivery', 'Self Pickup'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFulfillment(mode)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      fulfillment === mode
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Needed Date & Time Slot */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Calendar className="size-3.5 text-brand" aria-hidden="true" />
              Needed Date &amp; Time
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickDates.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setNeededDate(d.value)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    neededDate === d.value
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-border bg-background text-foreground hover:border-brand/60'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="date"
                aria-label="Delivery or pickup date"
                value={neededDate}
                min={getLocalDateIso(0)}
                onChange={(e) => setNeededDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
              />
              <select
                aria-label="Preferred time slot"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="h-10 w-full cursor-pointer rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground focus:border-brand focus:outline-none"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Name, Phone & Area */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-foreground">Your Name</label>
              <input
                type="text"
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Priya"
                className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground">
                WhatsApp / Phone <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                type="tel"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="e.g. 98765 43210"
                className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
            </div>
            {fulfillment === 'Delivery' && (
              <div className="sm:col-span-2">
                <label className="flex items-center gap-1 text-xs font-semibold text-foreground">
                  <MapPin className="size-3 text-brand" aria-hidden="true" />
                  Delivery Area (Hyderabad)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={areaAddress}
                  onChange={(e) => setAreaAddress(e.target.value)}
                  placeholder="e.g. Madhapur, KPHB, Gachibowli"
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Customization / Cake Message / Notes */}
          {(() => {
            const isGiftingVendor = /(corporate\s*gifting|gifting|hamper)/i.test(
              vendor.category || ''
            );
            return (
              <div>
                <label className="block text-xs font-semibold text-foreground">
                  {isGiftingVendor
                    ? 'Logo Printing / Engraving / Bulk Notes'
                    : 'Message on Cake / Eggless / Special Notes'}{' '}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isGiftingVendor
                      ? 'e.g. Company logo print, name engraving, color or bulk pack notes'
                      : 'e.g. "Happy New Year 2027" · Eggless'
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
                />
              </div>
            );
          })()}
        </div>

        {/* Sticky Footer CTA */}
        <div className="border-t border-border bg-muted/25 px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5">
          <div className="mb-2.5 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Estimated total ({qty} {qty === 1 ? 'item' : 'items'})
            </span>
            <span className="font-mono text-base font-extrabold tabular-nums text-foreground">
              {unitPriceUsd > 0 ? formattedTotalPrice : 'Price on confirmation'}
            </span>
          </div>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleSendOrderClick}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#1ebe5d]"
          >
            <MessageCircle className="size-4.5" aria-hidden="true" />
            {routeDirectToVendor ? `Order on ${vendor.name} WhatsApp` : 'Send Order on WhatsApp'}
          </a>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            {routeDirectToVendor
              ? `Opens ${vendor.name}'s WhatsApp directly and logs your order on FindMyBites.`
              : `Sends to FindMyBites WhatsApp and automatically notifies ${vendor.name} right away.`}
          </p>
        </div>
      </div>
    </div>
  );
}
