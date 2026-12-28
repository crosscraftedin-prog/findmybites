import { FormEvent, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  UserPlus,
  X,
} from 'lucide-react';
import {
  StoreClaim,
  Vendor,
  getBusinessWhatsAppDigits,
  normalizePasscode,
  normalizePhoneDigits,
} from '../data/vendors';
import { LEAD_POLICY_VERSION } from '../data/leads';
import {
  PRIVACY_LEADS_SECTION_ID,
  type LegalPolicyTab,
} from './LegalPoliciesModal';
import {
  createRotatedPhonePasswordAccount,
  formatUserDisplayLabel,
  mapAuthErrorMessage,
  registerVendorWithPhonePassword,
  registerWithEmailPassword,
  sendAccountPasswordReset,
  signInVendorWithPhonePassword,
  signInWithEmailPassword,
  signInWithGoogle,
} from '../firebase';
import {
  completeVendorPasswordReset,
  ensureUserProfile,
  lookupStoreClaimCandidates,
  redeemStoreClaim,
  requestVendorPasswordResetOtp,
  resolvePhoneLoginAlias,
  verifyVendorPasswordResetOtp,
} from '../services/firestoreService';
import { trackEvent } from '../utils/analytics';

export type ClaimModalInitialTab = 'claim' | 'login' | 'signup';
type AuthMethod = 'phone' | 'email';

interface ClaimStoreModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: ClaimModalInitialTab;
  hintVendorName?: string;
  hintVendorSlug?: string;
  currentUser: User | null;
  isAdminUser: boolean;
  businessPhone?: string;
  onOpenLegalPolicy?: (tab: LegalPolicyTab, sectionId?: string | null) => void;
  onClaimSuccess: (vendorId: string, vendorName: string, claimedVendor?: Vendor) => void;
  onLoginSuccess: (user: User) => void;
}

const INDIA_DIAL_CODE = '91';

