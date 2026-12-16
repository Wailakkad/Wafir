import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Search, ShoppingCart, Wallet } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { Button, Card, EmptyState, Input, Modal } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { cn, formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { Customer, Payment, Sale } from '../../shared/types.ts';

interface CustomerDetailResponse {
  customer: Customer;
  balance: number;
  sales: Sale[];
  payments: Payment[];
  statement: Array<{
    at: string;
    type: 'sale' | 'payment';
    label: string;
    amount: number;
    balance_after: number;
  }>;
}

export function CustomersListPage() {
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const load = async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = q.trim() ? `?search=${encodeURIComponent(q.trim())}` : '';
      const res = await apiRequest<{ customers: Customer[] }>(`/api/customers${qs}`);
      setCustomers(res.customers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createCustomer = async () => {
    if (newName.trim().length < 2) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await apiRequest<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), phone: newPhone.trim() || null }),
      });
      setCustomers((prev) => [...prev, res.customer]);
      setCreateOpen(false);
      setNewName('');
      setNewPhone('');
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setCreating(false);
    }
  };

  const openPay = (c: Customer) => {
    setPayTarget(c);
    setPayAmount('');
    setPayNote('');
    setPayError(null);
  };

  const recordListPayment = async () => {
    if (!payTarget) return;
    setPaying(true);
    setPayError(null);
    try {
      await apiRequest(`/api/customers/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          note: payNote.trim(),
          idempotency_key:
            typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `pay-${Date.now()}`,
        }),
      });
      setPayTarget(null);
      await load(search);
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setPaying(false);
    }
  };

  const payMax = payTarget?.balance ?? 0;
  const payNewBalance = Math.max(0, payMax - (Number(payAmount) || 0));
  const payValid = !!payAmount && Number(payAmount) > 0 && Number(payAmount) <= payMax;

  return (
    <AppShell
      title={isAr ? 'الزبناء والكريدي' : 'Clients & Crédit'}
      actions={
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          {isAr ? 'زبون جديد' : 'Nouveau client'}
        </Button>
      }
    >
      <div className="mb-4 relative max-w-md">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            void load(e.target.value);
          }}
          placeholder={isAr ? 'ابحث بالاسم أو الهاتف...' : 'Chercher par nom ou téléphone...'}
          className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
        />
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
      ) : customers.length === 0 ? (
        <EmptyState
          title={isAr ? 'لا يوجد زبناء' : 'Aucun client'}
          description={
            isAr
              ? 'سجّل زبناءك لمتابعة الكريدي الخاص بهم.'
              : 'Enregistrez vos clients pour suivre leur crédit.'
          }
          action={<Button onClick={() => setCreateOpen(true)}>{isAr ? 'زبون جديد' : 'Nouveau client'}</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 border-b border-stone-200">
                <tr className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <th className="px-4 py-3 text-start">{isAr ? 'الزبون' : 'Client'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'الهاتف' : 'Téléphone'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'الرصيد (كريدي)' : 'Solde (crédit)'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-stone-50">
                    <td className="px-4 py-3">
                      <Link
                        to={`/app/customers/${c.id}`}
                        className="font-medium text-[#0F5132] hover:underline"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-stone-600 tabular-nums">{c.phone || '—'}</td>
                    <td className="px-4 py-3 text-end">
                      <Link
                        to={`/app/customers/${c.id}`}
                        title={isAr ? 'عرض كل الحركات' : 'Voir toutes les opérations'}
                        className={cn(
                          'font-semibold tabular-nums hover:underline',
                          (c.balance ?? 0) > 0 ? 'text-red-700' : 'text-stone-500'
                        )}
                      >
                        {formatMAD(c.balance ?? 0, lang)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-end">
                      {(c.balance ?? 0) > 0 && (
                        <Button size="sm" variant="outline" onClick={() => openPay(c)}>
                          <Wallet className="h-3.5 w-3.5" />
                          {isAr ? 'تحصيل' : 'Encaisser'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={isAr ? 'زبون جديد' : 'Nouveau client'}>
        <div className="space-y-4">
          <Input
            label={isAr ? 'اسم الزبون' : 'Nom du client'}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ahmed Benali"
          />
          <Input
            label={isAr ? 'الهاتف (اختياري)' : 'Téléphone (optionnel)'}
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="0661234567"
          />
          {createError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{createError}</div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {isAr ? 'إلغاء' : 'Annuler'}
            </Button>
            <Button onClick={() => void createCustomer()} disabled={creating || newName.trim().length < 2}>
              {isAr ? 'حفظ' : 'Enregistrer'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Quick payment from the list */}
      <Modal
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        title={
          payTarget
            ? `${isAr ? 'تحصيل من' : 'Encaisser de'} ${payTarget.name}`
            : ''
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2 text-sm">
            <span className="text-stone-600">{isAr ? 'الكريدي الحالي' : 'Crédit actuel'}: </span>
            <span className="font-semibold tabular-nums text-red-700">{formatMAD(payMax, lang)}</span>
          </div>
          <Input
            label={isAr ? 'المبلغ المستلم (د.م)' : 'Montant reçu (DH)'}
            type="number"
            step="0.01"
            min="0.01"
            max={payMax}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder={payMax.toFixed(2)}
          />
          {payValid && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
              {isAr ? 'بعد الأداء يبقى' : 'Reste après paiement'}:{' '}
              <span className="font-semibold tabular-nums">{formatMAD(payNewBalance, lang)}</span>
            </div>
          )}
          <Input
            label={isAr ? 'ملاحظة (اختياري)' : 'Note (optionnel)'}
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
          />
          {payError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">{payError}</div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setPayTarget(null)}>
              {isAr ? 'إلغاء' : 'Annuler'}
            </Button>
            <Button onClick={() => void recordListPayment()} disabled={paying || !payValid}>
              {paying ? (isAr ? 'جاري الحفظ...' : 'Enregistrement...') : isAr ? 'تأكيد' : 'Enregistrer'}
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const [data, setData] = useState<CustomerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    try {
      const res = await apiRequest<CustomerDetailResponse>(`/api/customers/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const recordPayment = async () => {
    if (!id) return;
    setPaying(true);
    setPayError(null);
    try {
      await apiRequest(`/api/customers/${id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          note: payNote.trim(),
          idempotency_key:
            typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `pay-${Date.now()}`,
        }),
      });
      setPayOpen(false);
      setPayAmount('');
      setPayNote('');
      await load();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <AppShell title={isAr ? 'حساب الزبون' : 'Compte client'}>
      <div className="mb-4">
        <Link
          to="/app/customers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAr ? 'رجوع للزبناء' : 'Retour aux clients'}
        </Link>
      </div>

      {loading && <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
            <Card className="p-5 sm:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-stone-900">{data.customer.name}</h2>
                  <p className="text-sm text-stone-500 tabular-nums">{data.customer.phone || '—'}</p>
                </div>
                <div className="text-end">
                  <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                    {isAr ? 'الرصيد المستحق' : 'Solde dû'}
                  </div>
                  <div
                    className={cn(
                      'text-3xl font-bold tabular-nums',
                      data.balance > 0 ? 'text-red-700' : 'text-emerald-700'
                    )}
                  >
                    {formatMAD(data.balance, lang)}
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button onClick={() => setPayOpen(true)} disabled={data.balance <= 0}>
                  <Wallet className="h-4 w-4" />
                  {isAr ? 'تسجيل أداء' : 'Encaisser un paiement'}
                </Button>
                <Link to="/app/pos">
                  <Button variant="outline">
                    <ShoppingCart className="h-4 w-4" />
                    {isAr ? 'بيع لهذا الزبون' : 'Vendre à ce client'}
                  </Button>
                </Link>
              </div>
            </Card>

            <Card className="p-5">
              <div className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {isAr ? 'عدد المبيعات' : 'Ventes'}
              </div>
              <div className="mt-2 text-3xl font-bold tabular-nums text-stone-900">{data.sales.length}</div>
              <div className="mt-3 text-xs text-stone-500">
                {isAr ? 'إجمالي المقبوض' : 'Total encaissé'}:{' '}
                <span className="font-semibold tabular-nums">
                  {formatMAD(data.payments.reduce((s, p) => s + Number(p.amount), 0), lang)}
                </span>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Statement */}
            <Card className="p-5">
              <h3 className="text-sm font-bold text-stone-900">
                {isAr ? 'كشف الحساب' : 'Relevé de compte'}
              </h3>
              {data.statement.length === 0 ? (
                <p className="mt-3 text-sm text-stone-500">{isAr ? 'لا توجد حركات.' : 'Aucune opération.'}</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs font-medium text-stone-500 border-b border-stone-200">
                        <th className="py-2 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="py-2 text-start">{isAr ? 'العملية' : 'Opération'}</th>
                        <th className="py-2 text-end">{isAr ? 'المبلغ' : 'Montant'}</th>
                        <th className="py-2 text-end">{isAr ? 'الرصيد' : 'Solde'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {data.statement.map((row, i) => (
                        <tr key={`${row.at}-${i}`}>
                          <td className="py-2 text-xs text-stone-500 whitespace-nowrap">
                            {formatDateTime(row.at, lang)}
                          </td>
                          <td className="py-2">
                            <span className={cn('text-xs font-medium', row.type === 'sale' ? 'text-stone-800' : 'text-emerald-700')}>
                              {row.type === 'sale'
                                ? isAr
                                  ? `بيع ${row.label}`
                                  : `Vente ${row.label}`
                                : isAr
                                  ? 'أداء'
                                  : 'Paiement'}
                            </span>
                          </td>
                          <td
                            className={cn(
                              'py-2 text-end tabular-nums',
                              row.amount > 0 ? 'text-stone-800' : 'text-emerald-700'
                            )}
                          >
                            {row.amount > 0 ? '+' : ''}
                            {formatMAD(row.amount, lang)}
                          </td>
                          <td className="py-2 text-end tabular-nums font-medium">{formatMAD(row.balance_after, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Sales history */}
            <Card className="p-5">
              <h3 className="text-sm font-bold text-stone-900">{isAr ? 'سجل المبيعات' : 'Historique des ventes'}</h3>
              {data.sales.length === 0 ? (
                <p className="mt-3 text-sm text-stone-500">{isAr ? 'لا توجد مبيعات.' : 'Aucune vente.'}</p>
              ) : (
                <ul className="mt-3 divide-y divide-stone-100 max-h-[420px] overflow-y-auto">
                  {data.sales.map((s) => (
                    <li key={s.id}>
                      <Link
                        to={`/app/sales/${s.id}`}
                        className="flex items-center justify-between gap-3 py-2.5 hover:bg-stone-50 rounded px-1"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium tabular-nums text-stone-800">{s.sale_number}</div>
                          <div className="text-xs text-stone-500">{formatDateTime(s.created_at, lang)}</div>
                        </div>
                        <div className="text-end">
                          <div className="text-sm font-semibold tabular-nums">{formatMAD(s.total_amount, lang)}</div>
                          <div className="text-xs tabular-nums text-stone-500">
                            {isAr ? 'المقبوض' : 'Encaissé'}: {formatMAD(s.amount_received, lang)}
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Record payment modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={isAr ? 'تسجيل أداء' : 'Encaisser un paiement'}>
        <div className="space-y-4">
          <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2 text-sm">
            <span className="text-stone-600">{isAr ? 'الرصيد المستحق' : 'Solde dû'}: </span>
            <span className="font-semibold tabular-nums text-red-700">{formatMAD(data?.balance ?? 0, lang)}</span>
          </div>
          <Input
            label={isAr ? 'المبلغ (د.م)' : 'Montant (DH)'}
            type="number"
            step="0.01"
            min="0.01"
            max={data?.balance ?? 0}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            placeholder={(data?.balance ?? 0).toFixed(2)}
          />
          {payAmount && Number(payAmount) > 0 && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
              {isAr ? 'بعد الأداء يبقى' : 'Reste après paiement'}:{' '}
              <span className="font-semibold tabular-nums">
                {formatMAD(Math.max(0, (data?.balance ?? 0) - Number(payAmount)), lang)}
              </span>
            </div>
          )}
          <Input
            label={isAr ? 'ملاحظة (اختياري)' : 'Note (optionnel)'}
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
          />
          {payError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{payError}</div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              {isAr ? 'إلغاء' : 'Annuler'}
            </Button>
            <Button
              onClick={() => void recordPayment()}
              disabled={paying || !payAmount || Number(payAmount) <= 0}
            >
              {paying ? (isAr ? 'جاري الحفظ...' : 'Enregistrement...') : isAr ? 'تأكيد الأداء' : 'Enregistrer'}
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
