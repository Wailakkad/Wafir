import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, PackagePlus, Plus, ShoppingCart } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { StockBadge } from '../../components/StockBadge.tsx';
import { Button, Card, EmptyState } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';
import { cn, formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { DashboardData } from '../../shared/types.ts';

export function DashboardPage() {
  const { lang } = useAuth();
  const t = useT(lang);
  const isAr = lang === 'ar';
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<DashboardData>('/api/dashboard');
        setData(res);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      }
    })();
  }, []);

  return (
    <AppShell
      title={t.dashboard.title}
      actions={
        <Button size="sm" onClick={() => navigate('/app/pos')}>
          <ShoppingCart className="h-4 w-4" />
          {t.dashboard.newSale}
        </Button>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {data && !data.hasProducts && (
        <div className="mb-6">
          <EmptyState
            title={t.dashboard.noProductsTitle}
            description={t.dashboard.noProductsDesc}
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button onClick={() => navigate('/app/products/new')}>
                  <PackagePlus className="h-4 w-4" />
                  {t.dashboard.addProduct}
                </Button>
                <Button variant="outline" onClick={() => navigate('/app/pos')}>
                  <ShoppingCart className="h-4 w-4" />
                  {t.dashboard.newSale}
                </Button>
              </div>
            }
          />
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-5">
              <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {t.dashboard.todaySales}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">
                {formatMAD(data.todaySalesTotal, lang)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {t.dashboard.todayCollected}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                {formatMAD(data.todayCollected, lang)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {t.dashboard.outstandingCredit}
              </div>
              <div
                className={cn(
                  'mt-2 text-2xl font-bold tabular-nums',
                  data.outstandingCredit > 0 ? 'text-red-700' : 'text-stone-900'
                )}
              >
                {formatMAD(data.outstandingCredit, lang)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {t.dashboard.salesCount}
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-stone-900">{data.salesCountToday}</div>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Low stock */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900">{t.dashboard.lowStock}</h2>
                <Link to="/app/stock" className="text-xs font-medium text-[#0F5132] hover:underline">
                  {isAr ? 'المخزون' : 'Stock'}
                </Link>
              </div>
              {data.lowStockProducts.length === 0 ? (
                <p className="mt-3 text-sm text-stone-500">{t.dashboard.lowStockNone}</p>
              ) : (
                <ul className="mt-3 divide-y divide-stone-100">
                  {data.lowStockProducts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span className="text-sm font-medium text-stone-800 truncate">{p.name}</span>
                      </div>
                      <StockBadge
                        stockPieces={p.stock_pieces}
                        piecesPerCarton={p.pieces_per_carton}
                        lang={lang}
                        tone="low"
                        iconSize={16}
                        className="text-xs"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Recent sales */}
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900">{t.dashboard.recentSales}</h2>
                <Link to="/app/sales" className="text-xs font-medium text-[#0F5132] hover:underline">
                  {isAr ? 'كل المبيعات' : 'Toutes les ventes'}
                </Link>
              </div>
              {data.recentSales.length === 0 ? (
                <p className="mt-3 text-sm text-stone-500">{t.dashboard.noSales}</p>
              ) : (
                <ul className="mt-3 divide-y divide-stone-100">
                  {data.recentSales.map((s) => (
                    <li key={s.id}>
                      <Link
                        to={`/app/sales/${s.id}`}
                        className="flex items-center justify-between gap-3 py-2.5 hover:bg-stone-50 rounded px-1"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-stone-800 truncate tabular-nums">
                            {s.sale_number}
                          </div>
                          <div className="text-xs text-stone-500 truncate">
                            {s.customer_name || t.common.walkIn} · {formatDateTime(s.created_at, lang)}
                          </div>
                        </div>
                        <span className="text-sm font-semibold tabular-nums whitespace-nowrap">
                          {formatMAD(s.total_amount, lang)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => navigate('/app/products/new')}>
              <Plus className="h-4 w-4" />
              {t.dashboard.addProduct}
            </Button>
          </div>
        </>
      )}
    </AppShell>
  );
}
