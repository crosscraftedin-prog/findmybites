import type { User } from 'firebase/auth';
import {
  BookOpen,
  Compass,
  Gift,
  KeyRound,
  LogIn,
  Moon,
  PartyPopper,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { PWAHeaderInstallButton } from './PWAInstallBanner';
import { FindMyBitesSocialLinks } from './FindMyBitesSocialLinks';

export type Ecosystem = 'FINDMYBITES' | 'PIMPMYPARTY';

interface HeaderProps {
  ecosystem: Ecosystem;
  onChangeEcosystem: (eco: Ecosystem) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  savedCount?: number;
  bookingsCount?: number;
  user: User | null;
  isAdmin?: boolean;
  pendingTransferCount?: number;
  pendingApprovalCount?: number;
  openStoreReportsCount?: number;
  pendingLeadCount?: number;
  myVendorCount: number;
  newLeadCount?: number;
  onOpenSaved?: () => void;
  onOpenBookings?: () => void;
  onOpenListBusiness: () => void;
  onOpenDashboard: () => void;
  onOpenAdminPanel?: () => void;
  onOpenClaimStore?: () => void;
  onOpenShop?: () => void;
  loyaltyEnabled?: boolean;
  onOpenDiscover?: () => void;
  onOpenWallet?: () => void;
  onOpenHowItWorks?: () => void;
  onOpenBoxAndBite?: () => void;
  onOpenCorporateGifting?: () => void;
  onOpenNewYearCakes?: () => void;
  onSignIn: () => void;
  onNotice?: (message: string) => void;
}

export function Header({
  ecosystem,
  onChangeEcosystem,
  darkMode,
  onToggleDarkMode,
  user,
  isAdmin,
  pendingTransferCount = 0,
  pendingApprovalCount = 0,
  openStoreReportsCount = 0,
  pendingLeadCount = 0,
  myVendorCount,
  newLeadCount = 0,
  onOpenListBusiness,
  onOpenDashboard,
  onOpenAdminPanel,
  onOpenClaimStore,
  onOpenShop,
  loyaltyEnabled = false,
  onOpenDiscover,
  onOpenWallet,
  onOpenHowItWorks,
  onOpenBoxAndBite,
  onOpenCorporateGifting,
  onOpenNewYearCakes,
  onSignIn,
  onNotice,
}: HeaderProps) {
  const adminAlertCount = pendingLeadCount + pendingApprovalCount + openStoreReportsCount;
  const adminBadgeCount = adminAlertCount + pendingTransferCount;
  const adminBadgeTooltip = [
    pendingLeadCount > 0 ? `${pendingLeadCount} pending lead${pendingLeadCount === 1 ? '' : 's'} waiting for review` : '',
    pendingApprovalCount > 0 ? `${pendingApprovalCount} pending store approval${pendingApprovalCount === 1 ? '' : 's'}` : '',
    openStoreReportsCount > 0 ? `${openStoreReportsCount} open store report${openStoreReportsCount === 1 ? '' : 's'}` : '',
    pendingTransferCount > 0 ? `${pendingTransferCount} pending transfer${pendingTransferCount === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <header className="sticky top-0 z-50 w-full overflow-x-clip border-b border-[#E7DDD1] bg-[#FAF7F2]/92 backdrop-blur-xl supports-[backdrop-filter]:bg-[#FAF7F2]/82 dark:border-border dark:bg-[#13100E]/92">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-1.5 px-2.5 sm:h-16 sm:gap-4 sm:px-5 lg:px-8">
        {/* Exact FindMyBites × PimpMyParty dual-badge brand mark */}
        <a
          href="#top"
          className="flex shrink-0 items-center gap-2 font-bold tracking-tight whitespace-nowrap"
        >
          <span className="relative flex items-center">
            <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-sm sm:size-8">
              <UtensilsCrossed className="size-3.5 sm:size-4" aria-hidden="true" />
            </span>
            <span className="grid size-7 -ml-2 place-items-center rounded-lg bg-gradient-to-br from-fuchsia-500 to-purple-600 text-white shadow-sm ring-2 ring-[#FAF7F2] dark:ring-[#13100E] sm:size-8">
              <PartyPopper className="size-3.5 sm:size-4" aria-hidden="true" />
            </span>
          </span>
          <span
            className="hidden text-[15px] leading-none tracking-tight sm:block"
            style={{ fontFamily: 'var(--font-editorial)' }}
          >
            <span className="text-foreground">FindMyBites</span>
            <span className="hidden xl:inline">
              <span className="mx-1 text-muted-foreground">×</span>
              <span className="text-foreground">PimpMyParty</span>
            </span>
          </span>
        </a>

        {/* Clean, spacious primary navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex xl:gap-1.5"
        >
          {loyaltyEnabled && (
            <>
              <a
                href="/discover"
                onClick={(e) => {
                  if (!onOpenDiscover || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onOpenDiscover();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent hover:text-brand xl:text-sm whitespace-nowrap shrink-0"
              >
                <Compass className="size-3.5 text-brand" aria-hidden="true" />
                Discover
              </a>
              <a
                href="/wallet"
                onClick={(e) => {
                  if (!onOpenWallet || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onOpenWallet();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent hover:text-brand xl:text-sm whitespace-nowrap shrink-0"
              >
                <Wallet className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Wallet
              </a>
            </>
          )}
          <a
            href="/shop"
            onClick={(e) => {
              if (!onOpenShop || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenShop();
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent hover:text-brand xl:text-sm whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="size-3.5 text-brand" aria-hidden="true" />
            Shop
          </a>
          {loyaltyEnabled && (
            <a
              href="/how-it-works"
              onClick={(e) => {
                if (!onOpenHowItWorks || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenHowItWorks();
              }}
              className="hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground xl:inline-flex xl:text-sm whitespace-nowrap shrink-0"
            >
              <BookOpen className="size-3.5" aria-hidden="true" />
              How It Works
            </a>
          )}
          <a
            href="/hyderabad/new-year-cakes"
            onClick={(e) => {
              if (!onOpenNewYearCakes || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenNewYearCakes();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-500/25 dark:bg-amber-400/15 dark:text-amber-200 xl:text-sm whitespace-nowrap shrink-0"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            New Year Cakes
          </a>
          <a
            href="#corporate-gifting-hub"
            onClick={(e) => {
              if (!onOpenCorporateGifting || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenCorporateGifting();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/12 px-2.5 py-1.5 text-xs font-bold text-rose-800 transition-colors hover:bg-rose-500/20 dark:bg-rose-400/15 dark:text-rose-200 xl:text-sm whitespace-nowrap shrink-0"
          >
            <Gift className="size-3.5" aria-hidden="true" />
            Corporate Gifting
          </a>
          <a
            href="/box-and-bite"
            onClick={(e) => {
              if (!onOpenBoxAndBite || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenBoxAndBite();
            }}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground xl:text-sm whitespace-nowrap shrink-0"
          >
            BOX &amp; BITE
          </a>
        </nav>

        {/* Right controls: EcosystemToggle + Dark mode + Auth/Portal + List your business */}
        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
          <div
            role="tablist"
            aria-label="Switch marketplace ecosystem"
            className="inline-flex items-center rounded-full border border-border bg-muted p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={ecosystem === 'FINDMYBITES'}
              onClick={() => onChangeEcosystem('FINDMYBITES')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition-all sm:px-3 sm:text-xs whitespace-nowrap shrink-0 ${
                ecosystem === 'FINDMYBITES'
                  ? 'bg-brand text-brand-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <UtensilsCrossed className="size-3 sm:size-3.5" aria-hidden="true" />
              <span>Food</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ecosystem === 'PIMPMYPARTY'}
              onClick={() => onChangeEcosystem('PIMPMYPARTY')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition-all sm:px-3 sm:text-xs whitespace-nowrap shrink-0 ${
                ecosystem === 'PIMPMYPARTY'
                  ? 'bg-brand text-brand-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <PartyPopper className="size-3 sm:size-3.5" aria-hidden="true" />
              <span>Events</span>
            </button>
          </div>

          <FindMyBitesSocialLinks variant="header" />

          <div className="hidden xl:block">
            <PWAHeaderInstallButton onInstalledToast={onNotice} />
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="grid size-9 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-foreground shrink-0"
          >
            {darkMode ? (
              <Sun className="size-4" aria-hidden="true" />
            ) : (
              <Moon className="size-4" aria-hidden="true" />
            )}
          </button>

          {isAdmin && onOpenAdminPanel && (
            <button
              type="button"
              onClick={onOpenAdminPanel}
              className="inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-neutral-950 px-2 text-xs font-extrabold text-amber-300 shadow-sm transition-colors hover:bg-neutral-900 dark:bg-amber-500/15 dark:text-amber-300 sm:min-h-[36px] sm:min-w-0 sm:gap-1.5 sm:px-3 whitespace-nowrap shrink-0"
              title={adminBadgeTooltip ? `Admin Panel · ${adminBadgeTooltip}` : 'Open Admin Concierge Panel'}
            >
              <ShieldCheck className="size-4 shrink-0 sm:size-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Admin</span>
              {adminBadgeCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black leading-none ${
                    adminAlertCount > 0
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-500 text-neutral-950'
                  }`}
                >
                  {adminBadgeCount}
                </span>
              )}
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={onOpenDashboard}
              className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-brand-border bg-brand-soft/60 px-2 text-xs font-bold text-foreground transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand sm:min-h-[36px] sm:gap-1.5 sm:px-3 whitespace-nowrap shrink-0"
              title="Open My Store Dashboard"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  width={20}
                  height={20}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-5 rounded-full object-cover"
                />
              ) : (
                <Store className="size-3.5 text-brand" aria-hidden="true" />
              )}
              <span>
                {myVendorCount > 0 ? (
                  <>
                    <span className="sm:hidden">Store{myVendorCount > 1 ? ` (${myVendorCount})` : ''}</span>
                    <span className="hidden sm:inline">My Store{myVendorCount > 1 ? ` (${myVendorCount})` : ''}</span>
                  </>
                ) : (
                  'Dashboard'
                )}
              </span>
              {newLeadCount > 0 && (
                <span
                  className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-brand-foreground"
                  title={`${newLeadCount} new lead${newLeadCount === 1 ? '' : 's'} waiting`}
                >
                  {newLeadCount}
                </span>
              )}
            </button>
          ) : (
            <>
              {onOpenClaimStore && (
                <button
                  type="button"
                  onClick={onOpenClaimStore}
                  className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300 md:inline-flex whitespace-nowrap shrink-0"
                  title="Enter your passcode to claim your pre-built storefront"
                >
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  <span>Claim</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignIn}
                aria-label="Sign in"
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-card px-2 text-xs font-bold text-foreground transition-colors hover:border-brand hover:text-brand sm:min-h-[36px] sm:gap-1.5 sm:px-3 whitespace-nowrap shrink-0"
              >
                <LogIn className="size-3.5 text-brand" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpenListBusiness}
            className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover sm:inline-flex whitespace-nowrap shrink-0"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>List Free</span>
          </button>
        </div>
      </div>

      {/* Compact mobile / tablet quick-jump bar (visible below lg) */}
      <div className="flex items-center gap-2 overflow-x-auto overscroll-x-contain border-t border-border/60 bg-background/70 px-3 py-1.5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:hidden">
        <button
          type="button"
          onClick={onOpenListBusiness}
          className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 rounded-full bg-brand px-3.5 font-extrabold text-brand-foreground shadow-xs hover:bg-brand-hover sm:hidden"
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          List Free
        </button>
        {loyaltyEnabled && (
          <>
            <a
              href="/discover"
              onClick={(e) => {
                if (!onOpenDiscover || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenDiscover();
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-brand/40 bg-brand-soft/60 px-3.5 font-bold text-brand hover:border-brand"
            >
              <Compass className="size-3.5" aria-hidden="true" />
              Discover
            </a>
            <a
              href="/wallet"
              onClick={(e) => {
                if (!onOpenWallet || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onOpenWallet();
              }}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3.5 font-bold text-emerald-700 dark:text-emerald-300"
            >
              <Wallet className="size-3.5" aria-hidden="true" />
              Wallet
            </a>
          </>
        )}
        <a
          href="/shop"
          onClick={(e) => {
            if (!onOpenShop || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOpenShop();
          }}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3.5 font-semibold text-foreground hover:border-brand"
        >
          <ShoppingBag className="size-3.5" aria-hidden="true" />
          Shop
        </a>
        {loyaltyEnabled && (
          <a
            href="/how-it-works"
            onClick={(e) => {
              if (!onOpenHowItWorks || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onOpenHowItWorks();
            }}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3.5 font-semibold text-foreground hover:border-brand"
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            How It Works
          </a>
        )}
        <a
          href="#explore"
          className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-border bg-card px-3.5 font-semibold text-foreground hover:border-brand"
        >
          Explore
        </a>
        <a
          href="/hyderabad/new-year-cakes"
          onClick={(e) => {
            if (!onOpenNewYearCakes || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOpenNewYearCakes();
          }}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-3.5 font-bold text-amber-800 dark:text-amber-200"
        >
          <Sparkles className="size-3.5" aria-hidden="true" />
          New Year Cakes
        </a>
        <a
          href="#corporate-gifting-hub"
          onClick={(e) => {
            if (!onOpenCorporateGifting || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOpenCorporateGifting();
          }}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-3.5 font-bold text-rose-800 dark:text-rose-200"
        >
          <Gift className="size-3.5" aria-hidden="true" />
          Corporate Gifting
        </a>
        <a
          href="/box-and-bite"
          onClick={(e) => {
            if (!onOpenBoxAndBite || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOpenBoxAndBite();
          }}
          className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border border-border bg-card px-3.5 font-semibold text-foreground hover:border-brand"
        >
          BOX &amp; BITE
        </a>
        {!user && onOpenClaimStore && (
          <button
            type="button"
            onClick={onOpenClaimStore}
            className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3.5 font-bold text-emerald-700 dark:text-emerald-300 sm:hidden"
          >
            <KeyRound className="size-3.5" aria-hidden="true" />
            Claim Store
          </button>
        )}
        <PWAHeaderInstallButton variant="mobile-pill" onInstalledToast={onNotice} />
      </div>
    </header>
  );
}
