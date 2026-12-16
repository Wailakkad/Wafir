import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MessageCircle, Search, Store } from 'lucide-react';
import { Button, Card, EmptyState, StatusText } from '../components/ui/Primitives.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { formatMAD } from '../lib/utils.ts';
import { buildWaLink, normalizeWaPhone } from '../lib/whatsapp.ts';
import type { PublicCatalog } from '../shared/types.ts';

export function PublicCatalogPage() {
  const { slug } = useParams<{ slug: string }>();
  const [catalog, setCatalog] = useState<PublicCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('');

  useEffect(() => {
    if (!slug) return;
    void (async () => {
      try {
        const res = await apiRequest<PublicCatalog>(`/api/public/catalog/${encodeURIComponent(slug)}`);
        setCatalog(res);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Catalogue indisponible.');
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  const visible = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    return catalog.products.filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q)) &&
        (!activeCategory || p.category_id === activeCategory)
    );
  }, [catalog, search, activeCategory]);

  const contactLink = catalog
    ? buildWaLink(
        catalog.whatsapp_number ?? catalog.phone,
        `Bonjour ${catalog.shop_name}, je souhaite des informations sur vos produits.`
      )
    : null;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F7F5] flex items-center justify-center text-sm text-stone-500">
        Chargement...
      </div>
    );
  }

  if (error || !catalog) {
    return (
      <div className="min-h-screen bg-[#F7F7F5] flex items-center justify-center p-6">
        <Card className="p-8 max-w-md w-full text-center">
          <h1 className="text-lg font-bold text-stone-900">TijaraDesk</h1>
          <p className="mt-2 text-sm text-stone-600">{error ?? 'Catalogue introuvable.'}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F5132] text-white">
              <Store className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold truncate">{catalog.shop_name}</h1>
              <p className="text-xs text-stone-500 truncate">{catalog.owner_name}</p>
            </div>
          </div>
          {contactLink && (
            <a href={contactLink} target="_blank" rel="noopener noreferrer">
              <Button>
                <MessageCircle className="h-4 w-4" />
                Commander sur WhatsApp
              </Button>
            </a>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 lg:px-8 py-6">
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un produit..."
            className="w-full min-h-[44px] rounded-lg border border-stone-300 bg-white ps-9 pe-3.5 py-2 text-sm focus:border-[#0F5132] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20"
          />
        </div>

        {catalog.categories.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveCategory('')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                activeCategory === ''
                  ? 'bg-[#0F5132] text-white border-[#0F5132]'
                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
              }`}
            >
              Tout ({catalog.products.length})
            </button>
            {catalog.categories.map((c) => (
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
                {c.name} ({catalog.products.filter((p) => p.category_id === c.id).length})
              </button>
            ))}
          </div>
        )}

        {visible.length === 0 ? (
          <EmptyState
            title="Aucun produit"
            description="Ce catalogue ne contient pas encore de produits visibles."
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {visible.map((p) => (
              <Card key={p.id} className="overflow-hidden">
                <div className="aspect-square bg-stone-100 flex items-center justify-center overflow-hidden">
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-3xl text-stone-300">📦</span>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-sm font-semibold truncate">{p.name}</div>
                  {p.category_name && (
                    <div className="mt-0.5 text-[11px] text-stone-500 truncate">{p.category_name}</div>
                  )}
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0F5132] tabular-nums">
                      {formatMAD(p.piece_price, 'fr')}
                    </span>
                    {p.stock_pieces > 0 ? (
                      <StatusText tone="success">En stock</StatusText>
                    ) : (
                      <StatusText tone="danger">Épuisé</StatusText>
                    )}
                  </div>
                  {p.carton_price != null && p.pieces_per_carton != null && (
                    <div className="mt-1 text-[11px] text-stone-500 tabular-nums">
                      Carton {formatMAD(p.carton_price, 'fr')} · {p.pieces_per_carton} p
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}

        <footer className="mt-10 border-t border-stone-200 pt-5 text-center text-xs text-stone-500">
          {catalog.shop_name}
          {normalizeWaPhone(catalog.whatsapp_number ?? catalog.phone) ? ` · ${catalog.phone}` : ''}
        </footer>
      </main>
    </div>
  );
}
