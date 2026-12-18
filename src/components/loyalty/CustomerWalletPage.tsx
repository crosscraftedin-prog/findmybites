import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  Flame,
  Gift,
  Globe2,
  LogOut,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Ticket,
  Wallet,
  X,
} from 'lucide-react';
import type { Vendor } from '../../data/vendors';
import {
  WALLET_I18N,
  WALLET_LANGUAGES,
  type OutletLoyaltyConfig,
  type WalletCustomerProfile,
  type WalletLanguageCode,
} from '../../data/loyalty';
import {
  buyWalletGiftCard,
  fetchMyWallet,
  getWalletBearerToken,
  issueCounterQrToken,
  joinOutletLoyaltyCard,
  playOutletGame,
  redeemPointsCatalogReward,
  requestWalletWhatsappOtp,
  setWalletBearerToken,
  updateMyWalletPreferences,
  verifyWalletWhatsappOtp,
} from '../../services/loyaltyService';

interface CustomerWalletPageProps {
  vendors: Vendor[];
  loyaltyOutlets: Record<string, OutletLoyaltyConfig>;
  initialOutletSlug?: string | null;
  onBackHome: () => void;
  onOpenDiscover: () => void;
  onOpenOutletPage: (slug: string) => void;
  onToast: (msg: string) => void;
}

