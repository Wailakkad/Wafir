import React, { useEffect, useState } from 'react';
import { ExternalLink, Search, Store } from 'lucide-react';
import { AdminShell } from '../../components/AdminShell.tsx';
import { Button, Card, EmptyState, Input, Modal, StatusText } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { adminRequest } from '../../lib/adminApi.ts';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';
import { formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { AdminTenant, AdminTenantDetail } from '../../shared/types.ts';

export function AdminTenantsPage() {
  const { lang } = useAuth();
  const t = useT(lang);
  const [search, setSearch] = useState('');
  const [tenants, setTenants] = useState<AdminTenant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminTenantDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = async (query: string) => {
    setError(null);
    try {
      const res = await adminRequest<{ tenants: AdminTenant[] }>(
        `/api/admin/tenants?search=${encodeURIComponent(query)}`
      );
      setTenants(res.tenants);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.admin.common.error);
    }
  };

  useEffect(() => {
    const handle = window.setTimeout(() => void load(search), 250);
    return () => window.clearTimeout(handle);
  }, [search]);

  const openDetail = async (id: string) => {
    setDetailError(null);
    setSelected(null);
    try {
      const res = await adminRequest<{ tenant: AdminTenantDetail }>(`/api/admin/tenants/${id}`);
      setSelected(res.tenant);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : t.admin.common.error);
    }
  };

  const status = (row: AdminTenant) =>
    row.sales_count > 0 ? (
      <StatusText tone="success">{t.admin.common.active}</StatusText>
    ) : (
      <StatusText tone="neutral">{t.admin.common.inactive}</StatusText>
    );

  return (
    <AdminShell title={t.admin.tenants.title}>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <Input
              className="pl-9"
              placeholder={t.admin.common.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {tenants && (
            <div className="text-sm text-stone-600 tabular-nums">
              {tenants.length} · {t.admin.tenants.title}
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void load(search)}>
              {t.admin.common.retry}
            </Button>
          </div>
        )}

        {!tenants && !error && <div className="mt-6 text-sm text-stone-600">{t.admin.common.loading}</div>}

        {tenants && tenants.length === 0 && !error && (
          <div className="mt-6">
            <EmptyState
              title={t.admin.common.noResults}
              description={t.admin.dashboard.emptyDesc}
              action={
                search ? (
                  <Button size="sm" variant="outline" onClick={() => setSearch('')}>
                    {t.common.all}
                  </Button>
                ) : undefined
              }
            />
          </div>
        )}

        {tenants && tenants.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-xs font-medium uppercase tracking-wide text-stone-500">
                  <th className="py-2 pr-4">{t.admin.tenants.shop}</th>
                  <th className="py-2 pr-4">{t.admin.tenants.owner}</th>
                  <th className="py-2 pr-4">{t.admin.tenants.created}</th>
                  <th className="py-2 pr-4 text-right">{t.admin.tenants.products}</th>
                  <th className="py-2 pr-4 text-right">{t.admin.tenants.sales}</th>
                  <th className="py-2 pr-4 text-right">{t.admin.tenants.gmv}</th>
                  <th className="py-2 pr-4">{t.admin.tenants.lastSale}</th>
                  <th className="py-2 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {tenants.map((row) => (
                  <tr
                    key={row.id}
                    className="cursor-pointer hover:bg-stone-50"
                    onClick={() => void openDetail(row.id)}
                  >
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-stone-900 truncate">{row.shop_name}</span>
                        {status(row)}
                      </div>
                      <div className="text-xs text-stone-500 truncate">{row.email}</div>
                    </td>
                    <td className="py-2.5 pr-4 text-stone-700 truncate">{row.owner_name}</td>
                    <td className="py-2.5 pr-4 text-stone-600 whitespace-nowrap">
                      {formatDateTime(row.created_at, lang)}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{row.products}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{row.sales_count}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums font-medium">{formatMAD(row.gmv, lang)}</td>
                    <td className="py-2.5 pr-4 text-stone-600 whitespace-nowrap">
                      {row.last_sale_at ? formatDateTime(row.last_sale_at, lang) : t.admin.common.never}
                    </td>
                    <td className="py-2.5 text-right">
                      <Button size="sm" variant="outline" onClick={() => void openDetail(row.id)}>
                        {t.admin.tenants.detail}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected) || Boolean(detailError)}
        onClose={() => {
          setSelected(null);
          setDetailError(null);
        }}
        title={t.admin.tenants.detail}
      >
        {detailError && <div className="text-sm text-red-700">{detailError}</div>}
        {selected && (
          <div className="space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <Store className="h-4 w-4 text-[#0F5132]" />
                <h4 className="text-base font-semibold text-stone-900">{selected.shop_name}</h4>
              </div>
              <p className="mt-1 text-sm text-stone-600">
                {selected.owner_name} · {selected.email}
                {selected.phone ? ` · ${selected.phone}` : ''}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.created}
                </div>
                <div className="mt-1 text-sm text-stone-800">{formatDateTime(selected.created_at, lang)}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.lastSale}
                </div>
                <div className="mt-1 text-sm text-stone-800">
                  {selected.last_sale_at ? formatDateTime(selected.last_sale_at, lang) : t.admin.common.never}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.products}
                </div>
                <div className="mt-1 text-lg font-bold tabular-nums text-stone-900">{selected.products}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.customers}
                </div>
                <div className="mt-1 text-lg font-bold tabular-nums text-stone-900">{selected.customers}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.sales}
                </div>
                <div className="mt-1 text-lg font-bold tabular-nums text-stone-900">{selected.sales_count}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.sales30d}
                </div>
                <div className="mt-1 text-lg font-bold tabular-nums text-stone-900">{selected.sales_30d}</div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.gmv}
                </div>
                <div className="mt-1 text-lg font-bold tabular-nums text-stone-900">
                  {formatMAD(selected.gmv, lang)}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                  {t.admin.tenants.credit}
                </div>
                <div
                  className={
                    selected.outstanding_credit > 0
                      ? 'mt-1 text-lg font-bold tabular-nums text-red-700'
                      : 'mt-1 text-lg font-bold tabular-nums text-stone-900'
                  }
                >
                  {formatMAD(selected.outstanding_credit, lang)}
                </div>
              </div>
            </div>

            {selected.slug && (
              <a
                href={`/c/${selected.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F5132] hover:underline"
              >
                <ExternalLink className="h-4 w-4" />
                {t.admin.tenants.catalog}
              </a>
            )}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}