export function ClaimStoreModal({
  open,
  onClose,
  initialTab = 'claim',
  hintVendorName,
  hintVendorSlug,
  currentUser,
  isAdminUser,
  businessPhone,
  onOpenLegalPolicy,
  onClaimSuccess,
  onLoginSuccess,
}: ClaimStoreModalProps) {
  const [tab, setTab] = useState<ClaimModalInitialTab>(initialTab);

  // Claim Step 1: Verify Phone + Secret Key (India +91 only)
  const dialCode = INDIA_DIAL_CODE;
  const [phoneInput, setPhoneInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Claim Step 2: Set Password & Claim Ownership
  const [verifiedTicket, setVerifiedTicket] = useState<{
    claim: StoreClaim;
    claimId: string;
    fullPhone: string;
  } | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [claimLegalAccepted, setClaimLegalAccepted] = useState(false);
  const [claiming, setClaiming] = useState(false);

  // Sign In Tab (Google, Email + Password, or Phone + Password)
  const [loginMethod, setLoginMethod] = useState<AuthMethod>('phone');
  const loginDialCode = INDIA_DIAL_CODE;
  const [loginPhone, setLoginPhone] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  // Unified Reset Password Flow (WhatsApp OTP for Mobile + Email Link for Email)
  const [showResetFlow, setShowResetFlow] = useState(false);
  const [resetMethod, setResetMethod] = useState<AuthMethod>('phone');
  const [resetStep, setResetStep] = useState<'phone' | 'otp' | 'new_password'>('phone');
  const [resetPhone, setResetPhone] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetDeliveryMode, setResetDeliveryMode] = useState<
    'whatsapp_otp' | 'whatsapp_support_code' | null
  >(null);
  const [resetMaskedPhone, setResetMaskedPhone] = useState('');
  const [resetVerifiedToken, setResetVerifiedToken] = useState('');
  const [resetTargetAuthEmail, setResetTargetAuthEmail] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  // Sign Up Tab (Google, Phone + Password, or Email + Password)
  const [signupMethod, setSignupMethod] = useState<AuthMethod>('phone');
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const signupDialCode = INDIA_DIAL_CODE;
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signingUp, setSigningUp] = useState(false);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setResetMessage(null);
      setShowResetFlow(false);
    } else {
      // Clear sensitive password & OTP fields whenever modal closes
      setNewPassword('');
      setConfirmPassword('');
      setLoginPassword('');
      setSignupPassword('');
      setClaimLegalAccepted(false);
      setResetMessage(null);
      setShowResetFlow(false);
      setResetStep('phone');
      setResetOtp('');
      setResetVerifiedToken('');
      setResetTargetAuthEmail('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetDeliveryMode(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const isInAppBrowser =
    typeof navigator !== 'undefined' &&
    /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|Twitter|wv\)/i.test(navigator.userAgent);

  const combinePhone = (code: string, rawLocal: string): string => {
    const cleanLocal = normalizePhoneDigits(rawLocal).replace(/^0+/, '');
    const cleanCode = normalizePhoneDigits(code).replace(/^0+/, '');
    if (!cleanLocal) return '';
    if (cleanCode && cleanLocal.startsWith(cleanCode) && cleanLocal.length >= cleanCode.length + 7) {
      return cleanLocal;
    }
    return normalizePhoneDigits(`${cleanCode}${cleanLocal}`);
  };

  const handleVerifyPasscode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const fullPhone = combinePhone(dialCode, phoneInput);
    const rawStripped = normalizePhoneDigits(phoneInput).replace(/^0+/, '');
    const cleanPass = normalizePasscode(passcodeInput);

    if (fullPhone.length < 8) {
      setError('Please enter your WhatsApp number (select country code + 10-digit mobile number).');
      return;
    }
    if (cleanPass.replace(/-/g, '').length < 6) {
      setError('Please enter the secret code sent to you on WhatsApp (6–8 letters & numbers).');
      return;
    }

    setVerifying(true);
    try {
      const barePass = cleanPass.replace(/-/g, '');
      const strippedPrefix = barePass.replace(/^(?:CAKE|FMB)/, '');
      const passcodeCandidates: string[] = [cleanPass];
      if (strippedPrefix && strippedPrefix !== barePass && strippedPrefix.length >= 6) {
        passcodeCandidates.push(strippedPrefix);
      }
      if (
        !barePass.startsWith('CAKE') &&
        !barePass.startsWith('FMB') &&
        barePass.length >= 6 &&
        barePass.length <= 10
      ) {
        passcodeCandidates.push(`CAKE-${barePass}`, `FMB-${barePass}`);
      }
      const phoneCandidates: string[] = [fullPhone];
      if (rawStripped && rawStripped !== fullPhone && rawStripped.length >= 7) {
        phoneCandidates.push(rawStripped);
      }

      const candidatePairs: Array<{ phone: string; passcode: string }> = [];
      for (const candidatePhone of phoneCandidates) {
        for (const candidatePass of passcodeCandidates) {
          if (candidatePairs.length < 6) {
            candidatePairs.push({ phone: candidatePhone, passcode: candidatePass });
          }
        }
      }

      const storeKey =
        hintVendorSlug?.trim().toLowerCase() || `phone:${fullPhone.slice(-10)}`;
      const result = await lookupStoreClaimCandidates(candidatePairs, storeKey);

      if (!result) {
        setError(
          "We couldn't verify that phone number and secret code. Check both details from your FindMyBites WhatsApp message, or reply on WhatsApp for a fresh code. (నంబర్ & కోడ్ మళ్లీ చెక్ చేయండి / नंबर और कोड दोबारा जांचें)"
        );
        return;
      }
      if (result.claim.status === 'claimed') {
        setError(
          `This storefront (${result.claim.vendorName}) is already claimed. Switch to the "Sign In" tab to open your store, or message FindMyBites on WhatsApp if you need help.`
        );
        return;
      }
      if (result.claim.status === 'revoked') {
        setError(
          'This secret code is no longer active. Reply to FindMyBites on WhatsApp and we will send a fresh code.'
        );
        return;
      }
      setVerifiedTicket({
        claim: result.claim,
        claimId: result.claimId,
        fullPhone: result.matchedPhone || fullPhone,
      });
      setOwnerName(result.claim.vendorName);
      setClaimLegalAccepted(false);
      trackEvent('claim_verified', { vendor_slug: result.claim.vendorSlug });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify secret code. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const handleClaimWithNewPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifiedTicket) return;
    setError(null);

    if (!claimLegalAccepted) {
      setError(
        'Please tick the box to accept the Terms & Conditions (including lead terms) and Privacy Policy.'
      );
      return;
    }
    if (newPassword.length < 6) {
      setError('Please create a password of at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setClaiming(true);
    try {
      let user: User;
      try {
        user = await registerVendorWithPhonePassword(
          verifiedTicket.fullPhone,
          newPassword,
          ownerName.trim() || verifiedTicket.claim.vendorName
        );
      } catch (regErr) {
        const code =
          typeof regErr === 'object' && regErr !== null && 'code' in regErr
            ? String((regErr as { code?: unknown }).code || '')
            : '';
        // If vendor already created an account with this phone earlier, sign in with that password and claim!
        if (code === 'auth/email-already-in-use') {
          user = await signInVendorWithPhonePassword(verifiedTicket.fullPhone, newPassword);
        } else {
          throw regErr;
        }
      }

      const claimedVendor = await redeemStoreClaim(
        verifiedTicket.claimId,
        verifiedTicket.claim.vendorId,
        user.uid,
        user,
        { legalConsentAccepted: true, termsVersion: LEAD_POLICY_VERSION }
      );
      void ensureUserProfile(user, []).catch(() => {});
      trackEvent('claim_completed', { method: 'phone_password', vendor_slug: verifiedTicket.claim.vendorSlug });
      onClaimSuccess(verifiedTicket.claim.vendorId, verifiedTicket.claim.vendorName, claimedVendor);
      setVerifiedTicket(null);
      setNewPassword('');
      setConfirmPassword('');
      setClaimLegalAccepted(false);
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setClaiming(false);
    }
  };

  const handleClaimWithGoogle = async () => {
    if (!verifiedTicket) return;
    setError(null);
    if (!claimLegalAccepted) {
      setError(
        'Please tick the box to accept the Terms & Conditions (including lead terms) and Privacy Policy.'
      );
      return;
    }
    setClaiming(true);
    try {
      const user = await signInWithGoogle();
      const claimedVendor = await redeemStoreClaim(
        verifiedTicket.claimId,
        verifiedTicket.claim.vendorId,
        user.uid,
        user,
        { legalConsentAccepted: true, termsVersion: LEAD_POLICY_VERSION }
      );
      void ensureUserProfile(user, []).catch(() => {});
      trackEvent('claim_completed', { method: 'google', vendor_slug: verifiedTicket.claim.vendorSlug });
      onClaimSuccess(verifiedTicket.claim.vendorId, verifiedTicket.claim.vendorName, claimedVendor);
      setVerifiedTicket(null);
      setClaimLegalAccepted(false);
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setClaiming(false);
    }
  };

  const handleClaimIntoCurrentUser = async () => {
    if (!verifiedTicket || !currentUser) return;
    setError(null);
    if (!claimLegalAccepted) {
      setError(
        'Please tick the box to accept the Terms & Conditions (including lead terms) and Privacy Policy.'
      );
      return;
    }
    setClaiming(true);
    try {
      const claimedVendor = await redeemStoreClaim(
        verifiedTicket.claimId,
        verifiedTicket.claim.vendorId,
        currentUser.uid,
        currentUser,
        { legalConsentAccepted: true, termsVersion: LEAD_POLICY_VERSION }
      );
      trackEvent('claim_completed', { method: 'existing_session', vendor_slug: verifiedTicket.claim.vendorSlug });
      onClaimSuccess(verifiedTicket.claim.vendorId, verifiedTicket.claim.vendorName, claimedVendor);
      setVerifiedTicket(null);
      setClaimLegalAccepted(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete store transfer.');
    } finally {
      setClaiming(false);
    }
  };

  const handleCredentialsSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);

    if (!loginPassword) {
      setError('Please enter your password.');
      return;
    }

    if (loginMethod === 'email') {
      const cleanEmail = loginEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
      setSigningIn(true);
      try {
        const user = await signInWithEmailPassword(cleanEmail, loginPassword);
        void ensureUserProfile(user, []).catch(() => {});
        onLoginSuccess(user);
        setLoginPassword('');
        onClose();
      } catch (err) {
        setError(mapAuthErrorMessage(err));
      } finally {
        setSigningIn(false);
      }
      return;
    }

    const fullPhone = combinePhone(loginDialCode, loginPhone);
    const rawStripped = normalizePhoneDigits(loginPhone).replace(/^0+/, '');
    if (fullPhone.length < 8) {
      setError('Enter your registered phone number with country code.');
      return;
    }
    setSigningIn(true);
    try {
      let resolvedAuthEmail: string | undefined;
      try {
        const aliasResp = await resolvePhoneLoginAlias(fullPhone);
        if (aliasResp.ok && aliasResp.authEmail) {
          resolvedAuthEmail = aliasResp.authEmail;
        }
      } catch {
        // Fallback to default v{phone}@phone.findmybites.com if alias lookup is unavailable
      }

      let user: User;
      try {
        user = await signInVendorWithPhonePassword(fullPhone, loginPassword, resolvedAuthEmail);
      } catch (firstErr) {
        if (rawStripped && rawStripped !== fullPhone && rawStripped.length >= 7) {
          user = await signInVendorWithPhonePassword(rawStripped, loginPassword);
        } else {
          throw firstErr;
        }
      }
      void ensureUserProfile(user, []).catch(() => {});
      onLoginSuccess(user);
      setLoginPassword('');
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  };

  const openResetPasswordFlow = (method: AuthMethod) => {
    setError(null);
    setResetMessage(null);
    setResetMethod(method);
    setResetStep('phone');
    setResetOtp('');
    setResetVerifiedToken('');
    setResetTargetAuthEmail('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetDeliveryMode(null);
    if (method === 'phone' && loginPhone.trim()) {
      setResetPhone(loginPhone.trim());
    }
    if (method === 'email' && loginEmail.trim()) {
      setResetEmail(loginEmail.trim());
    }
    setShowResetFlow(true);
  };

  const handleRequestPhoneResetOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setResetMessage(null);
    const fullPhone = combinePhone(loginDialCode, resetPhone);
    if (fullPhone.length < 10) {
      setError('Please enter your 10-digit registered WhatsApp / mobile number.');
      return;
    }
    setResetBusy(true);
    try {
      const resp = await requestVendorPasswordResetOtp(fullPhone);
      setResetDeliveryMode(resp.deliveryMode);
      setResetMaskedPhone(resp.maskedPhone);
      setResetStep('otp');
      setResetOtp('');
      setResetMessage(
        resp.deliveryMode === 'whatsapp_otp'
          ? `6-digit OTP sent on WhatsApp to ${resp.maskedPhone}. Enter it below (valid for 10 minutes).`
          : `Ready to reset ${resp.maskedPhone}. Tap the WhatsApp button below to get your 6-digit code from FindMyBites, then enter it here.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset OTP. Please try again.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleVerifyPhoneResetOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    const fullPhone = combinePhone(loginDialCode, resetPhone);
    const cleanOtp = resetOtp.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError('Please enter the 6-digit OTP from WhatsApp.');
      return;
    }
    setResetBusy(true);
    try {
      const resp = await verifyVendorPasswordResetOtp(fullPhone, cleanOtp);
      setResetVerifiedToken(resp.resetToken);
      setResetTargetAuthEmail(resp.nextAuthEmail);
      setResetMaskedPhone(resp.maskedPhone);
      setResetStep('new_password');
      setResetMessage(`WhatsApp verified (${resp.maskedPhone}). Set your new password below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP. Please try again.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleCompletePhonePasswordReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMessage(null);
    if (resetNewPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError('Passwords do not match. Tap the eye icon to double-check.');
      return;
    }
    if (!resetVerifiedToken || !resetTargetAuthEmail) {
      setError('Your reset session expired. Please verify a fresh WhatsApp OTP.');
      setResetStep('phone');
      return;
    }
    setResetBusy(true);
    try {
      let newUser: User;
      try {
        newUser = await createRotatedPhonePasswordAccount(
          resetTargetAuthEmail,
          resetNewPassword
        );
      } catch (createErr) {
        const errCode =
          typeof createErr === 'object' && createErr !== null && 'code' in createErr
            ? String((createErr as { code?: unknown }).code || '')
            : '';
        if (errCode === 'auth/email-already-in-use') {
          newUser = await signInWithEmailPassword(resetTargetAuthEmail, resetNewPassword);
        } else {
          throw createErr;
        }
      }
      await completeVendorPasswordReset(resetVerifiedToken, newUser);
      void ensureUserProfile(newUser, []).catch(() => {});
      setResetNewPassword('');
      setResetConfirmPassword('');
      setResetOtp('');
      setResetVerifiedToken('');
      setShowResetFlow(false);
      onLoginSuccess(newUser);
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  };

  const handleForgotPasswordEmail = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setResetMessage(null);
    const cleanEmail = (showResetFlow ? resetEmail : loginEmail).trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter your registered email address.');
      return;
    }
    setSendingReset(true);
    try {
      await sendAccountPasswordReset(cleanEmail);
      setResetMessage(
        `Password reset link sent to ${cleanEmail}. Check your inbox (and spam folder) to set a new password.`
      );
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setSendingReset(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = signupName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name or bakery / business name.');
      return;
    }
    if (signupPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (signupMethod === 'email') {
      const cleanEmail = signupEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        return;
      }
      setSigningUp(true);
      try {
        const user = await registerWithEmailPassword(cleanEmail, signupPassword, trimmedName);
        void ensureUserProfile(user, []).catch(() => {});
        onLoginSuccess(user);
        setSignupPassword('');
        onClose();
      } catch (err) {
        setError(mapAuthErrorMessage(err));
      } finally {
        setSigningUp(false);
      }
      return;
    }

    const fullPhone = combinePhone(signupDialCode, signupPhone);
    if (fullPhone.length < 8) {
      setError('Please enter your 10-digit WhatsApp / mobile number.');
      return;
    }
    setSigningUp(true);
    try {
      const user = await registerVendorWithPhonePassword(fullPhone, signupPassword, trimmedName);
      void ensureUserProfile(user, []).catch(() => {});
      onLoginSuccess(user);
      setSignupPassword('');
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setSigningUp(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setResetMessage(null);
    setSigningIn(true);
    try {
      const user = await signInWithGoogle();
      void ensureUserProfile(user, []).catch(() => {});
      onLoginSuccess(user);
      onClose();
    } catch (err) {
      setError(mapAuthErrorMessage(err));
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-neutral-950/75 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Sign In, Create Account, or Claim Store"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-gradient-to-r from-brand/15 via-amber-500/10 to-background px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-sm">
              {tab === 'claim' ? (
                <KeyRound className="size-4" aria-hidden="true" />
              ) : tab === 'signup' ? (
                <UserPlus className="size-4" aria-hidden="true" />
              ) : (
                <LogIn className="size-4" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 className="text-base font-extrabold text-foreground">
                {tab === 'claim'
                  ? 'Claim Your Storefront'
                  : tab === 'login' && showResetFlow
                    ? 'Reset Your Password'
                    : tab === 'signup'
                      ? 'Create Free Account'
                      : 'Welcome Back'}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {tab === 'claim'
                  ? 'Enter your WhatsApp secret code & set your password'
                  : tab === 'login' && showResetFlow
                    ? 'Verify with WhatsApp OTP or Email link to regain access'
                    : tab === 'signup'
                      ? '1-tap Google or 10-digit Mobile — takes 10 seconds'
                      : 'Sign in with Google, Mobile Number, or Email'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid size-9 cursor-pointer place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Clean Mode Switcher (2 focused tabs for normal auth; back bar when claiming or resetting password) */}
        {tab === 'claim' || (tab === 'login' && showResetFlow) ? (
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/40 px-4 py-2 text-xs">
            <span className="font-bold text-foreground">
              {tab === 'claim' ? 'Store Ownership Transfer' : 'Account Password Recovery'}
            </span>
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setShowResetFlow(false);
                setError(null);
                setResetMessage(null);
              }}
              className="cursor-pointer font-bold text-brand hover:underline"
            >
              ← Back to Sign In
            </button>
          </div>
        ) : (
          <div className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-border bg-muted/40 p-2">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setShowResetFlow(false);
                setError(null);
                setResetMessage(null);
              }}
              className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-colors ${
                tab === 'login'
                  ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LogIn className="size-3.5 text-brand" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setShowResetFlow(false);
                setError(null);
                setResetMessage(null);
              }}
              className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-colors ${
                tab === 'signup'
                  ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <UserPlus className="size-3.5 text-brand" />
              Create Free Account
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold leading-relaxed text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {resetMessage && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold leading-relaxed text-emerald-800 dark:text-emerald-200">
              {resetMessage}
            </div>
          )}

          {/* TAB 1: CLAIM STORE */}
          {tab === 'claim' &&
            (!verifiedTicket ? (
              <form onSubmit={(e) => void handleVerifyPasscode(e)} className="space-y-4">
                {hintVendorName && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                    <Store className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0 text-xs">
                      <p className="font-extrabold text-foreground">
                        Claiming {hintVendorName}
                      </p>
                      <p className="text-muted-foreground">
                        Enter your WhatsApp number &amp; secret code to take ownership. (మీ వాట్సాప్ నంబర్ &amp; కోడ్ ఎంటర్ చేయండి)
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-foreground">
                    1. Your Phone / WhatsApp Number (India +91)
                  </label>
                  <div className="flex gap-1.5">
                    <div
                      aria-label="Country code +91"
                      className="flex min-h-[44px] w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 px-2 font-mono text-sm font-bold text-foreground"
                    >
                      +91
                    </div>
                    <div className="relative min-w-0 flex-1">
                      <Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="9876543210"
                        className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 font-mono text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-foreground">
                    2. Secret Code (from FindMyBites WhatsApp)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value)}
                      placeholder="e.g. 7K4M9P2X"
                      className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 font-mono text-sm font-black uppercase tracking-widest text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Enter the secret code sent on WhatsApp (e.g.{' '}
                    <span className="font-mono font-bold">7K4M9P2X</span>). Code not working? Reply on WhatsApp for a fresh one.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={verifying}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md transition-colors hover:bg-brand-hover disabled:opacity-60"
                >
                  {verifying ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <>
                      Verify Secret Code
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              /* STEP 2: VERIFIED! CREATE PASSWORD & CLAIM OWNERSHIP */
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="text-xs">
                      <p className="font-extrabold text-emerald-900 dark:text-emerald-200">
                        Secret Key Verified! Ready to Claim:
                      </p>
                      <p className="mt-0.5 text-sm font-black text-foreground">
                        {verifiedTicket.claim.vendorName}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        Phone verified: ••••{verifiedTicket.claim.phoneLast4}
                      </p>
                    </div>
                  </div>
                </div>

                <form onSubmit={(e) => void handleClaimWithNewPassword(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Your name or business name"
                      className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Create Your Store Password (min 6 characters)
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-10 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Confirm Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-muted/35 p-3 text-xs leading-relaxed text-foreground">
                    <input
                      type="checkbox"
                      required
                      checked={claimLegalAccepted}
                      onChange={(e) => {
                        setClaimLegalAccepted(e.target.checked);
                        if (error) setError(null);
                      }}
                      className="mt-0.5 size-4 shrink-0 accent-brand"
                    />
                    <span>
                      I agree to the FindMyBites{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onOpenLegalPolicy?.('terms');
                        }}
                        className="cursor-pointer font-bold text-brand underline"
                      >
                        Terms &amp; Conditions
                      </button>{' '}
                      (including{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onOpenLegalPolicy?.('terms', 'terms-vendor-leads');
                        }}
                        className="cursor-pointer font-bold text-brand underline"
                      >
                        Section 6 on quote-request leads
                      </button>
                      ) and{' '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          onOpenLegalPolicy?.('privacy', PRIVACY_LEADS_SECTION_ID);
                        }}
                        className="cursor-pointer font-bold text-brand underline"
                      >
                        Privacy Policy
                      </button>
                      .
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={claiming || !claimLegalAccepted}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-md hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {claiming ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Sparkles className="size-4" />
                    )}
                    Create Password &amp; Claim My Store
                  </button>
                </form>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-border" />
                  </div>
                  <div className="relative flex justify-center text-[10px] font-bold uppercase tracking-wider">
                    <span className="bg-background px-2 text-muted-foreground">or instant option</span>
                  </div>
                </div>

                {isInAppBrowser && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                    <strong>Opened inside WhatsApp / Instagram?</strong> Use the green{' '}
                    <strong>Create Password &amp; Claim My Store</strong> button above — it works
                    right inside this browser without needing Google popups.
                  </p>
                )}

                {isAdminUser && (
                  <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-900 dark:text-amber-200">
                    You are currently signed in as Admin. Please sign in with the baker&apos;s Google account below or create their Phone + Password above so ownership transfers to the baker.
                  </p>
                )}

                {currentUser && !isAdminUser ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={() => void handleClaimIntoCurrentUser()}
                      className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-foreground hover:border-emerald-600 disabled:opacity-50"
                    >
                      <ShieldCheck className="size-4 shrink-0 text-emerald-600" />
                      <span className="truncate">
                        Claim into Signed-In Account ({formatUserDisplayLabel(currentUser)})
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={() => void handleClaimWithGoogle()}
                      className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-brand hover:text-foreground disabled:opacity-50"
                    >
                      Wrong Google account? Switch Google Account
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={claiming}
                    onClick={() => void handleClaimWithGoogle()}
                    className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-xs font-bold text-foreground hover:border-brand disabled:opacity-50"
                  >
                    <ShieldCheck className="size-4 text-brand" />
                    Claim Instantly with Google Account
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setVerifiedTicket(null);
                    setClaimLegalAccepted(false);
                    setError(null);
                  }}
                  className="min-h-[36px] w-full cursor-pointer text-center text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  ← Use a different phone or secret code
                </button>
              </div>
            ))}

          {/* TAB 2: SIGN IN OR RESET PASSWORD */}
          {tab === 'login' && showResetFlow && (
            <div className="space-y-4">
              {/* Reset Method Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('phone');
                    setError(null);
                    setResetMessage(null);
                  }}
                  className={`inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    resetMethod === 'phone'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <MessageCircle className="size-3.5 text-[#25D366]" />
                  WhatsApp OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('email');
                    setError(null);
                    setResetMessage(null);
                  }}
                  className={`inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    resetMethod === 'email'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Mail className="size-3.5 text-brand" />
                  Email Link
                </button>
              </div>

              {resetMethod === 'phone' ? (
                resetStep === 'phone' ? (
                  <form onSubmit={(e) => void handleRequestPhoneResetOtp(e)} className="space-y-3.5">
                    <div className="rounded-xl border border-border bg-muted/35 p-3 text-xs leading-relaxed text-muted-foreground">
                      Enter the 10-digit mobile / WhatsApp number linked to your vendor store. We
                      will send a 6-digit OTP to verify your number and let you set a new password
                      immediately.
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Registered 10-Digit Mobile / WhatsApp Number
                      </label>
                      <div className="flex gap-1.5">
                        <div
                          aria-label="Country code +91"
                          className="flex min-h-[44px] w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 px-2 py-2.5 font-mono text-sm font-bold text-foreground"
                        >
                          +91
                        </div>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          autoComplete="tel-national"
                          value={resetPhone}
                          onChange={(e) => setResetPhone(e.target.value)}
                          placeholder="98480 12345"
                          className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3 py-2.5 font-mono text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={resetBusy}
                      className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#25D366] py-3 text-sm font-extrabold text-white shadow-md transition-colors hover:bg-[#1ebe5d] disabled:opacity-60"
                    >
                      {resetBusy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <MessageCircle className="size-4" />
                      )}
                      Send 6-Digit OTP on WhatsApp
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const fullPhone = combinePhone(loginDialCode, resetPhone);
                        if (fullPhone.length < 10) {
                          setError('Enter your 10-digit mobile number above first.');
                          return;
                        }
                        setError(null);
                        setResetMaskedPhone(`+91 ••••••${fullPhone.slice(-4)}`);
                        setResetDeliveryMode('whatsapp_support_code');
                        setResetStep('otp');
                      }}
                      className="w-full cursor-pointer text-center text-xs font-semibold text-brand hover:underline"
                    >
                      Already received a 6-digit OTP on WhatsApp? Enter code →
                    </button>
                  </form>
                ) : resetStep === 'otp' ? (
                  <form onSubmit={(e) => void handleVerifyPhoneResetOtp(e)} className="space-y-3.5">
                    {resetDeliveryMode === 'whatsapp_support_code' && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs leading-relaxed">
                        <p className="font-bold text-emerald-900 dark:text-emerald-200">
                          Need your 6-digit WhatsApp code?
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Tap below to message FindMyBites from your registered WhatsApp number. Our
                          team will send your 6-digit reset OTP right away, then enter it below.
                        </p>
                        <a
                          href={`https://wa.me/${getBusinessWhatsAppDigits(businessPhone)}?text=${encodeURIComponent(
                            `Hi FindMyBites, please send my 6-digit password reset OTP for +91 ${resetPhone.trim()}.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
                        >
                          <MessageCircle className="size-4" aria-hidden="true" />
                          Get 6-Digit OTP on WhatsApp
                        </a>
                      </div>
                    )}

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="block text-xs font-bold text-foreground">
                          Enter 6-Digit WhatsApp OTP ({resetMaskedPhone || `+91 ${resetPhone}`})
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setResetStep('phone');
                            setResetOtp('');
                            setError(null);
                            setResetMessage(null);
                          }}
                          className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                        >
                          Change number
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        autoComplete="one-time-code"
                        value={resetOtp}
                        onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="min-h-[48px] w-full rounded-xl border border-border bg-card px-4 py-2.5 text-center font-mono text-xl font-black tracking-[0.45em] text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={resetBusy || resetOtp.length !== 6}
                      className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md hover:bg-brand-hover disabled:opacity-60"
                    >
                      {resetBusy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="size-4" />
                      )}
                      Verify OTP &amp; Continue
                    </button>

                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={() => void handleRequestPhoneResetOtp()}
                        className="inline-flex cursor-pointer items-center gap-1 font-bold text-brand hover:underline disabled:opacity-50"
                      >
                        <RefreshCw className="size-3" />
                        Resend OTP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowResetFlow(false);
                          setError(null);
                          setResetMessage(null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground hover:text-foreground"
                      >
                        <ArrowLeft className="size-3" />
                        Back to Sign In
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={(e) => void handleCompletePhonePasswordReset(e)}
                    className="space-y-3.5"
                  >
                    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                      <CheckCircle2 className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="font-extrabold text-emerald-900 dark:text-emerald-200">
                          WhatsApp Verified ({resetMaskedPhone})
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Choose your new password below. Your store &amp; orders will open
                          automatically.
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        New Password (min 6 characters)
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type={showResetPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          placeholder="Enter your new password"
                          className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-11 text-sm text-foreground focus:border-brand focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowResetPassword((p) => !p)}
                          aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:text-foreground"
                        >
                          {showResetPassword ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-foreground">
                        Confirm New Password
                      </label>
                      <input
                        type={showResetPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        placeholder="Re-enter your new password"
                        className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={resetBusy}
                      className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-extrabold text-white shadow-md hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {resetBusy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <KeyRound className="size-4" />
                      )}
                      Save New Password &amp; Sign In
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={(e) => void handleForgotPasswordEmail(e)} className="space-y-3.5">
                  <div className="rounded-xl border border-border bg-muted/35 p-3 text-xs leading-relaxed text-muted-foreground">
                    Enter the email address you registered with. We will email you a secure link to
                    set a new password right away.
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={sendingReset}
                    className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md hover:bg-brand-hover disabled:opacity-60"
                  >
                    {sendingReset ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Mail className="size-4" />
                    )}
                    Send Password Reset Email
                  </button>
                </form>
              )}
            </div>
          )}

          {tab === 'login' && !showResetFlow && (
            <div className="space-y-4">
              {isInAppBrowser && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                  <strong>Opened inside WhatsApp / Instagram?</strong> Sign in with{' '}
                  <strong>Phone</strong> or <strong>Email + Password</strong> below — it works
                  directly inside this browser without popups.
                </p>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-border bg-card py-3 text-sm font-extrabold text-foreground shadow-2xs transition-colors hover:border-brand hover:bg-accent disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                )}
                Continue with Google
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-[10px] font-bold uppercase tracking-wider">
                  <span className="bg-background px-2 text-muted-foreground">
                    or sign in with mobile / email
                  </span>
                </div>
              </div>

              {/* Phone vs Email Method Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('phone');
                    setError(null);
                    setResetMessage(null);
                  }}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    loginMethod === 'phone'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Phone className="size-3.5 text-brand" />
                  Mobile Number
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('email');
                    setError(null);
                    setResetMessage(null);
                  }}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    loginMethod === 'email'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Mail className="size-3.5 text-brand" />
                  Email
                </button>
              </div>

              <form onSubmit={(e) => void handleCredentialsSignIn(e)} className="space-y-3">
                {loginMethod === 'phone' ? (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      10-Digit Mobile Number
                    </label>
                    <div className="flex gap-1.5">
                      <div
                        aria-label="Country code +91"
                        className="flex min-h-[44px] w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 px-2 py-2.5 font-mono text-sm font-bold text-foreground"
                      >
                        +91
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        autoComplete="tel-national"
                        value={loginPhone}
                        onChange={(e) => setLoginPhone(e.target.value)}
                        placeholder="98480 12345"
                        className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3 py-2.5 font-mono text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="block text-xs font-bold text-foreground">Password</label>
                    <button
                      type="button"
                      onClick={() => openResetPasswordFlow(loginMethod)}
                      className="cursor-pointer text-[11px] font-bold text-brand hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-10 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((p) => !p)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      {showLoginPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md hover:bg-brand-hover disabled:opacity-60"
                >
                  {signingIn ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <LogIn className="size-4" />
                  )}
                  {loginMethod === 'email'
                    ? 'Sign In with Email'
                    : 'Sign In with Phone & Password'}
                </button>
              </form>

              <div className="space-y-1.5 text-center text-xs text-muted-foreground">
                <p>
                  New to FindMyBites?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('signup');
                      setError(null);
                      setResetMessage(null);
                    }}
                    className="cursor-pointer font-bold text-brand hover:underline"
                  >
                    Create a free account
                  </button>
                </p>
                <p>
                  Got a secret key from FindMyBites?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('claim');
                      setError(null);
                      setResetMessage(null);
                    }}
                    className="cursor-pointer font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Claim your store here
                  </button>
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: SIGN UP (CREATE NEW ACCOUNT WITH GOOGLE, EMAIL, OR PHONE) */}
          {tab === 'signup' && (
            <div className="space-y-4">
              {isInAppBrowser && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
                  <strong>Opened inside WhatsApp / Instagram?</strong> Create your account with{' '}
                  <strong>Email</strong> or <strong>Phone + Password</strong> below — no Google
                  popup needed.
                </p>
              )}

              <button
                type="button"
                disabled={signingIn || signingUp}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-border bg-card py-3 text-sm font-extrabold text-foreground shadow-2xs transition-colors hover:border-brand hover:bg-accent disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                )}
                Continue with Google (1 Tap)
              </button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-[10px] font-bold uppercase tracking-wider">
                  <span className="bg-background px-2 text-muted-foreground">
                    or quick sign up (3 fields)
                  </span>
                </div>
              </div>

              {/* Phone vs Email Method Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setSignupMethod('phone');
                    setError(null);
                  }}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    signupMethod === 'phone'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Phone className="size-3.5 text-brand" />
                  Mobile Number
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSignupMethod('email');
                    setError(null);
                  }}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                    signupMethod === 'email'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Mail className="size-3.5 text-brand" />
                  Email
                </button>
              </div>

              <form onSubmit={(e) => void handleSignUp(e)} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    Your Name or Bakery Name
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="e.g. Priya's Home Bakery"
                    className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                {signupMethod === 'email' ? (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 text-sm text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-foreground">
                      10-Digit Mobile / WhatsApp Number
                    </label>
                    <div className="flex gap-1.5">
                      <div
                        aria-label="Country code +91"
                        className="flex min-h-[44px] w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 px-2 py-2.5 font-mono text-sm font-bold text-foreground"
                      >
                        +91
                      </div>
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        autoComplete="tel-national"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        placeholder="98480 12345"
                        className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3 py-2.5 font-mono text-sm font-semibold text-foreground focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-bold text-foreground">
                    Set a Password (6+ characters)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type={showSignupPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Choose an easy-to-remember password"
                      className="min-h-[44px] w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-11 text-sm text-foreground focus:border-brand focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignupPassword((p) => !p)}
                      aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:text-foreground"
                    >
                      {showSignupPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Tap the eye icon to double-check your password before continuing.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={signingUp}
                  className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-brand-foreground shadow-md hover:bg-brand-hover disabled:opacity-60"
                >
                  {signingUp ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <UserPlus className="size-4" />
                  )}
                  Create Free Account
                </button>
              </form>

              <div className="space-y-1.5 text-center text-xs text-muted-foreground">
                <p>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('login');
                      setError(null);
                    }}
                    className="cursor-pointer font-bold text-brand hover:underline"
                  >
                    Sign in here
                  </button>
                </p>
                <p>
                  Got a FindMyBites claim code on WhatsApp?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setTab('claim');
                      setError(null);
                    }}
                    className="cursor-pointer font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Claim your store
                  </button>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
