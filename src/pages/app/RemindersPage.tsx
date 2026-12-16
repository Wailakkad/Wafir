import React, { useEffect, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { Button, Card, EmptyState, Input, StatusText } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatDateTime, formatMAD } from '../../lib/utils.ts';
import {
  DEFAULT_REMINDER_TEMPLATE,
  buildReminderMessage,
  buildWaLink,
  normalizeWaPhone,
} from '../../lib/whatsapp.ts';
import type { Debtor, Shop } from '../../shared/types.ts';

export function RemindersPage() {
  const { lang, session } = useAuth();
  const isAr = lang === 'ar';
  const shop = session?.shop as Shop | null;

  const [debtors, setDebtors] = useState<Debtor[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<Debtor[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ debtors: Debtor[] }>('/api/reminders');
      setDebtors(res.debtors);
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

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const messageFor = (d: Debtor) =>
    buildReminderMessage({
      shop: shop!,
      customerName: d.name,
      balance: d.balance,
      lang,
      template: shop?.reminder_template,
    });

  const sendOne = async (d: Debtor): Promise<boolean> => {
    if (!shop) return false;
    const link = buildWaLink(d.phone, messageFor(d));
    if (!link) {
      flash(
        isAr
          ? `لا يوجد رقم واتساب صالح لـ ${d.name}`
          : `Numéro WhatsApp invalide pour ${d.name}`
      );
      return false;
    }
    window.open(link, '_blank', 'noopener,noreferrer');
    try {
      await apiRequest('/api/messages/log', {
        method: 'POST',
        body: JSON.stringify({ kind: 'reminder', phone: d.phone, customer_id: d.id }),
      });
      setDebtors((prev) =>
        prev.map((x) => (x.id === d.id ? { ...x, last_reminder_at: new Date().toISOString() } : x))
      );
    } catch {
      /* best effort */
    }
    return true;
  };

  const sendNext = async () => {
    const [next, ...rest] = queue;
    if (!next) {
      setQueue([]);
      return;
    }
    await sendOne(next);
    setQueue(rest);
  };

  const visible = debtors.filter(
    (d) =>
      !search.trim() ||
      d.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      (d.phone ?? '').includes(search.trim())
  );
  const sendableCount = visible.filter((d) => normalizeWaPhone(d.phone)).length;

  const startBulk = () => {
    const sendable = visible.filter((d) => normalizeWaPhone(d.phone));
    if (sendable.length === 0) {
      flash(isAr ? 'لا يوجد زبناء برقم واتساب' : 'Aucun client avec un numéro WhatsApp');
      return;
    }
    setQueue(sendable);
    void (async () => {
      const [first, ...rest] = sendable;
      await sendOne(first);
      setQueue(rest);
    })();
  };

  const templatePreview = shop
    ? buildReminderMessage({
        shop,
        customerName: isAr ? 'الزبون' : 'Client',
        balance: 250,
        lang,
        template: shop.reminder_template,
      })
    : DEFAULT_REMINDER_TEMPLATE;

  return (
    <AppShell title={isAr ? 'تذكير بالكريدي' : 'Relances crédit'}>
      {queue.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0F5132]/30 bg-[#0F5132]/5 px-4 py-3">
          <div className="text-sm text-stone-800">
            <span className="font-semibold">
              {isAr ? 'التالي:' : 'Prochain :'}</span>{' '}
            {queue[0].name} — {formatMAD(queue[0].balance, lang)}
            <span className="ms-2 text-stone-500">
              ({sendableCount - queue.length + 1}/{sendableCount})
            </span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void sendNext()}>
              <Send className="h-4 w-4" />
              {isAr ? 'التالي' : 'Suivant'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setQueue([])}>
              {isAr ? 'إنهاء' : 'Terminer'}
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      <Card className="p-4 mb-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className="space-y-3">
            <div className="relative">
              <Input
                label={isAr ? 'بحث عن زبون' : 'Rechercher un client'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'الاسم أو الرقم...' : 'Nom ou numéro...'}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void startBulk()} disabled={loading || visible.length === 0}>
                <MessageCircle className="h-4 w-4" />
                {isAr ? 'إرسال الكل' : 'Envoyer à tous'}
              </Button>
              <span className="text-xs text-stone-500">
                {isAr
                  ? 'يفتح واتساب مرة واحدة لكل زبون لتفادي الحظر.'
                  : "Ouvre WhatsApp un client à la fois pour éviter les blocages."}
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
              {isAr ? 'معاينة الرسالة' : 'Aperçu du message'}
            </div>
            <pre className="whitespace-pre-wrap text-xs text-stone-700 font-sans">{templatePreview}</pre>
            <p className="mt-2 text-[11px] text-stone-500">
              {isAr ? 'عدّل القالب من صفحة الإعدادات.' : 'Modifiez le modèle depuis Paramètres.'}
            </p>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={isAr ? 'لا يوجد كريدي مستحق' : 'Aucun crédit en cours'}
              description={
                isAr
                  ? 'كل الزبناء مخلصون. ستظهر هنا أسماء من عليهم مبلغ.'
                  : "Tous vos clients sont à jour. Les clients endettés apparaîtront ici."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 border-b border-stone-200">
                <tr className="text-start text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <th className="px-4 py-3 text-start">{isAr ? 'الزبون' : 'Client'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'الرقم' : 'Téléphone'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'الرصيد' : 'Solde dû'}</th>
                  <th className="px-4 py-3 text-start">{isAr ? 'آخر تذكير' : 'Dernière relance'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visible.map((d) => {
                  const hasWa = Boolean(normalizeWaPhone(d.phone));
                  return (
                    <tr key={d.id} className="hover:bg-stone-50">
                      <td className="px-4 py-3 font-medium text-stone-900">{d.name}</td>
                      <td className="px-4 py-3 text-stone-600 tabular-nums">{d.phone || '—'}</td>
                      <td className="px-4 py-3 text-end font-semibold text-red-700 tabular-nums">
                        {formatMAD(d.balance, lang)}
                      </td>
                      <td className="px-4 py-3 text-stone-600 whitespace-nowrap">
                        {d.last_reminder_at ? formatDateTime(d.last_reminder_at, lang) : '—'}
                      </td>
                      <td className="px-4 py-3 text-end">
                        {hasWa ? (
                          <Button size="sm" variant="outline" onClick={() => void sendOne(d)}>
                            <MessageCircle className="h-4 w-4" />
                            {isAr ? 'إرسال' : 'Envoyer'}
                          </Button>
                        ) : (
                          <StatusText tone="neutral">{isAr ? 'بدون رقم' : 'Pas de numéro'}</StatusText>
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
    </AppShell>
  );
}
