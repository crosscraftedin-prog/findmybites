import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coffee,
  MapPin,
  QrCode,
  RotateCcw,
  Sparkles,
  Ticket,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';

interface QrLoyaltyShowcaseSectionProps {
  onLaunchLoyalty: () => void;
  onOpenWallet: () => void;
  onOpenDiscover: () => void;
  onOpenHowItWorks: () => void;
}

type PreviewTab = 'stamp' | 'scratch' | 'menu';

const PREVIEW_MENU_ITEMS = [
  {
    id: 'm1',
    name: 'Hazelnut Cold Brew',
    section: 'Coffees',
    priceInr: 220,
    veg: true,
    note: '18-hour slow steeped Arabica with roasted hazelnut',
  },
  {
    id: 'm2',
    name: 'Belgian Dark Chocolate Truffle Slice',
    section: 'Cakes & Bakes',
    priceInr: 260,
    veg: true,
    note: '100% eggless couverture ganache pastry',
  },
  {
    id: 'm3',
    name: 'Iced Vietnamese Latte',
    section: 'Coffees',
    priceInr: 240,
    veg: true,
    note: 'Double ristretto poured over sweet condensed milk',
  },
  {
    id: 'm4',
    name: 'Smoked Chicken Croissant',
    section: 'Cakes & Bakes',
    priceInr: 290,
    veg: false,
    note: 'Flaky butter croissant with herb roast chicken',
  },
];

