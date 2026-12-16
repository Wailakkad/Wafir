import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { ReceiptView } from '../../components/ReceiptView.tsx';
import { Button, Card, EmptyState, Input, StatusText } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { Sale, SaleItem, Shop } from '../../shared/types.ts';

export function SalesListPage() {
  const { lang, session } = useAuth();
  const isAr = lang === 'ar';
  const [sales, setSales] = useState<Sale[]>([]);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const qs = params.toString();
      const res = await apiRequest<{ sales: Sale[] }>(`/api/sales${qs ? `?${qs}` : ''}`);
      setSales(res.sales);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell title={isAr ? 'المبيعات' : 'Ventes'}>
      <Card className="p-4 mb-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void load()}
              placeholder={isAr ? 'رقم البيع أو اسم الزبون...' : 'N° de vente ou client...'}
              className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
            />
          </div>
          <Input
            label={isAr ? 'من' : 'Du'}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Input label={isAr ? 'إلى' : 'Au'} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button onClick={() => void load()}>{isAr ? 'بحث' : 'Rechercher'}</Button>
        </div>
      </Card>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
        ) : sales.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={isAr ? 'لا توجد مبيعات' : 'Aucune vente'}
              description={isAr ? 'سجّل أول بيع من صفحة البيع الجديد.' : 'Enregistrez votre première vente depuis la page Nouvelle vente.'}
              action={
                <Link to="/app/pos">
                  <Button>{isAr ? 'بيع جديد' : 'Nouvelle vente'}</Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 border-b border-stone-200">
                <tr className="text-start text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <th className="px-4 py-3 text-start">{isAr ? 'رقم' : 'N°'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'الزبون' : 'Client'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'المجموع' : 'Total'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'المقبوض' : 'Encaissé'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'الباقي' : 'Reste'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {sales.map((s) => {
                  const remaining = Math.max(0, Number(s.total_amount) - Number(s.amount_received));
                  return (
                    <tr key={s.id} className="hover:bg-stone-50">
                      <td className="px-4 py-3">
                        <Link
                          to={`/app/sales/${s.id}`}
                          className="font-semibold text-[#0F5132] hover:underline tabular-nums"
                        >
                          {s.sale_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                        {formatDateTime(s.created_at, lang)}
                      </td>
                      <td className="px-4 py-3 text-stone-800">
                        {s.customer_name || (isAr ? 'زبون عابر' : 'Comptoir')}
                      </td>
                      <td className="px-4 py-3 text-end font-semibold tabular-nums">
                        {formatMAD(s.total_amount, lang)}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums text-stone-600">
                        {formatMAD(s.amount_received, lang)}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums">
                        {remaining > 0 ? (
                          <span className="font-semibold text-red-700">{formatMAD(remaining, lang)}</span>
                        ) : (
                          <StatusText tone="success">{isAr ? 'مخلصة' : 'Payée'}</StatusText>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {session?.shop && <p className="mt-3 text-xs text-stone-400">{session.shop.shop_name}</p>}
    </AppShell>
  );
}

export function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { lang, session } = useAuth();
  const isAr = lang === 'ar';
  const [sale, setSale] = useState<Sale | null>(null);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const res = await apiRequest<{ sale: Sale; items: SaleItem[] }>(`/api/sales/${id}`);
        setSale(res.sale);
        setItems(res.items);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const shop = session?.shop as Shop | null;

  return (
    <AppShell title={isAr ? 'تفاصيل البيع' : 'Détail de la vente'}>
      <div className="mb-4">
        <Link
          to="/app/sales"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAr ? 'رجوع للمبيعات' : 'Retour aux ventes'}
        </Link>
      </div>

      {loading && <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {sale && shop && <ReceiptView shop={shop} sale={sale} items={items} lang={lang} />}
    </AppShell>
  );
}
