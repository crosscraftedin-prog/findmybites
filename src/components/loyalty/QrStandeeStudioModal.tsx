import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Download,
  FileCode2,
  Printer,
  QrCode,
  Sparkles,
  X,
} from 'lucide-react';
import type { Vendor } from '../../data/vendors';
import type { OutletLoyaltyConfig } from '../../data/loyalty';
import { escapePrintHtml, printHtmlViaHiddenIframe } from '../../utils/hiddenPrint';

interface QrStandeeStudioModalProps {
  open: boolean;
  vendor: Vendor;
  outlet: OutletLoyaltyConfig;
  onClose: () => void;
  onToast: (msg: string) => void;
}

type PosterPreset = 'loyalty' | 'menu' | 'offers_reviews' | 'branch';
type PrintSize = 'a5' | 'a4' | 'square';

interface PrintTheme {
  id: string;
  name: string;
  bg: string;
  headerBg: string;
  accent: string;
  text: string;
  subtext: string;
  cardBg: string;
}

const PRINT_THEMES: PrintTheme[] = [
  {
    id: 'saffron-espresso',
    name: 'Saffron Espresso',
    bg: '#fffaf5',
    headerBg: '#1c1917',
    accent: '#ef6c22',
    text: '#1c1917',
    subtext: '#57534e',
    cardBg: '#ffffff',
  },
  {
    id: 'emerald-gold',
    name: 'Emerald & Gold',
    bg: '#f2fbf7',
    headerBg: '#064e3b',
    accent: '#d97706',
    text: '#064e3b',
    subtext: '#374151',
    cardBg: '#ffffff',
  },
  {
    id: 'berry-bistro',
    name: 'Berry Bistro',
    bg: '#fff5f7',
    headerBg: '#881337',
    accent: '#e11d48',
    text: '#1f2937',
    subtext: '#4b5563',
    cardBg: '#ffffff',
  },
  {
    id: 'midnight-slate',
    name: 'Midnight Slate',
    bg: '#0f172a',
    headerBg: '#020617',
    accent: '#f97316',
    text: '#f8fafc',
    subtext: '#cbd5e1',
    cardBg: '#1e293b',
  },
  {
    id: 'ivory-craft',
    name: 'Ivory Craft',
    bg: '#faf8f5',
    headerBg: '#78350f',
    accent: '#b45309',
    text: '#292524',
    subtext: '#57534e',
    cardBg: '#ffffff',
  },
];

const PRINT_SIZES: Record<
  PrintSize,
  { label: string; pageCss: string; widthPx: number; heightPx: number; aspectClass: string }
> = {
  a5: {
    label: 'A5 Counter Standee (148×210mm)',
    pageCss: '148mm 210mm',
    widthPx: 1748,
    heightPx: 2480,
    aspectClass: 'aspect-[148/210]',
  },
  a4: {
    label: 'A4 Wall / Door Poster (210×297mm)',
    pageCss: '210mm 297mm',
    widthPx: 2480,
    heightPx: 3508,
    aspectClass: 'aspect-[210/297]',
  },
  square: {
    label: 'Square Table / Bag Sticker (120×120mm)',
    pageCss: '120mm 120mm',
    widthPx: 1417,
    heightPx: 1417,
    aspectClass: 'aspect-square',
  },
};