export function CustomerWalletPage({
  vendors,
  loyaltyOutlets,
  initialOutletSlug,
  onBackHome,
  onOpenDiscover,
  onOpenOutletPage,
  onToast,
}: CustomerWalletPageProps) {
  const [lang, setLang] = useState<WalletLanguageCode>('en');
  const [wallet, setWallet] = useState<WalletCustomerProfile | null>(null);
  const [loadingSession, setLoadingSession] = useState(() => Boolean(getWalletBearerToken()));

  // OTP Login state
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [sandboxOtpNotice, setSandboxOtpNotice] = useState<{ otp: string; notice: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Tabs
  const [activeTab, setActiveTab] = useState<'cards' | 'play' | 'gifts' | 'vouchers'>('cards');

  // Counter QR Modal (120s short-lived token)
  const [counterQrModal, setCounterQrModal] = useState<{
    vendorId: string;
    vendorName: string;
    token: string;
    qrDataUrl: string;
    expiresAtMs: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState('');

  // Play & Win state
  const [playVendorId, setPlayVendorId] = useState<string>('');
  const [playingBusy, setPlayingBusy] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [lastPlayResult, setLastPlayResult] = useState<{
    kind: 'scratch' | 'spin';
    prizeLabel: string;
    valueLabel: string;
    voucherCode?: string;
  } | null>(null);
  const [scratchRevealed, setScratchRevealed] = useState(false);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isScratchingRef = useRef(false);

  // Gift Card Buy Form
  const [giftVendorId, setGiftVendorId] = useState('');
  const [giftRecipientPhone, setGiftRecipientPhone] = useState('');
  const [giftRecipientName, setGiftRecipientName] = useState('');
  const [giftAmountInr, setGiftAmountInr] = useState(500);
  const [giftMessage, setGiftMessage] = useState('');
  const [buyingGift, setBuyingGift] = useState(false);
  const [redeemingRewardKey, setRedeemingRewardKey] = useState<string | null>(null);

  const t = WALLET_I18N[lang];

  const realFoodVendors = useMemo(
    () => vendors.filter((v) => !v.isDemo && v.status === 'active' && v.marketplace === 'food'),
    [vendors]
  );

  // Restore in-memory wallet session if active
  useEffect(() => {
    if (!getWalletBearerToken()) {
      setLoadingSession(false);
      return;
    }
    let active = true;
    fetchMyWallet()
      .then((res) => {
        if (!active) return;
        setWallet(res.wallet);
        if (res.wallet.language) setLang(res.wallet.language);
      })
      .catch(() => {
        setWalletBearerToken(null);
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-join initial outlet if scanned from QR after login
  useEffect(() => {
    if (!wallet || !initialOutletSlug) return;
    const matched = realFoodVendors.find(
      (v) => v.slug.toLowerCase() === initialOutletSlug.toLowerCase()
    );
    if (!matched) return;
    if (!wallet.memberships.some((m) => m.vendorId === matched.id)) {
      joinOutletLoyaltyCard(matched.id)
        .then((res) => {
          setWallet(res.wallet);
          onToast(`Added ${matched.name} card to your FindMyBites Wallet!`);
        })
        .catch(() => {});
    }
  }, [wallet?.phone, initialOutletSlug, realFoodVendors]);

  // Countdown tick for Counter QR modal
  useEffect(() => {
    if (!counterQrModal) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [counterQrModal]);

  // Select default Play & Win outlet & Gift Card outlet
  const gameCapableOutlets = useMemo(() => {
    return Object.values(loyaltyOutlets).filter(
      (o) =>
        (o.scratchCampaign?.active && o.scratchCampaign.prizes.length > 0) ||
        (o.spinCampaign?.active && o.spinCampaign.prizes.length > 0)
    );
  }, [loyaltyOutlets]);

  useEffect(() => {
    if (!playVendorId && gameCapableOutlets.length > 0) {
      setPlayVendorId(gameCapableOutlets[0].vendorId);
    }
    if (!giftVendorId && realFoodVendors.length > 0) {
      setGiftVendorId(realFoodVendors[0].id);
    }
  }, [gameCapableOutlets, realFoodVendors, playVendorId, giftVendorId]);

  // Initialize foil cover on Scratch Card canvas
  useEffect(() => {
    const canvas = scratchCanvasRef.current;
    if (!canvas || scratchRevealed) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#f59e0b');
    grad.addColorStop(0.5, '#ef6c22');
    grad.addColorStop(1, '#c2410c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Scratch here to reveal prize', canvas.width / 2, canvas.height / 2 + 6);
  }, [playVendorId, scratchRevealed, activeTab]);

  const handleLanguageChange = (nextLang: WalletLanguageCode) => {
    setLang(nextLang);
    if (wallet) {
      updateMyWalletPreferences({ language: nextLang })
        .then((res) => setWallet(res.wallet))
        .catch(() => {});
    }
  };

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await requestWalletWhatsappOtp(phoneInput);
      setOtpSent(true);
      if (res.deliveryMode === 'sandbox_preview' && res.sandboxPreviewOtp) {
        setSandboxOtpNotice({
          otp: res.sandboxPreviewOtp,
          notice: res.notice || 'Sandbox preview OTP active.',
        });
      } else {
        setSandboxOtpNotice(null);
      }
      onToast(`6-digit WhatsApp OTP sent to ${res.maskedPhone}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await verifyWalletWhatsappOtp({
        phone: phoneInput,
        otp: otpInput,
        name: nameInput.trim() || undefined,
        language: lang,
      });
      setWallet(res.wallet);
      onToast('Welcome to your FindMyBites Rewards Wallet!');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOpenCounterQr = async (vendorId: string, vendorName: string) => {
    try {
      const res = await issueCounterQrToken(vendorId);
      const qrDataUrl = await QRCode.toDataURL(res.qrPayload, {
        width: 360,
        margin: 2,
        color: { dark: '#111111', light: '#FFFFFF' },
      });
      setNowMs(Date.now());
      setCounterQrModal({
        vendorId,
        vendorName,
        token: res.token,
        qrDataUrl,
        expiresAtMs: Date.parse(res.expiresAtIso),
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate counter QR.');
    }
  };

  const handleDownloadWalletPassPng = async (membership: WalletCustomerProfile['memberships'][number]) => {
    if (!wallet) return;
    try {
      const qrUrl = await QRCode.toDataURL(
        `https://www.findmybites.com/b/${membership.vendorSlug}?member=${wallet.phone.slice(-4)}`,
        { width: 320, margin: 1 }
      );
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 540;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const grad = ctx.createLinearGradient(0, 0, 900, 540);
      grad.addColorStop(0, '#18181b');
      grad.addColorStop(1, '#27272a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 900, 540);

      // Accent header stripe
      ctx.fillStyle = '#ef6c22';
      ctx.fillRect(0, 0, 900, 14);

      ctx.fillStyle = '#ffbe87';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText('FINDMYBITES DIGITAL WALLET PASS', 44, 68);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 38px system-ui, sans-serif';
      ctx.fillText(membership.vendorName.slice(0, 26), 44, 122);

      ctx.fillStyle = '#a1a1aa';
      ctx.font = '500 22px system-ui, sans-serif';
      ctx.fillText(`Member: ${wallet.name} (+91 ••••••${wallet.phone.slice(-4)})`, 44, 166);

      // Metrics row
      const metrics = [
        { label: 'STAMPS', val: String(membership.stamps) },
        { label: 'POINTS', val: String(membership.points) },
        { label: 'VISITS', val: String(membership.visits) },
        { label: 'STREAK', val: `${wallet.visitStreakCount}w` },
      ];
      metrics.forEach((m, idx) => {
        const x = 44 + idx * 135;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x, 220, 120, 110);
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '700 14px system-ui, sans-serif';
        ctx.fillText(m.label, x + 16, 252);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 34px system-ui, sans-serif';
        ctx.fillText(m.val, x + 16, 304);
      });

      ctx.fillStyle = '#d4d4d8';
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillText('Show your live 120s Counter QR at billing to collect verified stamps.', 44, 415);
      ctx.fillStyle = '#ef6c22';
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillText('www.findmybites.com/wallet', 44, 468);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('QR load failed'));
        img.src = qrUrl;
      });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(615, 110, 240, 240);
      ctx.drawImage(img, 625, 120, 220, 220);

      const link = document.createElement('a');
      link.download = `findmybites-pass-${membership.vendorSlug}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      onToast('Wallet Pass PNG downloaded!');
    } catch {
      onToast('Could not generate Wallet Pass PNG.');
    }
  };

  const handlePlayScratch = async () => {
    if (!playVendorId || playingBusy) return;
    setPlayingBusy(true);
    try {
      const res = await playOutletGame('scratch', playVendorId);
      setWallet(res.wallet);
      setScratchRevealed(true);
      setLastPlayResult({
        kind: 'scratch',
        prizeLabel: res.prize.label,
        valueLabel: res.prize.valueLabel,
        voucherCode: res.voucher?.code,
      });
      onToast(
        res.voucher
          ? `Won ${res.prize.label}! Voucher ${res.voucher.code} added to your wallet.`
          : `${res.prize.label} — ${res.prize.valueLabel}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not play Scratch & Win.');
    } finally {
      setPlayingBusy(false);
    }
  };

  const handlePlaySpin = async () => {
    if (!playVendorId || playingBusy) return;
    const outlet = loyaltyOutlets[playVendorId];
    const prizes = outlet?.spinCampaign?.prizes || [];
    setPlayingBusy(true);
    try {
      const res = await playOutletGame('spin', playVendorId);
      const count = Math.max(1, prizes.length);
      const sliceDeg = 360 / count;
      const targetDeg = 360 * 5 + (360 - res.prizeIndex * sliceDeg - sliceDeg / 2);
      setWheelRotation((prev) => prev + targetDeg);
      window.setTimeout(() => {
        setWallet(res.wallet);
        setLastPlayResult({
          kind: 'spin',
          prizeLabel: res.prize.label,
          valueLabel: res.prize.valueLabel,
          voucherCode: res.voucher?.code,
        });
        setPlayingBusy(false);
        onToast(
          res.voucher
            ? `Wheel landed on ${res.prize.label}! Voucher ${res.voucher.code} saved.`
            : `Wheel landed on ${res.prize.label}`
        );
      }, 2800);
    } catch (err) {
      setPlayingBusy(false);
      onToast(err instanceof Error ? err.message : 'Could not spin the wheel.');
    }
  };

  const handleScratchPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isScratchingRef.current || scratchRevealed) return;
    const canvas = scratchCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleBuyGiftCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!giftVendorId) return;
    setBuyingGift(true);
    try {
      const res = await buyWalletGiftCard({
        vendorId: giftVendorId,
        recipientPhone: giftRecipientPhone || wallet?.phone || '',
        recipientName: giftRecipientName || wallet?.name || 'Friend',
        senderName: wallet?.name,
        message: giftMessage,
        amountInr: giftAmountInr,
      });
      const fresh = await fetchMyWallet();
      setWallet(fresh.wallet);
      setGiftRecipientPhone('');
      setGiftRecipientName('');
      setGiftMessage('');
      onToast(`Digital Gift Card ${res.giftCard.code} (₹${res.giftCard.originalAmountInr}) created!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not issue gift card.');
    } finally {
      setBuyingGift(false);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedCode(val);
    window.setTimeout(() => setCopiedCode(''), 2000);
  };

  const handleRedeemWalletReward = async (vendorId: string, rewardId: string, title: string) => {
    const key = `${vendorId}:${rewardId}`;
    setRedeemingRewardKey(key);
    try {
      const res = await redeemPointsCatalogReward({ vendorId, rewardId });
      setWallet(res.wallet);
      setActiveTab('vouchers');
      onToast(`Redeemed "${title}"! Voucher ${res.voucher.code} is ready in your Vouchers tab.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not redeem points reward.');
    } finally {
      setRedeemingRewardKey(null);
    }
  };

  const activePlayOutlet = playVendorId ? loyaltyOutlets[playVendorId] : undefined;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Bar */}
      <div className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>FindMyBites</span>
            </button>
            <span className="hidden sm:inline truncate text-sm font-bold text-foreground">
              {t.walletTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5">
              <Globe2 className="size-3.5 text-brand shrink-0" aria-hidden="true" />
              <select
                value={lang}
                onChange={(e) => handleLanguageChange(e.target.value as WalletLanguageCode)}
                aria-label="Select wallet language"
                className="bg-transparent text-xs font-semibold text-foreground focus:outline-none"
              >
                {WALLET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-background text-foreground">
                    {l.native}
                  </option>
                ))}
              </select>
            </div>
            {wallet && (
              <button
                type="button"
                onClick={() => {
                  setWalletBearerToken(null);
                  setWallet(null);
                  setOtpSent(false);
                  setOtpInput('');
                }}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t.logout}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6">
        {loadingSession ? (
          <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            Loading your digital wallet...
          </div>
        ) : !wallet ? (
          /* WhatsApp OTP Login Screen */
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-brand text-brand-foreground">
                <Wallet className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-xl font-extrabold text-foreground">{t.loginHeading}</h1>
                <p className="text-xs text-muted-foreground">{t.walletSubtitle}</p>
              </div>
            </div>

            {!otpSent ? (
              <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-foreground">
                    {t.phoneLabel}
                  </label>
                  <div className="mt-1.5 flex items-center rounded-xl border border-input bg-background focus-within:border-brand">
                    <span className="px-3 text-sm font-semibold text-muted-foreground">+91</span>
                    <input
                      type="tel"
                      required
                      inputMode="numeric"
                      maxLength={10}
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      className="h-11 w-full bg-transparent pr-3 font-mono text-sm text-foreground focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground">
                    Your Name (optional)
                  </label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Ananya Sharma"
                    className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                {authError && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy || phoneInput.length !== 10}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  <span>{authBusy ? 'Sending OTP...' : t.sendOtp}</span>
                </button>
                <p className="text-center text-[11px] text-muted-foreground">
                  Delivered via Official Meta WhatsApp Cloud API · No app download required
                </p>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
                {sandboxOtpNotice && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                    <p className="font-semibold">Sandbox Preview Mode</p>
                    <p className="mt-1">{sandboxOtpNotice.notice}</p>
                    <p className="mt-2 font-mono text-base font-extrabold tracking-widest text-foreground">
                      OTP: {sandboxOtpNotice.otp}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-foreground">
                    {t.enterOtp} (sent to +91 {phoneInput})
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="mt-1.5 h-12 w-full rounded-xl border border-input bg-background px-4 text-center font-mono text-xl font-bold tracking-[0.4em] text-foreground focus:border-brand focus:outline-none tabular-nums"
                  />
                </div>

                {authError && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy || otpInput.length !== 6}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                >
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  <span>{authBusy ? 'Verifying...' : t.verifyLogin}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpInput('');
                    setAuthError('');
                  }}
                  className="w-full cursor-pointer py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Change WhatsApp number
                </button>
              </form>
            )}
          </div>
        ) : (
          /* Logged-In Universal Multi-Outlet Wallet */
          <div className="space-y-6">
            {/* Member Summary Header */}
            <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-muted-foreground">
                  {wallet.whatsappVerified === true
                    ? 'WhatsApp Verified'
                    : 'Sandbox Session (Unverified)'}{' '}
                  · +91 ••••••{wallet.phone.slice(-4)}
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold text-foreground">{wallet.name}</h1>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 rounded-xl border border-brand-border bg-brand-soft/45 px-4 py-2.5">
                  <Flame className="size-5 text-brand" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">{t.visitStreak}</p>
                    <p className="font-mono text-base font-extrabold text-foreground tabular-nums">
                      {wallet.visitStreakCount} {wallet.visitStreakCount === 1 ? 'week' : 'weeks'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenDiscover}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
                >
                  <Store className="size-4 text-brand" aria-hidden="true" />
                  <span>{t.exploreOutlets}</span>
                </button>
              </div>
            </div>

            {/* Wallet Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-border bg-secondary p-1">
              {(
                [
                  { id: 'cards', label: `${t.tabCards} (${wallet.memberships.length})` },
                  { id: 'play', label: t.tabPlay },
                  { id: 'gifts', label: `${t.tabGifts} (${wallet.giftCards.length})` },
                  {
                    id: 'vouchers',
                    label: `${t.tabVouchers} (${wallet.vouchers.filter((v) => v.status === 'active').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] flex-1 cursor-pointer rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tab.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: MY CARDS */}
            {activeTab === 'cards' && (
              <div>
                {wallet.memberships.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-10 text-center">
                    <QrCode className="mx-auto size-10 text-brand" aria-hidden="true" />
                    <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
                      {t.noCardsYet}
                    </p>
                    <button
                      type="button"
                      onClick={onOpenDiscover}
                      className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
                    >
                      <Store className="size-4" aria-hidden="true" />
                      <span>{t.exploreOutlets}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-5 md:grid-cols-2">
                    {wallet.memberships.map((m) => {
                      const outletCfg = loyaltyOutlets[m.vendorId];
                      const stampProg = outletCfg?.programs.find((p) => p.type === 'stamps' && p.active);
                      const target = stampProg?.targetCount || 6;
                      return (
                        <div
                          key={m.vendorId}
                          className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs text-muted-foreground">
                                  {m.vendorCategory || 'Food Partner'}
                                  {m.vipTierName ? ` · ${m.vipTierName} Tier` : ''}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onOpenOutletPage(m.vendorSlug)}
                                  className="mt-0.5 cursor-pointer text-left text-lg font-bold text-foreground hover:text-brand"
                                >
                                  {m.vendorName}
                                </button>
                              </div>
                              <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                                {m.visits} {t.visits}
                              </span>
                            </div>

                            {/* Visual Stamp Slots */}
                            <div className="mt-4">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-foreground">
                                  {stampProg?.title || 'Digital Stamp Card'}
                                </span>
                                <span className="font-mono font-bold text-brand tabular-nums">
                                  {Math.min(m.stamps, target)} / {target} {t.stamps}
                                </span>
                              </div>
                              <div className="mt-2 grid grid-cols-6 gap-2">
                                {Array.from({ length: Math.min(12, target) }).map((_, i) => {
                                  const filled = i < m.stamps;
                                  return (
                                    <div
                                      key={i}
                                      className={`grid h-10 place-items-center rounded-xl border text-xs font-bold ${
                                        filled
                                          ? 'border-brand bg-brand text-brand-foreground'
                                          : 'border-dashed border-border bg-secondary/40 text-muted-foreground'
                                      }`}
                                    >
                                      {filled ? <Check className="size-4" /> : i + 1}
                                    </div>
                                  );
                                })}
                              </div>
                              {stampProg?.rewardTitle && (
                                <p className="mt-2 text-xs text-muted-foreground">
                                  Reward at {target} stamps:{' '}
                                  <strong className="text-foreground">{stampProg.rewardTitle}</strong>
                                </p>
                              )}
                            </div>

                            {/* Points Row */}
                            <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs">
                              <span className="text-muted-foreground">{t.points}</span>
                              <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                                {m.points.toLocaleString('en-IN')} pts
                              </span>
                            </div>

                            {/* Outlet Points Reward Catalogue */}
                            {(outletCfg?.rewardCatalogue || []).filter(
                              (r) => r.active && r.stockRemaining !== 0
                            ).length > 0 && (
                              <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                                <p className="text-[11px] font-semibold text-muted-foreground">
                                  Redeem Points for Instant Vouchers
                                </p>
                                {(outletCfg?.rewardCatalogue || [])
                                  .filter((r) => r.active && r.stockRemaining !== 0)
                                  .slice(0, 3)
                                  .map((rwd) => {
                                    const canAfford = m.points >= rwd.pointsCost;
                                    const busy = redeemingRewardKey === `${m.vendorId}:${rwd.id}`;
                                    return (
                                      <div
                                        key={rwd.id}
                                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs"
                                      >
                                        <div className="min-w-0">
                                          <p className="truncate font-semibold text-foreground">
                                            {rwd.title}
                                          </p>
                                          <p className="font-mono text-[10px] text-muted-foreground">
                                            {rwd.pointsCost} pts · {rwd.valueLabel}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          disabled={!canAfford || busy}
                                          onClick={() =>
                                            handleRedeemWalletReward(m.vendorId, rwd.id, rwd.title)
                                          }
                                          className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                                            canAfford
                                              ? 'cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700'
                                              : 'cursor-not-allowed bg-secondary text-muted-foreground'
                                          }`}
                                        >
                                          {busy
                                            ? '...'
                                            : canAfford
                                              ? 'Redeem'
                                              : `Need ${rwd.pointsCost - m.points} more`}
                                        </button>
                                      </div>
                                    );
                                  })}
                              </div>
                            )}
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenCounterQr(m.vendorId, m.vendorName)}
                              className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-semibold text-brand-foreground hover:bg-brand-hover whitespace-nowrap"
                            >
                              <QrCode className="size-4" aria-hidden="true" />
                              <span>{t.showCounterQr}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadWalletPassPng(m)}
                              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:border-brand hover:text-brand whitespace-nowrap"
                            >
                              <Download className="size-4" aria-hidden="true" />
                              <span>{t.downloadPass}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PLAY & WIN (SERVER-VERIFIED SCRATCH & WIN + SPIN THE WHEEL) */}
            {activeTab === 'play' && (
              <div className="space-y-5">
                {gameCapableOutlets.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
                    No outlets have active Scratch &amp; Win or Spin-the-Wheel campaigns right now.
                    Check back soon or explore participating outlets on Discover!
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
                      <div>
                        <p className="text-xs font-semibold text-brand">
                          Cryptographically Server-Verified Rewards
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Every play is drawn on the server with cooldown &amp; stock tracking and auto-issued as a wallet voucher.
                        </p>
                      </div>
                      <select
                        value={playVendorId}
                        onChange={(e) => {
                          setPlayVendorId(e.target.value);
                          setScratchRevealed(false);
                          setLastPlayResult(null);
                        }}
                        className="h-10 rounded-xl border border-input bg-background px-3 text-xs font-semibold text-foreground"
                      >
                        {gameCapableOutlets.map((o) => (
                          <option key={o.vendorId} value={o.vendorId}>
                            {o.vendorName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid gap-6 md:grid-cols-2">
                      {/* Scratch & Win Card */}
                      {activePlayOutlet?.scratchCampaign?.active && (
                        <div className="rounded-2xl border border-border bg-card p-6">
                          <div className="flex items-center justify-between">
                            <h2 className="text-lg font-bold text-foreground">
                              {activePlayOutlet.scratchCampaign.title || t.scratchCard}
                            </h2>
                            <Ticket className="size-5 text-brand" aria-hidden="true" />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {activePlayOutlet.scratchCampaign.subtitle || 'Scratch the foil card or tap reveal to claim your verified reward.'}
                          </p>

                          <div className="relative mt-4 h-44 overflow-hidden rounded-2xl border border-brand-border bg-brand-soft/40">
                            <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                              {lastPlayResult?.kind === 'scratch' ? (
                                <>
                                  <p className="text-xs font-semibold text-brand">Server Verified Result</p>
                                  <p className="mt-1 text-xl font-extrabold text-foreground">
                                    {lastPlayResult.prizeLabel}
                                  </p>
                                  <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                                    {lastPlayResult.valueLabel}
                                  </p>
                                  {lastPlayResult.voucherCode && (
                                    <p className="mt-2 font-mono text-xs font-bold text-foreground">
                                      Voucher: {lastPlayResult.voucherCode}
                                    </p>
                                  )}
                                </>
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  Scratch &amp; tap Verify to unlock your prize
                                </p>
                              )}
                            </div>

                            {!scratchRevealed && (
                              <canvas
                                ref={scratchCanvasRef}
                                width={360}
                                height={176}
                                onPointerDown={() => {
                                  isScratchingRef.current = true;
                                }}
                                onPointerUp={() => {
                                  isScratchingRef.current = false;
                                }}
                                onPointerLeave={() => {
                                  isScratchingRef.current = false;
                                }}
                                onPointerMove={handleScratchPointerMove}
                                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                              />
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={playingBusy}
                            onClick={handlePlayScratch}
                            className="mt-4 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                          >
                            <Sparkles className="size-4" aria-hidden="true" />
                            <span>{playingBusy ? 'Drawing Verified Prize...' : 'Verify & Reveal Scratch Prize'}</span>
                          </button>
                        </div>
                      )}

                      {/* Spin-the-Wheel */}
                      {activePlayOutlet?.spinCampaign?.active && (
                        <div className="rounded-2xl border border-border bg-card p-6">
                          <div className="flex items-center justify-between">
                            <h2 className="text-lg font-bold text-foreground">
                              {activePlayOutlet.spinCampaign.title || t.spinWheel}
                            </h2>
                            <Sparkles className="size-5 text-brand" aria-hidden="true" />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {activePlayOutlet.spinCampaign.subtitle || 'Spin the wheel for instant verified outlet vouchers.'}
                          </p>

                          <div className="relative mx-auto mt-5 grid size-56 place-items-center">
                            <div
                              className="absolute -top-2 z-20 h-0 w-0 border-x-8 border-t-14 border-x-transparent border-t-foreground"
                              aria-hidden="true"
                            />
                            <svg
                              viewBox="0 0 200 200"
                              className="size-52 transition-transform duration-[2800ms] ease-out"
                              style={{ transform: `rotate(${wheelRotation}deg)` }}
                            >
                              {activePlayOutlet.spinCampaign.prizes.map((p, idx, arr) => {
                                const count = arr.length;
                                const angle = (2 * Math.PI) / count;
                                const start = idx * angle - Math.PI / 2;
                                const end = start + angle;
                                const x1 = 100 + 96 * Math.cos(start);
                                const y1 = 100 + 96 * Math.sin(start);
                                const x2 = 100 + 96 * Math.cos(end);
                                const y2 = 100 + 96 * Math.sin(end);
                                const largeArc = angle > Math.PI ? 1 : 0;
                                const colors = ['#ef6c22', '#0f766e', '#ca8a04', '#be185d', '#4338ca', '#15803d'];
                                const mid = start + angle / 2;
                                const tx = 100 + 58 * Math.cos(mid);
                                const ty = 100 + 58 * Math.sin(mid);
                                return (
                                  <g key={p.id}>
                                    <path
                                      d={`M100,100 L${x1},${y1} A96,96 0 ${largeArc},1 ${x2},${y2} Z`}
                                      fill={p.colorHex || colors[idx % colors.length]}
                                      stroke="#ffffff"
                                      strokeWidth="2"
                                    />
                                    <text
                                      x={tx}
                                      y={ty}
                                      fill="#ffffff"
                                      fontSize="8.5"
                                      fontWeight="700"
                                      textAnchor="middle"
                                      dominantBaseline="middle"
                                    >
                                      {p.label.slice(0, 12)}
                                    </text>
                                  </g>
                                );
                              })}
                              <circle cx="100" cy="100" r="16" fill="#18181b" stroke="#ffffff" strokeWidth="3" />
                            </svg>
                          </div>

                          {lastPlayResult?.kind === 'spin' && (
                            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center text-xs">
                              <p className="font-bold text-foreground">
                                {lastPlayResult.prizeLabel} ({lastPlayResult.valueLabel})
                              </p>
                              {lastPlayResult.voucherCode && (
                                <p className="mt-0.5 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                                  Voucher saved: {lastPlayResult.voucherCode}
                                </p>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={playingBusy}
                            onClick={handlePlaySpin}
                            className="mt-4 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                          >
                            <RefreshCw className={`size-4 ${playingBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                            <span>{playingBusy ? 'Spinning...' : t.spinWheel}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 3: DIGITAL GIFT CARDS (FMBGC-...) */}
            {activeTab === 'gifts' && (
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <h2 className="text-base font-bold text-foreground">Your Digital Gift Cards</h2>
                  {wallet.giftCards.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
                      No gift cards yet. Buy or send a WhatsApp Gift Card for any FindMyBites food
                      outlet on the right.
                    </div>
                  ) : (
                    wallet.giftCards.map((gc) => (
                      <div
                        key={gc.code}
                        className="rounded-2xl border border-border bg-card p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-muted-foreground">{gc.vendorName}</p>
                            <p className="mt-0.5 font-mono text-base font-extrabold text-foreground">
                              {gc.code}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-muted-foreground">{t.giftBalance}</p>
                            <p className="font-mono text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              ₹{gc.balanceInr.toLocaleString('en-IN')}{' '}
                              <span className="text-xs font-normal text-muted-foreground">
                                / ₹{gc.originalAmountInr.toLocaleString('en-IN')}
                              </span>
                            </p>
                          </div>
                        </div>

                        {gc.message && (
                          <p className="mt-2 text-xs italic text-muted-foreground">“{gc.message}”</p>
                        )}

                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                          <button
                            type="button"
                            onClick={() => handleCopy(gc.code)}
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-brand"
                          >
                            {copiedCode === gc.code ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                            <span>{copiedCode === gc.code ? 'Copied' : 'Copy Code'}</span>
                          </button>
                          <a
                            href={`https://wa.me/91${gc.recipientPhone}?text=${encodeURIComponent(
                              `🎁 You received a ₹${gc.originalAmountInr} FindMyBites Digital Gift Card for ${gc.vendorName}! Code: ${gc.code}. View balance in your wallet: https://www.findmybites.com/wallet`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="size-3.5" aria-hidden="true" />
                            <span>Share on WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Buy / Send Gift Card Form */}
                <form
                  onSubmit={handleBuyGiftCard}
                  className="space-y-3.5 rounded-2xl border border-border bg-card p-5 lg:col-span-5"
                >
                  <div className="flex items-center gap-2">
                    <Gift className="size-5 text-brand" aria-hidden="true" />
                    <h2 className="text-base font-bold text-foreground">
                      Buy / Send WhatsApp Gift Card
                    </h2>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground">Select Food Outlet</label>
                    <select
                      value={giftVendorId}
                      onChange={(e) => setGiftVendorId(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
                    >
                      {realFoodVendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.city})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-foreground">Recipient Name</label>
                      <input
                        type="text"
                        required
                        value={giftRecipientName}
                        onChange={(e) => setGiftRecipientName(e.target.value)}
                        placeholder="Friend or yourself"
                        className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-foreground">Recipient WhatsApp</label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        value={giftRecipientPhone}
                        onChange={(e) => setGiftRecipientPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="10-digit mobile"
                        className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 font-mono text-xs text-foreground"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground">Gift Card Value (₹)</label>
                    <div className="mt-1 flex gap-2">
                      {[250, 500, 1000, 2000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setGiftAmountInr(amt)}
                          className={`flex-1 cursor-pointer rounded-lg border py-2 font-mono text-xs font-bold ${
                            giftAmountInr === amt
                              ? 'border-brand bg-brand text-brand-foreground'
                              : 'border-border bg-background text-foreground'
                          }`}
                        >
                          ₹{amt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground">Personal Note (optional)</label>
                    <input
                      type="text"
                      value={giftMessage}
                      onChange={(e) => setGiftMessage(e.target.value)}
                      placeholder="Happy Birthday! Enjoy coffee & cake on me."
                      className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={buyingGift || !giftVendorId}
                    className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
                  >
                    <Gift className="size-4" aria-hidden="true" />
                    <span>{buyingGift ? 'Issuing Gift Card...' : `Issue ₹${giftAmountInr} Gift Card`}</span>
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: VOUCHERS */}
            {activeTab === 'vouchers' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {wallet.vouchers.length === 0 ? (
                  <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground sm:col-span-2">
                    Complete a stamp card or play Scratch &amp; Win / Spin-the-Wheel to unlock verified vouchers.
                  </div>
                ) : (
                  wallet.vouchers.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-brand">{v.vendorName}</span>
                          <span
                            className={`font-semibold capitalize ${
                              v.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {v.status}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-base font-bold text-foreground">{v.title}</h3>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          Code: <strong className="text-foreground">{v.code}</strong>
                        </p>
                      </div>
                      {v.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleOpenCounterQr(v.vendorId, v.vendorName)}
                          className="mt-4 inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-3 text-xs font-semibold text-background hover:opacity-90"
                        >
                          <QrCode className="size-3.5" aria-hidden="true" />
                          <span>Show Counter QR to Redeem</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* One-Time Counter Verification QR Modal (120s TTL) */}
      {counterQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setCounterQrModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-brand">Counter Verification QR</span>
              <button
                type="button"
                onClick={() => setCounterQrModal(null)}
                aria-label="Close QR"
                className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-accent"
              >
                <X className="size-4" />
              </button>
            </div>
            <h3 className="mt-2 text-lg font-bold text-foreground">{counterQrModal.vendorName}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Show this one-time QR to counter staff. Customers cannot self-award stamps.
            </p>

            <div className="mx-auto mt-4 inline-block rounded-2xl border border-border bg-white p-3">
              <img
                src={counterQrModal.qrDataUrl}
                alt="One-time counter verification QR"
                className="size-56"
              />
            </div>

            <div className="mt-3 flex items-center justify-center gap-2 font-mono text-xs font-bold text-foreground tabular-nums">
              <Clock className="size-3.5 text-brand" aria-hidden="true" />
              <span>
                {Math.max(0, Math.ceil((counterQrModal.expiresAtMs - nowMs) / 1000))}s remaining
              </span>
            </div>

            <div className="mt-3 flex items-center justify-center gap-2">
              <code className="rounded-lg bg-secondary px-2.5 py-1.5 font-mono text-xs font-bold text-foreground">
                {counterQrModal.token}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(counterQrModal.token)}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold"
              >
                {copiedCode === counterQrModal.token ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                <span>Copy</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleOpenCounterQr(counterQrModal.vendorId, counterQrModal.vendorName)}
              className="mt-4 inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background text-xs font-semibold text-foreground hover:border-brand"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Generate Fresh One-Time Token</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
