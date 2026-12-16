import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, PackagePlus, SlidersHorizontal } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { StockBadge } from '../../components/StockBadge.tsx';
import { Button, Card, EmptyState, Input, Modal, StatusText } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { cn, formatDateTime, formatMAD } from '../../lib/utils.ts';
import type { Product, StockMovement } from '../../shared/types.ts';

type StockAction = 'restock' | 'correction';

export function StockPage() {
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [action, setAction] = useState<{ type: StockAction; product: Product } | null>(null);
  const [cartons, setCartons] = useState('');
  const [pieces, setPieces] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [stockRes, mvRes] = await Promise.all([
        apiRequest<{ products: Product[] }>('/api/stock'),
        apiRequest<{ movements: StockMovement[] }>('/api/stock/movements?limit=30'),
      ]);
      setProducts(stockRes.products);
      setMovements(mvRes.movements);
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

  const openAction = (type: StockAction, product: Product) => {
    setAction({ type, product });
    setCartons('');
    setPieces('');
    setNote('');
    setActionError(null);
  };

  const submitAction = async () => {
    if (!action) return;
    setSaving(true);
    setActionError(null);
    try {
      const isRestock = action.type === 'restock';
      const body = isRestock
        ? {
            product_id: action.product.id,
            cartons: Number(cartons) || 0,
            pieces: Number(pieces) || 0,
            note: note.trim(),
          }
        : {
            product_id: action.product.id,
            counted_cartons: Number(cartons) || 0,
            counted_pieces: Number(pieces) || 0,
            note: note.trim(),
          };
      await apiRequest(isRestock ? '/api/stock/restock' : '/api/stock/correction', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAction(null);
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const movementLabel = (m: StockMovement) => {
    switch (m.movement_type) {
      case 'initial':
        return isAr ? 'المخزون الأولي' : 'Stock initial';
      case 'restock':
        return isAr ? 'إدخال بضاعة' : 'Entrée de stock';
      case 'sale':
        return isAr ? 'بيع' : 'Vente';
      case 'correction':
        return isAr ? 'تصحيح' : 'Correction';
    }
  };

  return (
    <AppShell title={isAr ? 'المخزون' : 'Stock'}>
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
      ) : products.length === 0 ? (
        <EmptyState
          title={isAr ? 'لا توجد منتجات' : 'Aucun produit'}
          description={isAr ? 'أضف منتجاتك أولاً لتتمكن من متابعة المخزون.' : 'Ajoutez d\u2019abord vos produits pour suivre le stock.'}
          action={
            <Link to="/app/products/new">
              <Button>{isAr ? 'إضافة منتج' : 'Ajouter un produit'}</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <div className="xl:col-span-2 space-y-4">
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-stone-50 border-b border-stone-200">
                    <tr className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      <th className="px-4 py-3 text-start">{isAr ? 'المنتج' : 'Produit'}</th>
                      <th className="px-4 py-3 text-end">{isAr ? 'المخزون الحالي' : 'Stock actuel'}</th>
                      <th className="px-4 py-3 text-end">{isAr ? 'الثمن' : 'Valeur'}</th>
                      <th className="px-4 py-3 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {products.map((p) => {
                      const low = p.stock_pieces <= p.low_stock_threshold;
                      return (
                        <tr key={p.id} className="hover:bg-stone-50">
                          <td className="px-4 py-3">
                            <div className="font-medium text-stone-900">{p.name}</div>
                            <div className="text-xs text-stone-500 tabular-nums">
                              {formatMAD(p.piece_price, lang)}
                              {p.carton_price != null && p.pieces_per_carton && (
                                <> · {formatMAD(p.carton_price, lang)}/{isAr ? 'كرتونة' : 'ctn'}</>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-end">
                            <StockBadge
                              stockPieces={p.stock_pieces}
                              piecesPerCarton={p.pieces_per_carton}
                              lang={lang}
                              tone={p.stock_pieces <= 0 ? 'out' : low ? 'low' : 'normal'}
                              showTotal
                              className="font-semibold"
                            />
                            {low && <StatusText tone="warning">{isAr ? 'نقص' : 'Stock bas'}</StatusText>}
                          </td>
                          <td className="px-4 py-3 text-end tabular-nums text-stone-600">
                            {formatMAD((p.stock_pieces * p.piece_price), lang)}
                          </td>
                          <td className="px-4 py-3 text-end">
                            <div className="flex justify-end gap-2">
                              <Button size="sm" variant="outline" onClick={() => openAction('restock', p)}>
                                <PackagePlus className="h-3.5 w-3.5" />
                                {isAr ? 'إدخال' : 'Entrée'}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => openAction('correction', p)}>
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                {isAr ? 'تصحيح' : 'Corriger'}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Movement history */}
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-stone-500" />
              <h2 className="text-sm font-bold text-stone-900">{isAr ? 'سجل المخزون' : 'Historique du stock'}</h2>
            </div>
            {movements.length === 0 ? (
              <p className="mt-3 text-sm text-stone-500">{isAr ? 'لا توجد حركات بعد.' : 'Aucun mouvement pour le moment.'}</p>
            ) : (
              <ul className="mt-3 divide-y divide-stone-100 max-h-[520px] overflow-y-auto">
                {movements.map((m) => (
                  <li key={m.id} className="py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-stone-800 truncate">{m.product_name}</div>
                        <div className="text-xs text-stone-500">
                          {movementLabel(m)} · {formatDateTime(m.created_at, lang)}
                        </div>
                        {m.note && <div className="text-xs text-stone-400 truncate">{m.note}</div>}
                      </div>
                      <div className="text-end shrink-0">
                        <div
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            m.quantity_delta > 0 ? 'text-emerald-700' : m.quantity_delta < 0 ? 'text-red-700' : 'text-stone-500'
                          )}
                        >
                          {m.quantity_delta > 0 ? '+' : ''}
                          {m.quantity_delta}
                        </div>
                        <div className="text-[11px] text-stone-400 tabular-nums">
                          → {m.stock_after}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={
          action
            ? action.type === 'restock'
              ? `${isAr ? 'إدخال بضاعة' : 'Entrée de stock'} — ${action.product.name}`
              : `${isAr ? 'تصحيح المخزون' : 'Correction de stock'} — ${action.product.name}`
            : ''
        }
      >
        {action && (
          <div className="space-y-4">
            <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2 text-sm">
              <span className="text-stone-600">{isAr ? 'المخزون الحالي' : 'Stock actuel'}: </span>
              <StockBadge
                stockPieces={action.product.stock_pieces}
                piecesPerCarton={action.product.pieces_per_carton}
                lang={lang}
                tone={action.product.stock_pieces <= 0 ? 'out' : 'normal'}
                showTotal
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                label={isAr ? 'كرتون' : 'Cartons'}
                type="number"
                min="0"
                value={cartons}
                onChange={(e) => setCartons(e.target.value)}
                disabled={!action.product.pieces_per_carton}
              />
              <Input
                label={isAr ? 'قطع' : 'Pièces'}
                type="number"
                min="0"
                value={pieces}
                onChange={(e) => setPieces(e.target.value)}
              />
            </div>
            {!action.product.pieces_per_carton && (
              <p className="text-xs text-stone-500">
                {isAr ? 'هذا المنتج لا يُباع بالكرتونة.' : 'Ce produit ne se vend pas en carton.'}
              </p>
            )}

            <Input
              label={isAr ? 'ملاحظة (اختياري)' : 'Note (optionnel)'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={action.type === 'restock' ? (isAr ? 'مثال: وصول شحنة' : 'Ex: réception fournisseur') : isAr ? 'مثال: جرد رف' : 'Ex: inventaire rayon'}
            />

            {actionError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{actionError}</div>
            )}

            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setAction(null)}>
                {isAr ? 'إلغاء' : 'Annuler'}
              </Button>
              <Button onClick={() => void submitAction()} disabled={saving}>
                {saving ? (isAr ? 'جاري الحفظ...' : 'Enregistrement...') : isAr ? 'تأكيد' : 'Confirmer'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