export function QrLoyaltyShowcaseSection({
  onLaunchLoyalty,
  onOpenWallet,
  onOpenDiscover,
  onOpenHowItWorks,
}: QrLoyaltyShowcaseSectionProps) {
  const [previewTab, setPreviewTab] = useState<PreviewTab>('stamp');
  const [stamps, setStamps] = useState(4);
  const [menuFilter, setMenuFilter] = useState<'all' | 'veg'>('all');

  // Interactive Scratch Canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [scratchRevealed, setScratchRevealed] = useState(false);
  const [scratchStrokeCount, setScratchStrokeCount] = useState(0);

  const paintScratchFoil = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#c2591a');
    grad.addColorStop(0.5, '#ea7b2d');
    grad.addColorStop(1, '#9a3e0d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle geometric foil pattern
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let x = 14; x < canvas.width; x += 28) {
      for (let y = 14; y < canvas.height; y += 28) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RUB HERE TO SCRATCH & WIN', canvas.width / 2, canvas.height / 2 - 4);
    ctx.font = '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fillText('Slide finger or cursor across card', canvas.width / 2, canvas.height / 2 + 16);
  };

  useEffect(() => {
    if (previewTab === 'scratch' && !scratchRevealed) {
      paintScratchFoil();
    }
  }, [previewTab, scratchRevealed]);

  const scratchAtPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || scratchRevealed) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();

    setScratchStrokeCount((prev) => {
      const next = prev + 1;
      if (next >= 18) {
        setScratchRevealed(true);
      }
      return next;
    });
  };

  const resetScratchCard = () => {
    setScratchRevealed(false);
    setScratchStrokeCount(0);
    window.requestAnimationFrame(() => paintScratchFoil());
  };

  const visibleMenu = PREVIEW_MENU_ITEMS.filter((item) =>
    menuFilter === 'veg' ? item.veg : true
  );

  return (
    <section
      id="qr-loyalty-showcase"
      aria-label="QR Digital Loyalty, Stamp Cards, Scratch Cards and AI Digital Menu"
      className="border-b border-border bg-card/55 py-14 sm:py-16"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
              FindMyBites QR Loyalty · Zero App Download
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
              Turn every table QR scan into repeat customers
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Place one printed QR standee at your billing counter or table. Guests scan with their
              normal phone camera to collect digital stamps, rub interactive scratch cards, and
              browse your AI-scanned digital menu right in the browser.
            </p>

            {/* Editorial Numbered Capabilities (01 - 04) */}
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-background p-4">
                <p className="font-mono text-xs font-bold text-brand">01.</p>
                <h3 className="mt-1 text-sm font-bold text-foreground">
                  Digital Stamp Cards &amp; 1-Tap Approval
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Replace lost paper punch cards. Guests tap to request a stamp or show their
                  120-second counter QR; staff approve in 1 tap and rewards unlock automatically.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-background p-4">
                <p className="font-mono text-xs font-bold text-brand">02.</p>
                <h3 className="mt-1 text-sm font-bold text-foreground">
                  Interactive Scratch &amp; Spin Cards
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Attach digital scratch cards and spin wheels to every scan with merchant-set
                  prize odds, cooldown windows, and instant verified counter vouchers.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-background p-4">
                <p className="font-mono text-xs font-bold text-brand">03.</p>
                <h3 className="mt-1 text-sm font-bold text-foreground">
                  AI Photo-to-Digital Menu Scanner
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Upload a photo of your printed menu or paste a spreadsheet. AI converts it into a
                  categorized Veg/Non-Veg QR menu with 1-tap WhatsApp ordering in seconds.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-background p-4">
                <p className="font-mono text-xs font-bold text-brand">04.</p>
                <h3 className="mt-1 text-sm font-bold text-foreground">
                  Same-QR GPS Multi-Branch &amp; WhatsApp
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Multi-outlet brands share one QR code that auto-detects the nearest branch via
                  GPS, compares branch scans, and runs automated 30/60-day WhatsApp win-backs.
                </p>
              </div>
            </div>

            {/* Action Bar: 1 Primary CTA + Clean Secondary Navigation */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLaunchLoyalty}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground transition-colors hover:bg-brand-hover whitespace-nowrap"
              >
                <QrCode className="size-4" aria-hidden="true" />
                <span>Launch Free QR Loyalty</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenWallet}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
              >
                <Wallet className="size-4 text-brand" aria-hidden="true" />
                <span>Try Diner Wallet</span>
              </button>

              <button
                type="button"
                onClick={onOpenDiscover}
                className="inline-flex min-h-[46px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
              >
                <span>Browse Food Outlets</span>
              </button>

              <button
                type="button"
                onClick={onOpenHowItWorks}
                className="inline-flex min-h-[46px] cursor-pointer items-center px-2 text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline whitespace-nowrap"
              >
                Plans &amp; How It Works
              </button>
            </div>
          </div>

          {/* Right Column: Interactive Customer QR Scan Phone Preview */}
          <div className="lg:col-span-5">
            <div className="mx-auto max-w-[390px] rounded-[28px] border border-border bg-background p-4 shadow-xl">
              {/* Top Phone Preview Header */}
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-brand">
                    Interactive Customer Scan Preview
                  </p>
                  <p className="truncate text-sm font-bold text-foreground">
                    Roast &amp; Crumb Cafe · Sample Preview
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <MapPin className="size-3" aria-hidden="true" />
                  <span>GPS: Jubilee Hills</span>
                </span>
              </div>

              {/* Mobile Segmented Switcher */}
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-border bg-secondary p-1 text-xs">
                {(
                  [
                    { id: 'stamp', label: 'Stamp Card', icon: Coffee },
                    { id: 'scratch', label: 'Scratch Card', icon: Ticket },
                    { id: 'menu', label: 'QR Menu', icon: UtensilsCrossed },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1 rounded-lg px-2 font-semibold transition-colors whitespace-nowrap ${
                      previewTab === t.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <t.icon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* TAB 1: INTERACTIVE DIGITAL STAMP CARD */}
              {previewTab === 'stamp' && (
                <div className="mt-4 space-y-4">
                  <div className="rounded-2xl border border-brand-border bg-brand-soft/35 p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-foreground">6 Coffees = 1 Free Drink</span>
                      <span className="font-mono font-extrabold text-brand tabular-nums">
                        {stamps} / 6
                      </span>
                    </div>

                    <div className="mt-3.5 grid grid-cols-6 gap-2">
                      {Array.from({ length: 6 }).map((_, idx) => {
                        const filled = idx < stamps;
                        return (
                          <div
                            key={idx}
                            className={`grid aspect-square place-items-center rounded-xl border text-xs font-bold transition-all ${
                              filled
                                ? 'border-brand bg-brand text-brand-foreground shadow-sm'
                                : 'border-dashed border-border bg-background text-muted-foreground'
                            }`}
                          >
                            {filled ? (
                              <Check className="size-4" aria-hidden="true" />
                            ) : (
                              <span>{idx + 1}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {stamps >= 6 ? (
                      <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-center">
                        <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                          Reward Unlocked: Free Artisan Cappuccino
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] font-bold text-foreground">
                          Counter Code: STP-94K2
                        </p>
                      </div>
                    ) : (
                      <p className="mt-3 text-[11px] text-muted-foreground">
                        {6 - stamps} more stamp{6 - stamps === 1 ? '' : 's'} to unlock a Free
                        Artisan Cappuccino or Eggless Brownie.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStamps((prev) => (prev >= 6 ? 1 : prev + 1))}
                      className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover"
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      <span>{stamps >= 6 ? 'Redeem & Start New Card' : 'Tap to Test +1 Stamp'}</span>
                    </button>
                    {stamps > 0 && (
                      <button
                        type="button"
                        onClick={() => setStamps(0)}
                        aria-label="Reset stamp card preview"
                        className="grid size-[42px] cursor-pointer place-items-center rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: INTERACTIVE SCRATCH CARD */}
              {previewTab === 'scratch' && (
                <div className="mt-4 space-y-3">
                  <div className="relative h-40 w-full overflow-hidden rounded-2xl border border-brand-border bg-gradient-to-br from-emerald-600/15 via-background to-amber-500/15">
                    {/* Underlying Prize */}
                    <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Instant Counter Voucher
                      </p>
                      <p className="mt-1 text-xl font-extrabold text-foreground">
                        20% OFF Next Order
                      </p>
                      <p className="mt-1 font-mono text-xs font-bold text-brand">
                        Code: SCR-72M9 · Valid 30 Days
                      </p>
                    </div>

                    {/* Interactive Scratch Foil Overlay */}
                    {!scratchRevealed && (
                      <canvas
                        ref={canvasRef}
                        width={356}
                        height={160}
                        onPointerDown={(e) => {
                          isDrawingRef.current = true;
                          scratchAtPoint(e.clientX, e.clientY);
                        }}
                        onPointerMove={(e) => {
                          if (!isDrawingRef.current) return;
                          scratchAtPoint(e.clientX, e.clientY);
                        }}
                        onPointerUp={() => {
                          isDrawingRef.current = false;
                        }}
                        onPointerLeave={() => {
                          isDrawingRef.current = false;
                        }}
                        className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {scratchRevealed
                        ? 'Saved straight to customer WhatsApp Wallet'
                        : scratchStrokeCount > 0
                          ? 'Keep rubbing to uncover prize...'
                          : 'Rub the copper foil above with your finger or mouse'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        scratchRevealed ? resetScratchCard() : setScratchRevealed(true)
                      }
                      className="cursor-pointer font-semibold text-brand hover:underline whitespace-nowrap"
                    >
                      {scratchRevealed ? 'Try Again' : 'Tap to Reveal'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: AI DIGITAL QR MENU PREVIEW */}
              {previewTab === 'menu' && (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Converted from printed menu photo via AI
                    </span>
                    <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setMenuFilter('all')}
                        className={`cursor-pointer rounded-md px-2 py-1 font-semibold ${
                          menuFilter === 'all'
                            ? 'bg-background text-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setMenuFilter('veg')}
                        className={`cursor-pointer rounded-md px-2 py-1 font-semibold ${
                          menuFilter === 'veg'
                            ? 'bg-background text-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        Veg
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {visibleMenu.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                            <span
                              className={`inline-block size-2 rounded-xs ${
                                item.veg ? 'bg-emerald-600' : 'bg-rose-600'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="text-muted-foreground">{item.section}</span>
                          </div>
                          <p className="mt-0.5 truncate text-xs font-bold text-foreground">
                            {item.name}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">{item.note}</p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold text-foreground tabular-nums">
                          ₹{item.priceInr}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-4 border-t border-border pt-2.5 text-center text-[11px] text-muted-foreground">
                Live preview of what diners see on{' '}
                <span className="font-mono text-foreground">findmybites.com/b/your-outlet</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
