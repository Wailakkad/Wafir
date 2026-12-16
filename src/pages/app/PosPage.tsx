import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Minus, Plus, Search, ShoppingCart, Trash2, UserPlus, X } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { Button, Card, EmptyState, Input, Modal } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n.ts';
import { cn, formatMAD, toCents } from '../../lib/utils.ts';
import { StockBadge } from '../../components/StockBadge.tsx';
import { WhatsAppSendButton } from '../../components/WhatsAppSend.tsx';
import { buildTicketMessage, normalizeWaPhone } from '../../lib/whatsapp.ts';
import type { Customer, Product, Sale, SaleItem, SellingUnit, Shop } from '../../shared/types.ts';

interface BasketLine {
  key: string;
  product: Product;
  unit: SellingUnit;
  quantity: number;
}

interface CheckoutResponse {
  sale: Sale;
  items: SaleItem[];
  customerBalance: number | null;
  deduplicated: boolean;
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function unitPriceCents(product: Product, unit: SellingUnit): number {
  return unit === 'carton' && product.carton_price != null ? toCents(product.carton_price) : toCents(product.piece_price);
}

function piecesPerUnit(product: Product, unit: SellingUnit): number {
  return unit === 'carton' && product.pieces_per_carton ? product.pieces_per_carton : 1;
}

function availableUnits(product: Product, unit: SellingUnit): number {
  const ppc = piecesPerUnit(product, unit);
  return Math.floor(product.stock_pieces / ppc);
}

export function PosPage() {
  const { lang, session, isOnline } = useAuth();
  const t = useT(lang);
  const isAr = lang === 'ar';
  const navigate = useNavigate();
  const shop: Shop | null = session?.shop ?? null;

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResponse | null>(null);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const idemKeyRef = useRef(newIdempotencyKey());

  useEffect(() => {
    void (async () => {
      try {
        const [prodRes, custRes] = await Promise.all([
          apiRequest<{ products: Product[] }>('/api/products'),
          apiRequest<{ customers: Customer[] }>('/api/customers'),
        ]);
        setProducts(prodRes.products);
        setCustomers(custRes.customers);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      }
    })();
  }, []);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q))
      .slice(0, 8);
  }, [customers, customerSearch]);

  const totalCents = useMemo(
    () => basket.reduce((sum, line) => sum + unitPriceCents(line.product, line.unit) * line.quantity, 0),
    [basket]
  );

  const balanceCents = customer ? toCents(customer.balance ?? 0) : 0;
  const walkIn = customer === null;
  const maxReceivableCents = walkIn ? totalCents : balanceCents + totalCents;

  useEffect(() => {
    // default: pay this sale in full
    setAmountReceived((totalCents / 100).toFixed(2));
  }, [totalCents]);

  const receivedCents = walkIn ? totalCents : Math.round(Number(amountReceived || 0) * 100);
  const projectedBalanceCents = walkIn ? 0 : balanceCents + totalCents - receivedCents;

  const addToBasket = (product: Product, unit: SellingUnit) => {
    setError(null);
    setResult(null);
    setBasket((prev) => {
      const key = `${product.id}:${unit}`;
      const existing = prev.find((l) => l.key === key);
      const currentQty = existing?.quantity ?? 0;
      if (currentQty + 1 > availableUnits(product, unit)) return prev;
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { key, product, unit, quantity: 1 }];
    });
  };

  const changeQty = (key: string, delta: number) => {
    setBasket((prev) =>
      prev
        .map((l) => {
          if (l.key !== key) return l;
          const next = l.quantity + delta;
          if (next <= 0) return l;
          if (next > availableUnits(l.product, l.unit)) return l;
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
  };

  const removeLine = (key: string) => setBasket((prev) => prev.filter((l) => l.key !== key));

  const createCustomer = async () => {
    if (newCustomerName.trim().length < 2) return;
    setCreatingCustomer(true);
    setError(null);
    try {
      const res = await apiRequest<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ name: newCustomerName.trim(), phone: newCustomerPhone.trim() || null }),
      });
      setCustomers((prev) => [...prev, res.customer]);
      setCustomer(res.customer);
      setNewCustomerOpen(false);
      setNewCustomerName('');
      setNewCustomerPhone('');
      setCustomerSearch('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setCreatingCustomer(false);
    }
  };

  const canSubmit =
    basket.length > 0 &&
    !submitting &&
    isOnline &&
    receivedCents >= 0 &&
    receivedCents <= maxReceivableCents &&
    (walkIn ? receivedCents === totalCents : true);

  const submitSale = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<CheckoutResponse>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customer?.id ?? null,
          items: basket.map((l) => ({ product_id: l.product.id, unit: l.unit, quantity: l.quantity })),
          amount_received: receivedCents / 100,
          idempotency_key: idemKeyRef.current,
        }),
      });
      idemKeyRef.current = newIdempotencyKey();
      setResult(res);
      setBasket([]);
      setSearch('');
      setProducts((prev) =>
        prev.map((p) => {
          const sold = res.items.filter((i) => i.product_id === p.id);
          if (sold.length === 0) return p;
          const deducted = sold.reduce((s, i) => s + i.pieces_deducted, 0);
          return { ...p, stock_pieces: p.stock_pieces - deducted };
        })
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors de la vente.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForNewSale = () => {
    setResult(null);
    setCustomer(null);
    setCustomerSearch('');
  };

  if (result) {
    return (
      <AppShell title={t.pos.title}>
        <div className="mx-auto max-w-lg">
          <Card className="p-8 text-center space-y-5">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <Check className="h-7 w-7 text-emerald-700" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-stone-900">{t.pos.saleCompletedTitle}</h2>
              <p className="mt-1 text-sm text-stone-600 tabular-nums">
                {result.sale.sale_number} · {formatMAD(result.sale.total_amount, lang)}
              </p>
            </div>
            <div className="space-y-1.5 rounded-lg bg-stone-50 border border-stone-200 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-stone-600">{t.pos.received}</span>
                <span className="font-semibold tabular-nums">{formatMAD(result.sale.amount_received, lang)}</span>
              </div>
              {result.customerBalance != null && (
                <div className="flex justify-between">
                  <span className="text-stone-600">{t.pos.balanceAfter}</span>
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      result.customerBalance > 0 ? 'text-red-700' : 'text-emerald-700'
                    )}
                  >
                    {formatMAD(result.customerBalance, lang)}
                  </span>
                </div>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button size="lg" onClick={resetForNewSale}>
                {t.pos.nextSale}
              </Button>
              {shop && normalizeWaPhone(shop.whatsapp_number) && (
                <WhatsAppSendButton
                  size="lg"
                  phone={result.sale.customer_phone ?? customer?.phone ?? null}
                  text={buildTicketMessage({
                    shop,
                    sale: result.sale,
                    items: result.items,
                    lang,
                    template: shop.whatsapp_ticket_template,
                  })}
                  kind="ticket"
                  saleId={result.sale.id}
                  customerId={result.sale.customer_id}
                  lang={lang}
                />
              )}
              <Button size="lg" variant="outline" onClick={() => navigate(`/app/sales/${result.sale.id}`)}>
                {t.pos.printReceipt}
              </Button>
            </div>
          </Card>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title={t.pos.title}>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* Product search + grid */}
        <div className="lg:col-span-3 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.pos.searchPlaceholder}
              className="w-full min-h-[46px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
            />
          </div>

          {filteredProducts.length === 0 ? (
            <EmptyState
              title={isAr ? 'لا توجد منتجات' : 'Aucun produit'}
              description={
                session?.shop
                  ? isAr
                    ? 'أضف منتجاتك من صفحة المنتجات.'
                    : 'Ajoutez vos produits depuis la page Produits.'
                  : ''
              }
              action={
                <Button onClick={() => navigate('/app/products')}>
                  {t.dashboard.addProduct}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredProducts.map((p) => {
                const pieceAvail = p.stock_pieces;
                const cartonAvail = p.pieces_per_carton ? Math.floor(p.stock_pieces / p.pieces_per_carton) : 0;
                return (
                  <Card key={p.id} className="p-3 flex flex-col gap-2">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt=""
                        className="h-20 w-full rounded-md object-cover bg-stone-100"
                      />
                    ) : (
                      <div className="h-12 flex items-center justify-center rounded-md bg-stone-100 text-stone-400">
                        <ShoppingCart className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-stone-900 truncate" title={p.name}>
                        {p.name}
                      </div>
                      <div className="text-xs text-stone-600 tabular-nums">
                        {formatMAD(p.piece_price, lang)}
                        {p.carton_price != null && p.pieces_per_carton && (
                          <span className="text-stone-400">
                            {' · '}
                            {formatMAD(p.carton_price, lang)}/{isAr ? 'كرتونة' : 'ctn'}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium">
                        {t.pos.stockLabel}:{' '}
                        <StockBadge
                          stockPieces={p.stock_pieces}
                          piecesPerCarton={p.pieces_per_carton}
                          lang={lang}
                          iconSize={15}
                          className="text-[11px]"
                          tone={
                            pieceAvail <= 0
                              ? 'out'
                              : pieceAvail <= p.low_stock_threshold
                                ? 'low'
                                : 'normal'
                          }
                        />
                      </div>
                    </div>
                    <div className="mt-auto flex gap-1.5">
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={pieceAvail <= 0}
                        onClick={() => addToBasket(p, 'piece')}
                      >
                        + {t.units.piece}
                      </Button>
                      {p.pieces_per_carton && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          disabled={cartonAvail <= 0}
                          onClick={() => addToBasket(p, 'carton')}
                        >
                          + {t.units.carton}
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Basket + checkout */}
        <div className="lg:col-span-2 space-y-4 lg:sticky lg:top-24">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">{t.pos.cart}</h2>
              {basket.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBasket([])}
                  className="text-xs text-stone-500 hover:text-red-700 cursor-pointer"
                >
                  {isAr ? 'إفراغ' : 'Vider'}
                </button>
              )}
            </div>

            {basket.length === 0 ? (
              <p className="py-6 text-center text-sm text-stone-500">{t.pos.emptyCart}</p>
            ) : (
              <ul className="divide-y divide-stone-100 max-h-[320px] overflow-y-auto">
                {basket.map((line) => {
                  const price = unitPriceCents(line.product, line.unit) / 100;
                  const avail = availableUnits(line.product, line.unit);
                  return (
                    <li key={line.key} className="py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-stone-900 truncate">{line.product.name}</div>
                          <div className="text-xs text-stone-500 tabular-nums">
                            {formatMAD(price, lang)} × {line.unit === 'carton' ? t.units.carton : t.units.piece}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.key)}
                          className="rounded p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                          aria-label="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-lg border border-stone-200">
                          <button
                            type="button"
                            onClick={() => changeQty(line.key, -1)}
                            className="rounded-s-lg px-2.5 py-1.5 text-stone-600 hover:bg-stone-100 cursor-pointer"
                            aria-label="Decrease"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[2.5rem] text-center text-sm font-semibold tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQty(line.key, 1)}
                            disabled={line.quantity >= avail}
                            className="rounded-e-lg px-2.5 py-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                            aria-label="Increase"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">
                          {formatMAD((price * line.quantity), lang)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Customer selector */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900">{t.pos.customer}</h2>
              <button
                type="button"
                onClick={() => setNewCustomerOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5132] hover:underline cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t.pos.newCustomer}
              </button>
            </div>

            {customer ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 border border-stone-200 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-stone-900 truncate">{customer.name}</div>
                  <div className="text-xs text-stone-500">
                    {t.pos.previousBalance}: <span className="tabular-nums">{formatMAD(customer.balance ?? 0, lang)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustomer(null);
                    setCustomerSearch('');
                  }}
                  className="rounded p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                  aria-label="Clear customer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <input
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث عن زبون أو اتركه عابراً' : 'Chercher un client (laisser vide = passager)'}
                  className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
                />
                {filteredCustomers.length > 0 && (
                  <ul className="absolute z-20 mt-1 w-full rounded-lg border border-stone-200 bg-white shadow-lg max-h-52 overflow-y-auto">
                    {filteredCustomers.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomer(c);
                            setCustomerSearch('');
                          }}
                          className="flex w-full items-center justify-between px-3 py-2 text-sm text-start hover:bg-stone-50 cursor-pointer"
                        >
                          <span className="font-medium text-stone-800">{c.name}</span>
                          <span
                            className={cn(
                              'tabular-nums text-xs',
                              (c.balance ?? 0) > 0 ? 'text-red-700' : 'text-stone-400'
                            )}
                          >
                            {formatMAD(c.balance ?? 0, lang)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1.5 text-[11px] text-stone-500">
                  {walkIn ? t.common.walkIn : ''}
                </p>
              </div>
            )}
          </Card>

          {/* Totals + payment */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-stone-600">{t.pos.total}</span>
              <span className="text-xl font-bold tabular-nums text-stone-900">
                {formatMAD(totalCents / 100, lang)}
              </span>
            </div>

            {!walkIn && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-600">{t.pos.previousBalance}</span>
                <span className="tabular-nums text-stone-800">{formatMAD(balanceCents / 100, lang)}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-stone-800">{t.pos.received}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={walkIn ? (totalCents / 100).toFixed(2) : amountReceived}
                readOnly={walkIn}
                onChange={(e) => setAmountReceived(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-base font-semibold tabular-nums text-stone-900 focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 read-only:bg-stone-50"
              />
              {!walkIn && receivedCents !== totalCents && receivedCents <= maxReceivableCents && (
                <p className="text-xs text-amber-700">
                  {isAr ? 'باقي بالكريدي' : 'Suite en crédit'}:{' '}
                  <span className="tabular-nums">{formatMAD(Math.max(0, totalCents - receivedCents) / 100, lang)}</span>
                </p>
              )}
              {receivedCents > maxReceivableCents && (
                <p className="text-xs text-red-700">
                  {isAr
                    ? `الحد الأقصى ${formatMAD(maxReceivableCents / 100, lang)}`
                    : `Maximum possible : ${formatMAD(maxReceivableCents / 100, lang)}`}
                </p>
              )}
            </div>

            {!walkIn && (
              <div className="flex items-center justify-between text-sm border-t border-stone-100 pt-2.5">
                <span className="text-stone-600">{t.pos.balanceAfter}</span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    projectedBalanceCents > 0 ? 'text-red-700' : 'text-emerald-700'
                  )}
                >
                  {formatMAD(Math.max(0, projectedBalanceCents) / 100, lang)}
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
            )}

            <Button
              size="lg"
              className="w-full"
              disabled={!canSubmit}
              onClick={() => void submitSale()}
            >
              {submitting ? (isAr ? 'جاري التسجيل...' : 'Enregistrement...') : t.pos.completeSale}
            </Button>
            {!isOnline && (
              <p className="text-center text-xs text-amber-700">{t.common.offlineNotice}</p>
            )}
          </Card>
        </div>
      </div>

      {/* New customer modal */}
      <Modal open={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} title={t.pos.newCustomer}>
        <div className="space-y-4">
          <Input
            label={isAr ? 'اسم الزبون' : 'Nom du client'}
            value={newCustomerName}
            onChange={(e) => setNewCustomerName(e.target.value)}
            placeholder="Ahmed Benali"
          />
          <Input
            label={isAr ? 'الهاتف (اختياري)' : 'Téléphone (optionnel)'}
            value={newCustomerPhone}
            onChange={(e) => setNewCustomerPhone(e.target.value)}
            placeholder="0661234567"
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setNewCustomerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button onClick={() => void createCustomer()} disabled={creatingCustomer || newCustomerName.trim().length < 2}>
              {t.common.save}
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
