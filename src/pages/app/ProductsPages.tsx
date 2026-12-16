import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Search, RefreshCw } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import { Button, Card, EmptyState, Input, Modal, Select, StatusText, Textarea } from '../../components/ui/Primitives.tsx';
import { StockBadge } from '../../components/StockBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { cn, formatMAD, stockBreakdown, suggestCartonPrice } from '../../lib/utils.ts';
import type { Category, Product } from '../../shared/types.ts';

export function ProductsListPage() {
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filterCategory, setFilterCategory] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ categories: Category[] }>('/api/categories');
        setCategories(res.categories);
      } catch {
        /* optional */
      }
    })();
  }, []);

  const visible = products.filter((p) =>
    !filterCategory
      ? true
      : filterCategory === 'none'
        ? p.category_id == null
        : p.category_id === filterCategory
  );

  const load = async (archived: boolean, q: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (archived) params.set('include_archived', 'true');
      if (q.trim()) params.set('search', q.trim());
      const qs = params.toString();
      const res = await apiRequest<{ products: Product[] }>(`/api/products${qs ? `?${qs}` : ''}`);
      setProducts(res.products);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(includeArchived, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeArchived]);

  const toggleArchive = async () => {
    if (!archiveTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/products/${archiveTarget.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ is_archived: !archiveTarget.is_archived }),
      });
      setArchiveTarget(null);
      await load(includeArchived, search);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title={isAr ? 'المنتجات' : 'Produits'}
      actions={
        <Button size="sm" onClick={() => navigate('/app/products/new')}>
          <Plus className="h-4 w-4" />
          {isAr ? 'إضافة منتج' : 'Ajouter'}
        </Button>
      }
    >
      <div className="mb-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <div className="relative flex-1 w-full sm:max-w-md">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              void load(includeArchived, e.target.value);
            }}
            placeholder={isAr ? 'ابحث عن منتج...' : 'Chercher un produit...'}
            className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-stone-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-4 w-4 rounded border-stone-300 accent-[#0F5132]"
          />
          {isAr ? 'إظهار المؤرشف' : 'Afficher les archivés'}
        </label>
        {categories.length > 0 && (
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="min-h-[42px] rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
          >
            <option value="">{isAr ? 'كل الفئات' : 'Toutes catégories'}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="none">{isAr ? 'بلا فئة' : 'Sans catégorie'}</option>
          </select>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
      ) : visible.length === 0 ? (
        <EmptyState
          title={isAr ? 'لا توجد منتجات' : 'Aucun produit'}
          description={
            isAr
              ? 'سجّل منتجاتك بالثمن والمخزون للبدء.'
              : 'Enregistrez vos produits avec leur prix et leur stock initial.'
          }
          action={
            <Link to="/app/products/new">
              <Button>{isAr ? 'إضافة منتج' : 'Ajouter un produit'}</Button>
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 border-b border-stone-200">
                <tr className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <th className="px-4 py-3 text-start">{isAr ? 'المنتج' : 'Produit'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'ثمن القطعة' : 'Prix pièce'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'الكرتونة' : 'Carton'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'المخزون' : 'Stock'}</th>
                  <th className="px-4 py-3 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {visible.map((p) => (
                  <tr key={p.id} className={cn('hover:bg-stone-50', p.is_archived && 'opacity-60')}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {p.image_url ? (
                          <img src={p.image_url} alt="" className="h-9 w-9 rounded-md object-cover bg-stone-100" />
                        ) : (
                          <div className="h-9 w-9 rounded-md bg-stone-100" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-stone-900 truncate">{p.name}</div>
                          {p.is_archived && (
                            <StatusText tone="neutral">{isAr ? 'مؤرشف' : 'Archivé'}</StatusText>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">{formatMAD(p.piece_price, lang)}</td>
                    <td className="px-4 py-3 text-end tabular-nums">
                      {p.pieces_per_carton && p.carton_price != null
                        ? `${formatMAD(p.carton_price, lang)} · ${p.pieces_per_carton} ${isAr ? 'قطعة' : 'pç'}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <StockBadge
                        stockPieces={p.stock_pieces}
                        piecesPerCarton={p.pieces_per_carton}
                        lang={lang}
                        tone={p.stock_pieces <= 0 ? 'out' : p.stock_pieces <= p.low_stock_threshold ? 'low' : 'normal'}
                      />
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => navigate(`/app/products/${p.id}`)}>
                          <Pencil className="h-3.5 w-3.5" />
                          {isAr ? 'تعديل' : 'Modifier'}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(p)}>
                          {p.is_archived
                            ? isAr
                              ? 'استرجاع'
                              : 'Restaurer'
                            : isAr
                              ? 'أرشفة'
                              : 'Archiver'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        title={archiveTarget?.is_archived ? (isAr ? 'استرجاع المنتج' : 'Restaurer le produit') : (isAr ? 'أرشفة المنتج' : 'Archiver le produit')}
        maxWidth="max-w-md"
      >
        <p className="text-sm text-stone-600">
          {archiveTarget?.is_archived
            ? isAr
              ? `هل تريد استرجاع « ${archiveTarget.name} »؟`
              : `Restaurer « ${archiveTarget.name} » ?`
            : isAr
              ? `هل تريد أرشفة « ${archiveTarget?.name} »؟ لن يظهر في البيع الجديد.`
              : `Archiver « ${archiveTarget?.name} » ? Il n'apparaîtra plus en vente.`}
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="outline" onClick={() => setArchiveTarget(null)}>
            {isAr ? 'إلغاء' : 'Annuler'}
          </Button>
          <Button variant={archiveTarget?.is_archived ? 'primary' : 'danger'} onClick={() => void toggleArchive()} disabled={busy}>
            {isAr ? 'تأكيد' : 'Confirmer'}
          </Button>
        </div>
      </Modal>
    </AppShell>
  );
}

interface ProductFormValues {
  name: string;
  piece_price: string;
  use_cartons: boolean;
  pieces_per_carton: string;
  carton_price: string;
  low_stock_threshold: string;
  image_url: string;
  initial_pieces: string;
  category_id: string;
  description: string;
}

const emptyForm: ProductFormValues = {
  name: '',
  piece_price: '',
  use_cartons: false,
  pieces_per_carton: '',
  carton_price: '',
  low_stock_threshold: '0',
  image_url: '',
  initial_pieces: '',
  category_id: '',
  description: '',
};

/** "19,5 cartons" style hint from a piece count. */
function cartonsHint(pieces: number, ppc: number): string {
  return new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 }).format(pieces / ppc);
}

export function ProductFormPage({ mode }: { mode: 'new' | 'edit' }) {
  const { id } = useParams<{ id: string }>();
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const navigate = useNavigate();
  const [form, setForm] = useState<ProductFormValues>(emptyForm);
  const [loading, setLoading] = useState(mode === 'edit');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  /** True when the user manually overrode the auto box price (stop auto-filling). */
  const [cartonPriceEdited, setCartonPriceEdited] = useState(false);
  /** pieces_per_carton loaded from DB, to detect a reinterpretation of existing stock. */
  const [originalPpc, setOriginalPpc] = useState<number | null>(null);
  const [currentStock, setCurrentStock] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<{ categories: Category[] }>('/api/categories');
        setCategories(res.categories);
      } catch {
        /* categories are optional */
      }
    })();
  }, []);

  useEffect(() => {
    if (mode !== 'edit' || !id) return;
    void (async () => {
      try {
        const res = await apiRequest<{ products: Product[] }>('/api/products?include_archived=true');
        const p = res.products.find((x) => x.id === id);
        if (!p) {
          setError(isAr ? 'المنتج غير موجود' : 'Produit introuvable.');
          return;
        }
        const suggestion = suggestCartonPrice(p.piece_price, p.pieces_per_carton);
        setForm({
          name: p.name,
          piece_price: String(p.piece_price),
          use_cartons: p.pieces_per_carton != null,
          pieces_per_carton: p.pieces_per_carton != null ? String(p.pieces_per_carton) : '',
          carton_price: p.carton_price != null ? String(p.carton_price) : '',
          low_stock_threshold: String(p.low_stock_threshold),
          image_url: p.image_url ?? '',
          initial_pieces: '',
          category_id: p.category_id ?? '',
          description: p.description ?? '',
        });
        setOriginalPpc(p.pieces_per_carton);
        setCurrentStock(p.stock_pieces);
        // A stored price different from the suggestion means it was negotiated manually.
        setCartonPriceEdited(
          p.pieces_per_carton != null &&
            p.carton_price != null &&
            suggestion != null &&
            Math.abs(Number(p.carton_price) - suggestion) > 0.001
        );
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id]);

  const set = (key: keyof ProductFormValues, value: string | boolean) =>
    setForm((f) => ({ ...f, [key]: value }));

  /** Set a field and keep the auto box price in sync unless the user overrode it. */
  const setWithAutoPrice = (key: keyof ProductFormValues, value: string | boolean) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (!cartonPriceEdited && next.use_cartons) {
        const s = suggestCartonPrice(next.piece_price, Number(next.pieces_per_carton));
        if (s != null) next.carton_price = String(s);
      }
      return next;
    });
  };

  const suggestion = form.use_cartons ? suggestCartonPrice(form.piece_price, Number(form.pieces_per_carton)) : null;
  const ppcValue = form.use_cartons && form.pieces_per_carton ? Number(form.pieces_per_carton) : null;
  const ppcChanged = mode === 'edit' && originalPpc != null && ppcValue !== originalPpc;

  const onImageChange = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      set('image_url', res.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur lors de l'envoi de l'image.");
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        piece_price: Number(form.piece_price),
        low_stock_threshold: Number(form.low_stock_threshold) || 0,
        image_url: form.image_url || null,
        pieces_per_carton: form.use_cartons && form.pieces_per_carton ? Number(form.pieces_per_carton) : null,
        carton_price: form.use_cartons && form.carton_price ? Number(form.carton_price) : null,
        category_id: form.category_id || null,
        description: form.description.trim() || null,
      };
      if (mode === 'new') {
        payload.initial_pieces = Number(form.initial_pieces) || 0;
        await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(payload) });
      } else {
        await apiRequest(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      }
      navigate('/app/products');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title={mode === 'new' ? (isAr ? 'إضافة منتج' : 'Ajouter un produit') : (isAr ? 'تعديل المنتج' : 'Modifier le produit')}>
      <div className="mb-4">
        <Link
          to="/app/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAr ? 'رجوع للمنتجات' : 'Retour aux produits'}
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
      ) : (
        <Card className="p-6 max-w-2xl">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
          )}
          <form onSubmit={submit} className="space-y-4">
            <Input
              label={isAr ? 'اسم المنتج' : 'Nom du produit'}
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              required
              placeholder="Huile de table 5L"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'ثمن القطعة (د.م)' : 'Prix pièce (DH)'}
                type="number"
                step="0.01"
                min="0"
                value={form.piece_price}
                onChange={(e) => setWithAutoPrice('piece_price', e.target.value)}
                required
              />
              <Input
                label={isAr ? 'تنبيه نقص المخزون (قطع)' : 'Seuil stock bas (pièces)'}
                type="number"
                min="0"
                value={form.low_stock_threshold}
                onChange={(e) => set('low_stock_threshold', e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label={isAr ? 'الفئة' : 'Catégorie'}
                value={form.category_id}
                onChange={(e) => set('category_id', e.target.value)}
              >
                <option value="">{isAr ? 'بلا فئة' : 'Sans catégorie'}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <div />
            </div>

            <Textarea
              label={isAr ? 'الوصف (اختياري)' : 'Description (optionnel)'}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder={isAr ? 'وصف قصير يظهر في الكتالوغ...' : 'Description visible dans le catalogue...'}
            />

            <label className="flex items-center gap-2 text-sm font-medium text-stone-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.use_cartons}
                onChange={(e) => setWithAutoPrice('use_cartons', e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 accent-[#0F5132]"
              />
              {isAr ? 'يُباع أيضاً بالكرتونة' : 'Se vend aussi en carton'}
            </label>

            {form.use_cartons && (
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Input
                      label={isAr ? 'عدد القطع في الكرتونة' : 'Pièces par carton'}
                      type="number"
                      min="1"
                      value={form.pieces_per_carton}
                      onChange={(e) => setWithAutoPrice('pieces_per_carton', e.target.value)}
                      required
                    />
                    {ppcValue != null && mode === 'edit' && currentStock > 0 && (
                      <p className={cn('text-xs', ppcChanged ? 'text-amber-700 font-medium' : 'text-stone-500')}>
                        {ppcChanged
                          ? isAr
                            ? `تحذير: المخزون الحالي (${currentStock} قطعة) سيُعاد تفسيره كـ ${cartonsHint(currentStock, ppcValue)} كرتونة`
                            : `Attention : le stock existant (${currentStock} pièces) sera réinterprété : ${cartonsHint(currentStock, ppcValue)} cartons`
                          : isAr
                            ? `المخزون الحالي يعادل ${cartonsHint(currentStock, ppcValue)} كرتونة`
                            : `Stock actuel = ${cartonsHint(currentStock, ppcValue)} cartons`}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Input
                      label={isAr ? 'ثمن الكرتونة (د.م)' : 'Prix carton (DH)'}
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={form.carton_price}
                      onChange={(e) => {
                        set('carton_price', e.target.value);
                        setCartonPriceEdited(true);
                      }}
                      required
                    />
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-stone-500">
                        {suggestion != null
                          ? cartonPriceEdited
                            ? isAr
                              ? `مقترح: ${suggestion.toFixed(2)} د.م`
                              : `Suggéré : ${suggestion.toFixed(2)} DH`
                            : isAr
                              ? `محسوب: ${Number(form.pieces_per_carton || 0)} × ${Number(form.piece_price || 0).toFixed(2)} د.م`
                              : `Calculé : ${Number(form.pieces_per_carton || 0)} × ${Number(form.piece_price || 0).toFixed(2)} DH`
                          : ''}
                      </p>
                      {cartonPriceEdited && suggestion != null && (
                        <button
                          type="button"
                          onClick={() => {
                            setForm((f) => ({ ...f, carton_price: String(suggestion) }));
                            setCartonPriceEdited(false);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" />
                          {isAr ? 'إعادة الحساب' : 'Recalculer'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {mode === 'new' && (
              <div className="rounded-lg border border-stone-200 p-4 space-y-1">
                <Input
                  label={isAr ? 'المخزون الأولي (قطع)' : 'Stock initial (pièces)'}
                  type="number"
                  min="0"
                  value={form.initial_pieces}
                  onChange={(e) => set('initial_pieces', e.target.value)}
                />
                {ppcValue != null && form.initial_pieces !== '' && (
                  <p className="text-xs text-stone-500">
                    {isAr
                      ? `≈ ${cartonsHint(Number(form.initial_pieces) || 0, ppcValue)} كرتونة`
                      : `≈ ${cartonsHint(Number(form.initial_pieces) || 0, ppcValue)} cartons`}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-stone-800">{isAr ? 'صورة المنتج' : 'Image du produit'}</label>
              <div className="flex items-center gap-3">
                {form.image_url && (
                  <img src={form.image_url} alt="" className="h-14 w-14 rounded-lg object-cover border border-stone-200" />
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void onImageChange(e.target.files?.[0])}
                  className="text-xs text-stone-600 file:mr-3 file:rounded-lg file:border file:border-stone-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-stone-800"
                />
                {uploading && <span className="text-xs text-stone-500">{isAr ? 'جاري الرفع...' : 'Envoi...'}</span>}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" type="button" onClick={() => navigate('/app/products')}>
                {isAr ? 'إلغاء' : 'Annuler'}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? isAr
                    ? 'جاري الحفظ...'
                    : 'Enregistrement...'
                  : mode === 'new'
                    ? isAr
                      ? 'إضافة المنتج'
                      : 'Créer le produit'
                    : isAr
                      ? 'حفظ التعديلات'
                      : 'Enregistrer'}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </AppShell>
  );
}
