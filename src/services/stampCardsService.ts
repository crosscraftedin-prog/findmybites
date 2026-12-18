import type { User } from 'firebase/auth';

const API_BASE = '/api/db';

export class StampApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'StampApiError';
    this.status = status;
    this.data = data;
  }
}

export interface StampCardSummary {
  id: string;
  vendorId: string;
  name: string;
  stampsRequired: number;
  rewardText: string;
  minMinutesBetweenStamps: number;
  maxStampsPerDay: number;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface StampCardStats {
  members: number;
  stampsThisWeek: number;
  rewardsRedeemed: number;
}

export type StampCardAccessSource =
  | 'admin_pilot'
  | 'business_plan'
  | 'grace_period'
  | 'paused_billing'
  | 'none';

export interface StampCardAccessInfo {
  source: StampCardAccessSource;
  canManage: boolean;
  canStampAndJoin: boolean;
  canCustomersViewCards: boolean;
  graceEndsAt: string | null;
  graceDaysRemaining: number | null;
  subscriptionStatus: string | null;
}

export interface OwnerStampCardResponse {
  vendor: {
    id: string;
    name: string;
    slug: string;
  };
  access: StampCardAccessInfo;
  card: StampCardSummary | null;
  stats: StampCardStats;
}

export interface StampMemberListItem {
  id: string;
  name: string | null;
  phoneLast4: string;
  stamps: number;
  lastStampAt: string | null;
}

export interface StampMembersPageResponse {
  members: StampMemberListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export type AwardStampStatus =
  | 'ok'
  | 'duplicate'
  | 'too_soon'
  | 'daily_limit'
  | 'card_full'
  | 'not_found';

export interface ActiveMemberCounterState {
  id: string;
  name: string | null;
  phoneLast4: string;
  stamps: number;
  stampsRequired: number;
  rewardReady: boolean;
  lastStampAt: string | null;
}

export interface AwardStampResponse {
  status: AwardStampStatus;
  message: string;
  member?: ActiveMemberCounterState;
}

export interface RedeemRewardResponse {
  ok: boolean;
  status: 'ok' | 'duplicate';
  message: string;
  member: ActiveMemberCounterState;
}

export interface VoidLastStampResponse {
  ok: boolean;
  status: 'ok';
  message: string;
  member: ActiveMemberCounterState;
}

export interface PublicStampCardInfo {
  storeName: string;
  vendorSlug: string;
  pausedForBilling?: boolean;
  card: {
    name: string;
    stampsRequired: number;
    rewardText: string;
  };
}

export interface PublicJoinStampCardResponse {
  ok?: boolean;
  alreadyMember?: boolean;
  message?: string;
  cardPath?: string;
  storeName?: string;
  card?: {
    name: string;
    stampsRequired: number;
    rewardText: string;
  };
}

export interface CustomerStampCardView {
  storeName: string;
  vendorSlug: string;
  cardName: string;
  stamps: number;
  stampsRequired: number;
  rewardText: string;
  rewardReady: boolean;
  lastStampAt: string | null;
  pausedForBilling?: boolean;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

async function stampApiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    user?: User | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.user) {
    const token = await options.user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    cache: 'no-store',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: 'Unexpected server response.' };
    }
  }
  if (!res.ok) {
    const msg =
      typeof json.error === 'string' && json.error.trim()
        ? json.error
        : typeof json.message === 'string' && json.message.trim()
          ? json.message
          : `Request failed (${res.status})`;
    throw new StampApiError(msg, res.status, json);
  }
  return json as T;
}

export async function fetchStampCardsFeatureFlag(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/features`, { cache: 'no-store' });
    if (!res.ok) return false;
    const json = (await res.json()) as { stampCardsEnabled?: boolean };
    return json.stampCardsEnabled === true;
  } catch {
    return false;
  }
}

export function fetchOwnerStampCard(user: User, vendorId: string): Promise<OwnerStampCardResponse> {
  return stampApiFetch<OwnerStampCardResponse>(`/stamps/mine/${encodeURIComponent(vendorId)}`, {
    user,
  });
}

export function saveOwnerStampCard(
  user: User,
  vendorId: string,
  payload: {
    name: string;
    stamps_required: number;
    reward_text: string;
    min_minutes_between_stamps: number;
    max_stamps_per_day: number;
    is_active: boolean;
  }
): Promise<{ ok: true; card: StampCardSummary }> {
  return stampApiFetch<{ ok: true; card: StampCardSummary }>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/card`,
    {
      method: 'PUT',
      user,
      body: payload,
    }
  );
}

export function awardOwnerStamp(
  user: User,
  vendorId: string,
  payload: { phone: string; idempotencyKey: string }
): Promise<AwardStampResponse> {
  return stampApiFetch<AwardStampResponse>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/award`,
    {
      method: 'POST',
      user,
      body: payload,
    }
  );
}

export function redeemOwnerReward(
  user: User,
  vendorId: string,
  payload: { memberId: string; idempotencyKey: string }
): Promise<RedeemRewardResponse> {
  return stampApiFetch<RedeemRewardResponse>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/redeem`,
    {
      method: 'POST',
      user,
      body: payload,
    }
  );
}

export function voidOwnerLastStamp(
  user: User,
  vendorId: string,
  payload: { memberId: string; reason: string }
): Promise<VoidLastStampResponse> {
  return stampApiFetch<VoidLastStampResponse>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/void-last`,
    {
      method: 'POST',
      user,
      body: payload,
    }
  );
}

export function fetchOwnerStampMembers(
  user: User,
  vendorId: string,
  opts: { page?: number; q?: string } = {}
): Promise<StampMembersPageResponse> {
  const params = new URLSearchParams();
  if (opts.page && opts.page > 1) params.set('page', String(opts.page));
  if (opts.q && opts.q.trim()) params.set('q', opts.q.trim());
  const qs = params.toString();
  return stampApiFetch<StampMembersPageResponse>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/members${qs ? `?${qs}` : ''}`,
    { user }
  );
}

export function resendMemberCardLink(
  user: User,
  vendorId: string,
  memberId: string
): Promise<{ ok: true; cardPath: string }> {
  return stampApiFetch<{ ok: true; cardPath: string }>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/members/${encodeURIComponent(memberId)}/resend-link`,
    {
      method: 'POST',
      user,
      body: {},
    }
  );
}

export function deleteStampMemberData(
  user: User,
  vendorId: string,
  memberId: string
): Promise<{ ok: true }> {
  return stampApiFetch<{ ok: true }>(
    `/stamps/mine/${encodeURIComponent(vendorId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
      user,
    }
  );
}

export function fetchPublicStampCard(vendorSlug: string): Promise<PublicStampCardInfo> {
  return stampApiFetch<PublicStampCardInfo>(
    `/stamps/public/${encodeURIComponent(vendorSlug)}`
  );
}

export function joinPublicStampCard(
  vendorSlug: string,
  payload: { name?: string; phone: string; consent: true; policyVersion?: string }
): Promise<PublicJoinStampCardResponse> {
  return stampApiFetch<PublicJoinStampCardResponse>(
    `/stamps/public/${encodeURIComponent(vendorSlug)}/join`,
    {
      method: 'POST',
      body: payload,
    }
  );
}

export function fetchCustomerStampCard(token: string): Promise<CustomerStampCardView> {
  return stampApiFetch<CustomerStampCardView>(
    `/stamps/card/${encodeURIComponent(token)}`
  );
}