export function QrStandeeStudioModal({
  open,
  vendor,
  outlet,
  onClose,
  onToast,
}: QrStandeeStudioModalProps) {
  const [preset, setPreset] = useState<PosterPreset>('loyalty');
  const [themeId, setThemeId] = useState<string>(PRINT_THEMES[0].id);
  const [printSize, setPrintSize] = useState<PrintSize>('a5');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    outlet.branches?.[0]?.id || 'main'
  );

  // Auto-derived real reward copy from outlet's actual loyalty setup
  const defaultCopy = useMemo(() => {
    const stampProg = outlet.programs.find((p) => p.type === 'stamps' && p.active);
    const deal = outlet.flashDeals.find((d) => d.active);
    const hasScratch = Boolean(outlet.scratchCampaign?.active);
    const hasSpin = Boolean(outlet.spinCampaign?.active);
    const branch = outlet.branches.find((b) => b.id === selectedBranchId) || outlet.branches[0];

    if (preset === 'menu') {
      return {
        headline: 'Scan for Live Digital Menu & WhatsApp Order',
        rewardHighlight: `${(vendor.products || []).length || 'Full'} fresh items with Veg/Non-Veg tags`,
        benefits: [
          'Browse live menu photos, prices & today’s specials',
          '1-tap WhatsApp ordering & table enquiry',
          stampProg
            ? `Collect ${stampProg.targetCount} stamps for ${stampProg.rewardTitle}`
            : 'Join our digital rewards club in 10 seconds',
        ],
        branchLabel: branch ? `${branch.name} · ${branch.locality}` : `${vendor.area}, ${vendor.city}`,
      };
    }
    if (preset === 'offers_reviews') {
      return {
        headline: deal ? `Flash Deal: ${deal.discountLabel} Today!` : 'Scan for Exclusive Offers & Reviews',
        rewardHighlight: deal?.title || 'Unlock instant diner deals & leave a Google Review',
        benefits: [
          deal ? `${deal.discountLabel} — ${deal.title}` : 'Live time-bound outlet deals & specials',
          hasScratch || hasSpin
            ? 'Play Scratch & Win / Spin-the-Wheel for verified vouchers'
            : 'Earn loyalty rewards on every visit',
          'Loved the food? Leave us a 1-tap Google Review',
        ],
        branchLabel: branch ? `${branch.name} · ${branch.locality}` : `${vendor.area}, ${vendor.city}`,
      };
    }
    return {
      headline:
        preset === 'branch' && branch
          ? `Scan & Earn Rewards at ${branch.locality}`
          : 'Scan, Collect Stamps & Unlock Free Treats!',
      rewardHighlight: stampProg
        ? `Collect ${stampProg.targetCount} Stamps → Get ${stampProg.rewardTitle}`
        : hasScratch
          ? `Play ${outlet.scratchCampaign?.title || 'Scratch & Win'} Instantly!`
          : 'Join our VIP Rewards Wallet — Free!',
      benefits: [
        stampProg
          ? `${stampProg.title}: ${stampProg.rewardTitle}`
          : 'Instant digital stamp & points card on WhatsApp',
        hasScratch || hasSpin
          ? 'Play Scratch & Win or Spin-the-Wheel for instant vouchers'
          : 'Get exclusive flash deals & birthday treats',
        'View full digital menu & digital gift cards in 7 Indian languages',
      ],
      branchLabel: branch ? `${branch.name} · ${branch.locality}` : `${vendor.area}, ${vendor.city}`,
    };
  }, [preset, outlet, vendor, selectedBranchId]);

  const [headline, setHeadline] = useState(defaultCopy.headline);
  const [rewardHighlight, setRewardHighlight] = useState(defaultCopy.rewardHighlight);
  const [benefit1, setBenefit1] = useState(defaultCopy.benefits[0]);
  const [benefit2, setBenefit2] = useState(defaultCopy.benefits[1]);
  const [benefit3, setBenefit3] = useState(defaultCopy.benefits[2]);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSvg, setQrSvg] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setHeadline(defaultCopy.headline);
    setRewardHighlight(defaultCopy.rewardHighlight);
    setBenefit1(defaultCopy.benefits[0]);
    setBenefit2(defaultCopy.benefits[1]);
    setBenefit3(defaultCopy.benefits[2]);
  }, [defaultCopy]);

  const targetUrl = useMemo(() => {
    const base = `https://www.findmybites.com/b/${vendor.slug}`;
    const qs = new URLSearchParams();
    if (preset === 'branch' && selectedBranchId) qs.set('branch', selectedBranchId);
    if (preset === 'menu') qs.set('tab', 'menu');
    const q = qs.toString();
    return q ? `${base}?${q}` : base;
  }, [vendor.slug, preset, selectedBranchId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      QRCode.toDataURL(targetUrl, {
        width: 900,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#111111', light: '#FFFFFF' },
      }),
      QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'H',
      }),
    ])
      .then(([png, svg]) => {
        if (!active) return;
        setQrDataUrl(png);
        setQrSvg(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, targetUrl]);

  if (!open) return null;

  const theme = PRINT_THEMES.find((t) => t.id === themeId) || PRINT_THEMES[0];
  const sizeSpec = PRINT_SIZES[printSize];
  const benefits = [benefit1, benefit2, benefit3].filter((b) => b.trim());

  const handleDownload300DpiPng = async () => {
    if (!qrDataUrl) return;
    setExporting(true);
    try {
      const W = sizeSpec.widthPx;
      const H = sizeSpec.heightPx;
      const isSquare = printSize === 'square';
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const scale = W / 1000;
      const s = (n: number) => Math.round(n * scale);

      // Background
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, W, H);

      // Header Banner
      const headerH = isSquare ? s(205) : s(250);
      ctx.fillStyle = theme.headerBg;
      ctx.fillRect(0, 0, W, headerH);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, headerH - s(10), W, s(10));

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = `700 ${s(22)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('FINDMYBITES REWARDS & DIGITAL MENU', W / 2, s(58));

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${s(isSquare ? 48 : 56)}px system-ui, sans-serif`;
      ctx.fillText(vendor.name.slice(0, 26), W / 2, s(isSquare ? 124 : 138));

      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `600 ${s(24)}px system-ui, sans-serif`;
      ctx.fillText(defaultCopy.branchLabel.slice(0, 44), W / 2, s(isSquare ? 168 : 196));

      // Headline & Reward Callout
      ctx.fillStyle = theme.text;
      ctx.font = `800 ${s(isSquare ? 34 : 42)}px system-ui, sans-serif`;
      ctx.fillText(headline.slice(0, 42), W / 2, headerH + s(isSquare ? 64 : 84));

      // Reward highlight pill bar
      const pillY = headerH + s(isSquare ? 88 : 114);
      const pillW = W - s(120);
      const pillH = s(isSquare ? 68 : 82);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(s(60), pillY, pillW, pillH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${s(isSquare ? 26 : 31)}px system-ui, sans-serif`;
      ctx.fillText(rewardHighlight.slice(0, 48), W / 2, pillY + pillH / 2 + s(11));

      // QR Code Frame with Viewfinder Corner Brackets
      const qrBoxSize = s(isSquare ? 410 : 480);
      const qrX = Math.round((W - qrBoxSize) / 2);
      const qrY = pillY + pillH + s(isSquare ? 46 : 64);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qrX - s(24), qrY - s(24), qrBoxSize + s(48), qrBoxSize + s(48));

      const qrImg = new Image();
      await new Promise<void>((resolve, reject) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => reject(new Error('QR image error'));
        qrImg.src = qrDataUrl;
      });
      ctx.drawImage(qrImg, qrX, qrY, qrBoxSize, qrBoxSize);

      // Viewfinder corner brackets
      const brk = s(46);
      const pad = s(24);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = s(10);
      const corners = [
        [qrX - pad, qrY - pad, 1, 1],
        [qrX + qrBoxSize + pad, qrY - pad, -1, 1],
        [qrX - pad, qrY + qrBoxSize + pad, 1, -1],
        [qrX + qrBoxSize + pad, qrY + qrBoxSize + pad, -1, -1],
      ];
      for (const [cx, cy, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * brk, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * brk);
        ctx.stroke();
      }

      if (!isSquare) {
        // 3 Editable Customer Benefits
        const benStartY = qrY + qrBoxSize + s(82);
        ctx.textAlign = 'left';
        benefits.forEach((b, idx) => {
          const y = benStartY + idx * s(66);
          ctx.fillStyle = theme.accent;
          ctx.beginPath();
          ctx.arc(s(95), y - s(8), s(14), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${s(18)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(String(idx + 1), s(95), y - s(2));
          ctx.textAlign = 'left';
          ctx.fillStyle = theme.text;
          ctx.font = `600 ${s(26)}px system-ui, sans-serif`;
          ctx.fillText(b.slice(0, 56), s(128), y);
        });

        // 3-Step How to Scan Strip
        const stripY = H - s(245);
        ctx.fillStyle = theme.cardBg;
        ctx.fillRect(s(60), stripY, W - s(120), s(120));
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = s(2);
        ctx.strokeRect(s(60), stripY, W - s(120), s(120));

        const steps = ['1. Open Camera', '2. Scan QR Code', '3. Claim on WhatsApp'];
        steps.forEach((st, i) => {
          const colW = (W - s(120)) / 3;
          const cx = s(60) + colW * i + colW / 2;
          ctx.fillStyle = theme.text;
          ctx.font = `700 ${s(23)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(st, cx, stripY + s(70));
        });
      }

      // Footer
      ctx.fillStyle = theme.headerBg;
      ctx.fillRect(0, H - s(92), W, s(92));
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${s(24)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `No App Download Required  ·  www.findmybites.com/b/${vendor.slug}`,
        W / 2,
        H - s(38)
      );

      const link = document.createElement('a');
      link.download = `findmybites-standee-${vendor.slug}-${printSize}-300dpi.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      onToast(`Downloaded 300 DPI ${sizeSpec.label} PNG!`);
    } catch {
      onToast('Could not render 300 DPI PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrintPdfViaHiddenIframe = () => {
    if (!qrDataUrl) return;
    const isSquare = printSize === 'square';
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapePrintHtml(vendor.name)} — QR Standee</title>
<style>
  @page { size: ${sizeSpec.pageCss}; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; font-family: system-ui, -apple-system, sans-serif; background: ${theme.bg}; color: ${theme.text}; }
  .sheet { width: 100%; height: 100%; display: flex; flex-direction: column; justify-content: space-between; }
  .hdr { background: ${theme.headerBg}; color: #fff; text-align: center; padding: ${isSquare ? '12px 14px' : '22px 20px'}; border-bottom: 5px solid ${theme.accent}; }
  .kicker { font-size: 10px; letter-spacing: 0.12em; opacity: 0.8; font-weight: 700; }
  .title { font-size: ${isSquare ? '20px' : '28px'}; font-weight: 800; margin: 4px 0 2px; }
  .sub { font-size: 11px; opacity: 0.85; }
  .body { flex: 1; padding: ${isSquare ? '12px 16px' : '20px 26px'}; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: ${isSquare ? '10px' : '16px'}; }
  .headline { font-size: ${isSquare ? '15px' : '20px'}; font-weight: 800; margin: 0; }
  .reward { background: ${theme.accent}; color: #fff; padding: 9px 16px; border-radius: 10px; font-weight: 800; font-size: ${isSquare ? '12px' : '14px'}; width: 100%; }
  .qr-wrap { position: relative; padding: 14px; background: #fff; border-radius: 14px; display: inline-block; }
  .qr-wrap img { width: ${isSquare ? '165px' : '215px'}; height: ${isSquare ? '165px' : '215px'}; display: block; }
  .c { position: absolute; width: 20px; height: 20px; border-color: ${theme.accent}; border-style: solid; }
  .tl { top: -2px; left: -2px; border-width: 4px 0 0 4px; }
  .tr { top: -2px; right: -2px; border-width: 4px 4px 0 0; }
  .bl { bottom: -2px; left: -2px; border-width: 0 0 4px 4px; }
  .br { bottom: -2px; right: -2px; border-width: 0 4px 4px 0; }
  .benefits { width: 100%; text-align: left; display: flex; flex-direction: column; gap: 7px; font-size: 12px; font-weight: 600; }
  .steps { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: ${theme.cardBg}; border: 1.5px solid ${theme.accent}; border-radius: 10px; padding: 10px; font-size: 11px; font-weight: 700; text-align: center; }
  .ftr { background: ${theme.headerBg}; color: #fff; text-align: center; padding: 10px 14px; font-size: 11px; font-weight: 700; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div class="kicker">FINDMYBITES REWARDS &amp; DIGITAL MENU</div>
      <div class="title">${escapePrintHtml(vendor.name)}</div>
      <div class="sub">${escapePrintHtml(defaultCopy.branchLabel)}</div>
    </div>
    <div class="body">
      <h1 class="headline">${escapePrintHtml(headline)}</h1>
      <div class="reward">${escapePrintHtml(rewardHighlight)}</div>
      <div class="qr-wrap">
        <span class="c tl"></span><span class="c tr"></span><span class="c bl"></span><span class="c br"></span>
        <img src="${qrDataUrl}" alt="QR Code" />
      </div>
      ${
        !isSquare
          ? `<div class="benefits">${benefits.map((b, i) => `<div>${i + 1}. ${escapePrintHtml(b)}</div>`).join('')}</div>
             <div class="steps"><div>1. Open Camera</div><div>2. Scan QR Code</div><div>3. Claim on WhatsApp</div></div>`
          : ''
      }
    </div>
    <div class="ftr">No App Download Required · www.findmybites.com/b/${escapePrintHtml(vendor.slug)}</div>
  </div>
</body>
</html>`;
    printHtmlViaHiddenIframe(html);
  };

  const handleDownloadRawQr = (format: 'png' | 'svg') => {
    if (format === 'png' && qrDataUrl) {
      const a = document.createElement('a');
      a.download = `qr-${vendor.slug}.png`;
      a.href = qrDataUrl;
      a.click();
    } else if (format === 'svg' && qrSvg) {
      const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.download = `qr-${vendor.slug}.svg`;
      a.href = url;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-foreground">
              <QrCode className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Print-Ready QR Counter Standee &amp; Poster Studio
              </h2>
              <p className="text-xs text-muted-foreground">
                Auto-filled from {vendor.name}&apos;s live rewards &amp; menu · 300 DPI PNG + exact @page PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio"
            className="grid size-9 cursor-pointer place-items-center rounded-lg hover:bg-accent"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Studio Workspace */}
        <div className="grid flex-1 gap-6 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left Controls */}
          <div className="space-y-4 lg:col-span-5">
            <div>
              <label className="block text-xs font-semibold text-foreground">1. Poster Preset</label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'loyalty', label: 'Loyalty & Rewards' },
                    { id: 'menu', label: 'Digital Menu & Order' },
                    { id: 'offers_reviews', label: 'Offers & Reviews' },
                    { id: 'branch', label: 'Per-Branch Standee' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreset(item.id)}
                    className={`min-h-[38px] cursor-pointer rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      preset === item.id
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-border bg-background text-foreground hover:border-brand'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {outlet.branches.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-foreground">Branch</label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
                >
                  {outlet.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.locality})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-foreground">2. Commercial Print Size</label>
              <div className="mt-1.5 space-y-1.5">
                {(Object.keys(PRINT_SIZES) as PrintSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPrintSize(sz)}
                    className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between rounded-xl border px-3 text-xs font-semibold ${
                      printSize === sz
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-border bg-background text-foreground'
                    }`}
                  >
                    <span>{PRINT_SIZES[sz].label}</span>
                    {printSize === sz && <Check className="size-3.5" />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground">3. Color Theme (5 Print Palettes)</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {PRINT_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setThemeId(th.id)}
                    className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold ${
                      themeId === th.id
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-border bg-background text-foreground'
                    }`}
                  >
                    <span
                      className="size-3.5 rounded-full border border-black/15"
                      style={{ background: th.accent }}
                    />
                    <span>{th.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Live Inline Copy Editors */}
            <div className="space-y-2.5 border-t border-border pt-3">
              <label className="block text-xs font-semibold text-foreground">
                4. Live Editable Standee Text
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Main Headline"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground"
              />
              <input
                type="text"
                value={rewardHighlight}
                onChange={(e) => setRewardHighlight(e.target.value)}
                placeholder="Reward Highlight Banner"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs font-semibold text-foreground"
              />
              <input
                type="text"
                value={benefit1}
                onChange={(e) => setBenefit1(e.target.value)}
                placeholder="Customer Benefit 1"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground"
              />
              <input
                type="text"
                value={benefit2}
                onChange={(e) => setBenefit2(e.target.value)}
                placeholder="Customer Benefit 2"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground"
              />
              <input
                type="text"
                value={benefit3}
                onChange={(e) => setBenefit3(e.target.value)}
                placeholder="Customer Benefit 3"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-xs text-foreground"
              />
            </div>

            {/* Export Buttons */}
            <div className="space-y-2 border-t border-border pt-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exporting || !qrDataUrl}
                  onClick={handleDownload300DpiPng}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  <Download className="size-4" aria-hidden="true" />
                  <span>{exporting ? 'Rendering...' : '300 DPI PNG'}</span>
                </button>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handlePrintPdfViaHiddenIframe}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90 disabled:opacity-50"
                >
                  <Printer className="size-4" aria-hidden="true" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadRawQr('png')}
                  className="inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-brand"
                >
                  <QrCode className="size-3.5" aria-hidden="true" />
                  <span>Raw QR PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadRawQr('svg')}
                  className="inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-brand"
                >
                  <FileCode2 className="size-3.5" aria-hidden="true" />
                  <span>Raw QR SVG</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Live Standee Preview */}
          <div className="flex items-center justify-center rounded-2xl border border-border bg-secondary/40 p-4 sm:p-6 lg:col-span-7">
            <div
              className={`flex w-full max-w-[400px] flex-col justify-between overflow-hidden rounded-2xl shadow-xl border border-black/10 ${sizeSpec.aspectClass}`}
              style={{ background: theme.bg, color: theme.text }}
            >
              {/* Banner */}
              <div
                className="px-5 py-4 text-center text-white"
                style={{
                  background: theme.headerBg,
                  borderBottom: `4px solid ${theme.accent}`,
                }}
              >
                <p className="text-[9px] font-bold tracking-[0.14em] opacity-80">
                  FINDMYBITES REWARDS &amp; DIGITAL MENU
                </p>
                <h3 className="mt-1 truncate text-xl font-extrabold">{vendor.name}</h3>
                <p className="truncate text-[11px] opacity-85">{defaultCopy.branchLabel}</p>
              </div>

              {/* Body */}
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-4 text-center">
                <p className="text-sm font-extrabold leading-snug">{headline}</p>
                <div
                  className="w-full rounded-xl px-3 py-2 text-xs font-extrabold text-white"
                  style={{ background: theme.accent }}
                >
                  <Sparkles className="mr-1 inline size-3.5" aria-hidden="true" />
                  {rewardHighlight}
                </div>

                {/* Viewfinder Brackets around QR */}
                <div className="relative my-1 inline-block rounded-xl bg-white p-3 shadow-sm">
                  <span
                    className="absolute -left-1 -top-1 size-4 border-l-4 border-t-4"
                    style={{ borderColor: theme.accent }}
                  />
                  <span
                    className="absolute -right-1 -top-1 size-4 border-r-4 border-t-4"
                    style={{ borderColor: theme.accent }}
                  />
                  <span
                    className="absolute -bottom-1 -left-1 size-4 border-b-4 border-l-4"
                    style={{ borderColor: theme.accent }}
                  />
                  <span
                    className="absolute -bottom-1 -right-1 size-4 border-b-4 border-r-4"
                    style={{ borderColor: theme.accent }}
                  />
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="Outlet QR code"
                      className={printSize === 'square' ? 'size-32' : 'size-40'}
                    />
                  ) : (
                    <div className="grid size-40 place-items-center text-xs text-neutral-500">
                      Generating QR...
                    </div>
                  )}
                </div>

                {printSize !== 'square' && (
                  <>
                    <ul className="w-full space-y-1.5 text-left text-[11px] font-semibold">
                      {benefits.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span
                            className="grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white"
                            style={{ background: theme.accent }}
                          >
                            {i + 1}
                          </span>
                          <span className="leading-tight">{b}</span>
                        </li>
                      ))}
                    </ul>

                    <div
                      className="grid w-full grid-cols-3 gap-1 rounded-xl border px-2 py-2 text-[10px] font-bold"
                      style={{
                        background: theme.cardBg,
                        borderColor: theme.accent,
                      }}
                    >
                      <span>1. Open Camera</span>
                      <span>2. Scan QR</span>
                      <span>3. Claim Rewards</span>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div
                className="px-4 py-2.5 text-center text-[10px] font-bold text-white"
                style={{ background: theme.headerBg }}
              >
                No App Download Required · findmybites.com/b/{vendor.slug}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
