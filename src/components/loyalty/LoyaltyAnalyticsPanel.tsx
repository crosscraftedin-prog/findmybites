import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, TrendingUp } from 'lucide-react';
import type { LoyaltyDailyMetric } from '../../data/loyalty';

interface LoyaltyAnalyticsPanelProps {
  dailyAnalytics: LoyaltyDailyMetric[];
  branchStats: Array<{
    branchId: string;
    branchName: string;
    locality: string;
    stampsAwarded: number;
    pointsAwarded: number;
    redemptions: number;
    uniqueDiners: number;
    totalScans: number;
  }>;
}

export function LoyaltyAnalyticsPanel({
  dailyAnalytics,
  branchStats,
}: LoyaltyAnalyticsPanelProps) {
  const totalScans14d = dailyAnalytics.reduce((sum, d) => sum + d.scans, 0);
  const totalStamps14d = dailyAnalytics.reduce((sum, d) => sum + d.stamps, 0);
  const totalRedemptions14d = dailyAnalytics.reduce((sum, d) => sum + d.redemptions, 0);
  const totalRevenue14d = dailyAnalytics.reduce((sum, d) => sum + d.revenueInr, 0);

  const branchChartData = branchStats.map((b) => ({
    name: b.branchName.length > 18 ? `${b.branchName.slice(0, 16)}…` : b.branchName,
    scans: b.totalScans,
    stamps: b.stampsAwarded,
    redemptions: b.redemptions,
  }));

  return (
    <div className="space-y-4">
      {/* 14-Day KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] font-medium text-muted-foreground">14-Day Counter Scans</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
            {totalScans14d.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] font-medium text-muted-foreground">14-Day Stamps Awarded</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-brand tabular-nums">
            {totalStamps14d.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] font-medium text-muted-foreground">14-Day Redemptions</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {totalRedemptions14d.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-[11px] font-medium text-muted-foreground">Tracked Loyalty Bills (14d)</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-foreground tabular-nums">
            ₹{totalRevenue14d.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                14-Day Loyalty Activity Trend
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Daily verified scans, stamps awarded, and reward redemptions (excludes reversed entries)
              </p>
            </div>
            <TrendingUp className="size-4 text-brand shrink-0" aria-hidden="true" />
          </div>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyAnalytics} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="fmbStampsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef6c22" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#ef6c22" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fmbRedeemFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '12px',
                    backgroundColor: '#18181b',
                    color: '#fafafa',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="stamps"
                  name="Stamps"
                  stroke="#ef6c22"
                  strokeWidth={2}
                  fill="url(#fmbStampsFill)"
                />
                <Area
                  type="monotone"
                  dataKey="scans"
                  name="Total Scans"
                  stroke="#3b82f6"
                  strokeWidth={1.75}
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="redemptions"
                  name="Redemptions"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#fmbRedeemFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground">Branch Comparison Chart</h3>
              <p className="text-[11px] text-muted-foreground">
                Scans, stamps, and redemptions per physical outlet
              </p>
            </div>
            <BarChart3 className="size-4 text-brand shrink-0" aria-hidden="true" />
          </div>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '12px',
                    backgroundColor: '#18181b',
                    color: '#fafafa',
                  }}
                />
                <Bar dataKey="scans" name="Scans" fill="#ef6c22" radius={[6, 6, 0, 0]} />
                <Bar dataKey="stamps" name="Stamps" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="redemptions" name="Redemptions" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
