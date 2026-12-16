import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CreditCard, Package, ShoppingCart, TrendingUp, Users } from 'lucide-react';
import { AdminShell } from '../../components/AdminShell.tsx';
import { Button, Card, EmptyState } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { adminRequest } from '../../lib/adminApi.ts';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';
import { cn, formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { PlatformStats } from '../../shared/types.ts';

function StatCard({ label, value, tone }: { label: string; value: string; tone?: 'red' | 'green' }) {
  return (
    <Card className="p-5">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
      <div
        className={cn(
          'mt-2 text-2xl font-bold tabular-nums',
          tone === 'red' ? 'text-red-700' : tone === 'green' ? 'text-emerald-700' : 'text-stone-900'
        )}
      >
        {value}
      </div>
    </Card>
  );
}

export function AdminDashboardPage() {
  const { lang } = useAuth();
  const t = useT(lang);
  const navigate = useNavigate();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      setStats(await adminRequest<PlatformStats>('/api/admin/stats'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.admin.common.error);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const growth = stats
    ? [
        { label: t.admin.dashboard.new7d, value: String(stats.shops7d) },
        { label: t.admin.dashboard.new30d, value: String(stats.shops30d) },
        { label: t.admin.dashboard.thisMonth, value: String(stats.shopsThisMonth) },
        { label: t.admin.dashboard.activeShops, value: String(stats.activeShops30d) },
        { label: t.admin.dashboard.silentShops, value: String(stats.shopsWithoutSales) },
      ]
    : [];

  return (
    <AdminShell title={t.admin.dashboard.title}>
      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            {t.admin.common.retry}
          </Button>
        </div>
      )}

      {!stats && !error && (
        <div className="text-sm text-stone-600">{t.admin.common.loading}</div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-5">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-stone-500">
                <Building2 className="h-3.5 w-3.5" />
                {t.admin.dashboard.shops}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">{stats.shops}</div>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-stone-500">
                <Users className="h-3.5 w-3.5" />
                {t.admin.dashboard.accounts}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">{stats.accounts}</div>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-stone-500">
                <Package className="h-3.5 w-3.5" />
                {t.admin.dashboard.products}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">{stats.products}</div>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-stone-500">
                <Users className="h-3.5 w-3.5" />
                {t.admin.dashboard.customers}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">{stats.customers}</div>
            </Card>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard label={t.admin.dashboard.gmv} value={formatMAD(stats.gmv, lang)} />
            <StatCard label={t.admin.dashboard.salesCount} value={String(stats.salesCount)} />
            <StatCard label={t.admin.dashboard.collected} value={formatMAD(stats.collected, lang)} tone="green" />
            <StatCard
              label={t.admin.dashboard.outstandingCredit}
              value={formatMAD(stats.outstandingCredit, lang)}
              tone={stats.outstandingCredit > 0 ? 'red' : undefined}
            />
          </div>

          <Card className="mt-4 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
              <TrendingUp className="h-4 w-4 text-[#0F5132]" />
              {t.admin.dashboard.growth} · {t.admin.dashboard.activity}
            </div>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {growth.map((item) => (
                <div key={item.label}>
                  <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{item.label}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-stone-900">{item.value}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="mt-6 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">{t.admin.dashboard.recentSignups}</h2>
              <Link
                to="/admin/tenants"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5132] hover:underline"
              >
                {t.admin.dashboard.viewAll}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {stats.recentTenants.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title={t.admin.dashboard.emptyTitle}
                  description={t.admin.dashboard.emptyDesc}
                  action={
                    <Button size="sm" onClick={() => navigate('/admin/tenants')}>
                      <Building2 className="h-4 w-4" />
                      {t.admin.dashboard.viewAll}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-left text-xs font-medium uppercase tracking-wide text-stone-500">
                      <th className="py-2 pr-4">{t.admin.tenants.shop}</th>
                      <th className="py-2 pr-4">{t.admin.tenants.owner}</th>
                      <th className="py-2 pr-4">{t.admin.tenants.created}</th>
                      <th className="py-2 pr-4 text-right">{t.admin.tenants.products}</th>
                      <th className="py-2 pr-4 text-right">{t.admin.tenants.sales}</th>
                      <th className="py-2 text-right">{t.admin.tenants.gmv}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {stats.recentTenants.map((row) => (
                      <tr key={row.id} className="hover:bg-stone-50">
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-stone-900 truncate">{row.shop_name}</div>
                          <div className="text-xs text-stone-500 truncate">{row.email}</div>
                        </td>
                        <td className="py-2.5 pr-4 text-stone-700 truncate">{row.owner_name}</td>
                        <td className="py-2.5 pr-4 text-stone-600 whitespace-nowrap">
                          {formatDateTime(row.created_at, lang)}
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">{row.products}</td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">{row.sales_count}</td>
                        <td className="py-2.5 text-right tabular-nums font-medium">{formatMAD(row.gmv, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => navigate('/admin/tenants')}>
              <ShoppingCart className="h-4 w-4" />
              {t.admin.nav.tenants}
            </Button>
            <Button variant="outline" onClick={() => navigate('/app/dashboard')}>
              <CreditCard className="h-4 w-4" />
              {t.nav.dashboard}
            </Button>
          </div>
        </>
      )}
    </AdminShell>
  );
}
