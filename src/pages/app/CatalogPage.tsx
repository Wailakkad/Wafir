import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Folder, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell.tsx';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  StatusText,
} from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatMAD } from '../../lib/utils.ts';
import type { Category, Product } from '../../shared/types.ts';

function useCatalogData() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCategories = async () => {
    const res = await apiRequest<{ categories: Category[] }>('/api/categories');
    setCategories(res.categories);
  };

  const loadProducts = async (opts: { search?: string; categoryId?: string } = {}) => {
    const params = new URLSearchParams();
    if (opts.search?.trim()) params.set('search', opts.search.trim());
    if (opts.categoryId) params.set('category_id', opts.categoryId);
    const qs = params.toString();
    const res = await apiRequest<{ products: Product[] }>(`/api/products${qs ? `?${qs}` : ''}`);
    setProducts(res.products);
  };

  const loadAll = async (opts: { search?: string; categoryId?: string } = {}) => {
    setLoading(true);
    setError(null);
    try {
      await Promise.all([loadCategories(), loadProducts(opts)]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  return { categories, products, loading, error, loadAll, loadCategories, setCategories, setProducts };
}

function CategoryManager({
  open,
  onClose,
  categories,
  onChanged,
  isAr,
}: {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  onChanged: () => void;
  isAr: boolean;
}) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);

  const reset = () => {
    setName('');
    setEditing(null);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await apiRequest(`/api/categories/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: name.trim() }),
        });
      } else {
        await apiRequest('/api/categories', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim() }),
        });
      }
      reset();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await apiRequest(`/api/categories/${toDelete.id}`, { method: 'DELETE' });
      setToDelete(null);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal open={open} onClose={onClose} title={isAr ? 'الفئات' : 'Catégories'}>
        <div className="space-y-4">
          <form onSubmit={submit} className="flex gap-2 items-end">
            <div className="flex-1">
              <Input
                label={editing ? (isAr ? 'تعديل الفئة' : 'Renommer') : isAr ? 'فئة جديدة' : 'Nouvelle catégorie'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isAr ? 'مثال: مشروبات' : 'Ex : Boissons'}
              />
            </div>
            <Button type="submit" disabled={busy || !name.trim()}>
              {editing ? (isAr ? 'حفظ' : 'Enregistrer') : <Plus className="h-4 w-4" />}
            </Button>
          </form>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
          )}

          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {categories.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-stone-500">
                {isAr ? 'لا توجد فئات بعد' : 'Aucune catégorie pour le moment'}
              </li>
            )}
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <span className="text-sm font-medium text-stone-800">{c.name}</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(c);
                      setName(c.name);
                    }}
                    className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800 cursor-pointer"
                    aria-label="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setToDelete(c)}
                    className="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        onConfirm={() => void remove()}
        title={isAr ? 'حذف الفئة' : 'Supprimer la catégorie'}
        message={
          isAr
            ? `سيتم حذف « ${toDelete?.name ?? ''} » وتصبح منتجاتها بلا فئة. هل أنت متأكد؟`
            : `« ${toDelete?.name ?? ''} » sera supprimée et ses produits deviendront sans catégorie. Continuer ?`
        }
        confirmLabel={isAr ? 'حذف' : 'Supprimer'}
        loading={busy}
      />
    </>
  );
}

export function CatalogPage() {
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const { categories, products, loading, error, loadAll } = useCatalogData();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('');
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = () => void loadAll();

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q)) &&
        (!activeCategory ||
          (activeCategory === 'none' ? p.category_id == null : p.category_id === activeCategory))
    );
  }, [products, search, activeCategory]);

  const countFor = (categoryId: string) =>
    products.filter((p) =>
      categoryId === 'none' ? p.category_id == null : p.category_id === categoryId
    ).length;

  return (
    <AppShell
      title={isAr ? 'الكتالوغ' : 'Catalogue'}
      actions={
        <Button size="sm" variant="outline" onClick={() => setManageOpen(true)}>
          <Folder className="h-4 w-4" />
          {isAr ? 'الفئات' : 'Catégories'}
        </Button>
      }
    >
      <Card className="p-4 mb-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث عن منتج...' : 'Rechercher un produit...'}
              className="w-full min-h-[42px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
            />
          </div>
          <Button variant="outline" onClick={() => refresh()}>
            {isAr ? 'بحث' : 'Rechercher'}
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
              activeCategory === ''
                ? 'bg-[#0F5132] text-white border-[#0F5132]'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {isAr ? 'الكل' : 'Tout'} ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveCategory(c.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                activeCategory === c.id
                  ? 'bg-[#0F5132] text-white border-[#0F5132]'
                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
              }`}
            >
              {c.name} ({countFor(c.id)})
            </button>
          ))}
          <button
            type="button"
            onClick={() => setActiveCategory('none')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
              activeCategory === 'none'
                ? 'bg-[#0F5132] text-white border-[#0F5132]'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            {isAr ? 'بلا فئة' : 'Sans catégorie'} ({countFor('none')})
          </button>
        </div>
      </Card>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>
      ) : visible.length === 0 ? (
        <EmptyState
          title={isAr ? 'لا توجد منتجات' : 'Aucun produit'}
          description={
            isAr ? 'أضف منتجاتك أو عدّل البحث والفئة.' : 'Ajoutez vos produits ou modifiez la recherche / la catégorie.'
          }
          action={
            <Link to="/app/products/new">
              <Button>
                <Plus className="h-4 w-4" />
                {isAr ? 'إضافة منتج' : 'Ajouter un produit'}
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {visible.map((p) => (
            <Link key={p.id} to={`/app/catalog/${p.id}`} className="group">
              <Card className="overflow-hidden h-full hover:shadow-md transition-shadow">
                <div className="aspect-square bg-stone-100 flex items-center justify-center overflow-hidden">
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <span className="text-3xl text-stone-300">📦</span>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-sm font-semibold text-stone-900 truncate">{p.name}</div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0F5132] tabular-nums">
                      {formatMAD(p.piece_price, lang)}
                    </span>
                    {p.stock_pieces <= p.low_stock_threshold ? (
                      <StatusText tone="danger">{p.stock_pieces}</StatusText>
                    ) : (
                      <span className="text-xs text-stone-500 tabular-nums">{p.stock_pieces}</span>
                    )}
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <CategoryManager
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        categories={categories}
        onChanged={refresh}
        isAr={isAr}
      />
    </AppShell>
  );
}

export function CatalogProductPage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useAuth();
  const isAr = lang === 'ar';
  const [product, setProduct] = useState<Product | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const res = await apiRequest<{ products: Product[] }>('/api/products?include_archived=true');
        const found = res.products.find((p) => p.id === id) ?? null;
        if (!found) {
          setError(isAr ? 'المنتج غير موجود' : 'Produit introuvable.');
        } else {
          setProduct(found);
          if (found.category_id) {
            const cats = await apiRequest<{ categories: Category[] }>('/api/categories');
            setCategory(cats.categories.find((c) => c.id === found.category_id) ?? null);
          }
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <AppShell title={isAr ? 'تفاصيل المنتج' : 'Détail du produit'}>
      <div className="mb-4">
        <Link
          to="/app/catalog"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAr ? 'رجوع للكتالوغ' : 'Retour au catalogue'}
        </Link>
      </div>

      {loading && <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {product && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start max-w-4xl">
          <Card className="overflow-hidden">
            <div className="aspect-square bg-stone-100 flex items-center justify-center">
              {product.image_url ? (
                <img src={product.image_url} alt={product.name} className="h-full w-full object-cover" />
              ) : (
                <span className="text-6xl text-stone-300">📦</span>
              )}
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <div>
              <h2 className="text-xl font-bold text-stone-900">{product.name}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
                  {category?.name ?? (isAr ? 'بلا فئة' : 'Sans catégorie')}
                </span>
                {product.is_archived && <StatusText tone="warning">{isAr ? 'مؤرشف' : 'Archivé'}</StatusText>}
              </div>
            </div>

            {product.description && (
              <p className="text-sm text-stone-600 whitespace-pre-wrap">{product.description}</p>
            )}

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-stone-50 p-3">
                <dt className="text-xs text-stone-500">{isAr ? 'ثمن القطعة' : 'Prix pièce'}</dt>
                <dd className="mt-0.5 text-lg font-bold text-[#0F5132] tabular-nums">
                  {formatMAD(product.piece_price, lang)}
                </dd>
              </div>
              <div className="rounded-lg bg-stone-50 p-3">
                <dt className="text-xs text-stone-500">{isAr ? 'المخزون' : 'Stock'}</dt>
                <dd className="mt-0.5 text-lg font-bold text-stone-900 tabular-nums">
                  {product.stock_pieces} {isAr ? 'قطعة' : 'pièce(s)'}
                </dd>
              </div>
              {product.pieces_per_carton != null && product.carton_price != null && (
                <>
                  <div className="rounded-lg bg-stone-50 p-3">
                    <dt className="text-xs text-stone-500">{isAr ? 'ثمن الكرتونة' : 'Prix carton'}</dt>
                    <dd className="mt-0.5 text-lg font-bold text-[#0F5132] tabular-nums">
                      {formatMAD(product.carton_price, lang)}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-3">
                    <dt className="text-xs text-stone-500">{isAr ? 'قطع/كرتونة' : 'Pièces/carton'}</dt>
                    <dd className="mt-0.5 text-lg font-bold text-stone-900 tabular-nums">
                      {product.pieces_per_carton}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            {product.stock_pieces <= product.low_stock_threshold && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {isAr ? 'تنبيه: المخزون منخفض' : 'Alerte : stock bas'}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Link to={`/app/products/${product.id}`}>
                <Button>
                  <Pencil className="h-4 w-4" />
                  {isAr ? 'تعديل' : 'Modifier'}
                </Button>
              </Link>
              <Link to="/app/stock">
                <Button variant="outline">{isAr ? 'إدارة المخزون' : 'Gérer le stock'}</Button>
              </Link>
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
