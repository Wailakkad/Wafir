import React, { useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell.tsx';
import { Button, Card, Input, Select, Textarea } from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import {
  DEFAULT_REMINDER_TEMPLATE,
  DEFAULT_TICKET_TEMPLATE,
  catalogUrl,
  normalizeWaPhone,
} from '../../lib/whatsapp.ts';
import type { Language, Shop } from '../../shared/types.ts';

interface SettingsResponse {
  shop: Shop;
  email: string;
}

export function SettingsPage() {
  const { lang, setLang, refreshSession } = useAuth();
  const isAr = lang === 'ar';

  const [shop, setShop] = useState<Shop | null>(null);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [shopForm, setShopForm] = useState({ shop_name: '', owner_name: '', phone: '', default_language: 'fr' as Language });
  const [savingShop, setSavingShop] = useState(false);

  const [emailForm, setEmailForm] = useState({ email: '', password: '' });
  const [savingEmail, setSavingEmail] = useState(false);

  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [savingPw, setSavingPw] = useState(false);

  const [waForm, setWaForm] = useState({
    whatsapp_number: '',
    whatsapp_ticket_template: '',
    reminder_template: '',
    slug: '',
  });
  const [savingWa, setSavingWa] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<SettingsResponse>('/api/settings');
        setShop(res.shop);
        setEmail(res.email);
        setShopForm({
          shop_name: res.shop.shop_name,
          owner_name: res.shop.owner_name,
          phone: res.shop.phone,
          default_language: res.shop.default_language,
        });
        setEmailForm({ email: res.email, password: '' });
        setWaForm({
          whatsapp_number: res.shop.whatsapp_number ?? '',
          whatsapp_ticket_template: res.shop.whatsapp_ticket_template ?? '',
          reminder_template: res.shop.reminder_template ?? '',
          slug: res.shop.slug ?? '',
        });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erreur de chargement.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const flash = (msg: string) => {
    setSaved(msg);
    setTimeout(() => setSaved(null), 3000);
  };

  const saveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShop(true);
    setError(null);
    try {
      const res = await apiRequest<{ shop: Shop }>('/api/settings/shop', {
        method: 'PUT',
        body: JSON.stringify(shopForm),
      });
      setShop(res.shop);
      setLang(res.shop.default_language);
      await refreshSession();
      flash(isAr ? 'تم حفظ الإعدادات' : 'Paramètres enregistrés');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSavingShop(false);
    }
  };

  const saveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmail(true);
    setError(null);
    try {
      const res = await apiRequest<{ email: string }>('/api/settings/email', {
        method: 'POST',
        body: JSON.stringify(emailForm),
      });
      setEmail(res.email);
      setEmailForm({ email: res.email, password: '' });
      flash(isAr ? 'تم تغيير البريد' : 'Email modifié');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSavingEmail(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    setError(null);
    try {
      await apiRequest('/api/settings/password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ current_password: '', new_password: '' });
      flash(isAr ? 'تم تغيير كلمة المرور' : 'Mot de passe modifié');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSavingPw(false);
    }
  };

  const saveWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    setError(null);
    try {
      const res = await apiRequest<{ shop: Shop }>('/api/settings/whatsapp', {
        method: 'POST',
        body: JSON.stringify({
          whatsapp_number: waForm.whatsapp_number.trim() || null,
          whatsapp_ticket_template: waForm.whatsapp_ticket_template.trim() || null,
          reminder_template: waForm.reminder_template.trim() || null,
          slug: waForm.slug.trim() ? waForm.slug.trim().toLowerCase() : null,
        }),
      });
      setShop(res.shop);
      setWaForm({
        whatsapp_number: res.shop.whatsapp_number ?? '',
        whatsapp_ticket_template: res.shop.whatsapp_ticket_template ?? '',
        reminder_template: res.shop.reminder_template ?? '',
        slug: res.shop.slug ?? '',
      });
      await refreshSession();
      flash(isAr ? 'تم حفظ إعدادات واتساب' : 'Paramètres WhatsApp enregistrés');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSavingWa(false);
    }
  };

  const copyCatalogLink = async () => {
    if (!shop) return;
    const url = catalogUrl(shop);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(isAr ? 'رابط الكتالوغ' : 'Lien du catalogue', url);
    }
  };

  return (
    <AppShell title={isAr ? 'الإعدادات' : 'Paramètres'}>
      {loading && <p className="text-sm text-stone-500">{isAr ? 'جاري التحميل...' : 'Chargement...'}</p>}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {saved && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {saved}
        </div>
      )}

      {!loading && shop && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start max-w-4xl">
          <Card className="p-6">
            <h2 className="text-sm font-bold text-stone-900 mb-4">
              {isAr ? 'معلومات المحل' : 'Informations du magasin'}
            </h2>
            <form onSubmit={saveShop} className="space-y-4">
              <Input
                label={isAr ? 'اسم المحل' : 'Nom du magasin'}
                value={shopForm.shop_name}
                onChange={(e) => setShopForm((f) => ({ ...f, shop_name: e.target.value }))}
                required
              />
              <Input
                label={isAr ? 'اسم المالك' : 'Nom du propriétaire'}
                value={shopForm.owner_name}
                onChange={(e) => setShopForm((f) => ({ ...f, owner_name: e.target.value }))}
                required
              />
              <Input
                label={isAr ? 'الهاتف' : 'Téléphone'}
                value={shopForm.phone}
                onChange={(e) => setShopForm((f) => ({ ...f, phone: e.target.value }))}
                required
              />
              <Select
                label={isAr ? 'لغة الواجهة' : "Langue de l'interface"}
                value={shopForm.default_language}
                onChange={(e) => setShopForm((f) => ({ ...f, default_language: e.target.value as Language }))}
              >
                <option value="fr">Français</option>
                <option value="ar">العربية (RTL)</option>
              </Select>
              <div className="flex justify-end">
                <Button type="submit" disabled={savingShop}>
                  {savingShop ? (isAr ? 'جاري الحفظ...' : 'Enregistrement...') : isAr ? 'حفظ' : 'Enregistrer'}
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-6">
            <Card className="p-6">
              <h2 className="text-sm font-bold text-stone-900 mb-4">
                {isAr ? 'تغيير كلمة المرور' : 'Changer le mot de passe'}
              </h2>
              <form onSubmit={savePassword} className="space-y-4">
                <Input
                  label={isAr ? 'كلمة المرور الحالية' : 'Mot de passe actuel'}
                  type="password"
                  value={pwForm.current_password}
                  onChange={(e) => setPwForm((f) => ({ ...f, current_password: e.target.value }))}
                  required
                />
                <Input
                  label={isAr ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}
                  type="password"
                  minLength={8}
                  value={pwForm.new_password}
                  onChange={(e) => setPwForm((f) => ({ ...f, new_password: e.target.value }))}
                  required
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={savingPw}>
                    {isAr ? 'تحديث' : 'Mettre à jour'}
                  </Button>
                </div>
              </form>
            </Card>

            <Card className="p-6">
              <h2 className="text-sm font-bold text-stone-900 mb-4">
                {isAr ? 'تغيير البريد الإلكتروني' : "Changer l'email"}
              </h2>
              <form onSubmit={saveEmail} className="space-y-4">
                <Input
                  label={isAr ? 'البريد الإلكتروني' : 'Email'}
                  type="email"
                  value={emailForm.email}
                  onChange={(e) => setEmailForm((f) => ({ ...f, email: e.target.value }))}
                  required
                />
                <Input
                  label={isAr ? 'كلمة المرور للتأكيد' : 'Mot de passe pour confirmer'}
                  type="password"
                  value={emailForm.password}
                  onChange={(e) => setEmailForm((f) => ({ ...f, password: e.target.value }))}
                  required
                />
              <div className="flex justify-end">
                <Button type="submit" disabled={savingEmail}>
                  {isAr ? 'تحديث' : 'Mettre à jour'}
                </Button>
              </div>
            </form>
          </Card>
          </div>

          <Card className="p-6 lg:col-span-2">
            <h2 className="text-sm font-bold text-stone-900 mb-1">
              {isAr ? 'واتساب والكتالوغ' : 'WhatsApp & Catalogue'}
            </h2>
            <p className="text-xs text-stone-500 mb-4">
              {isAr
                ? 'أدخل رقم واتساب الخاص بك لإرسال الوصل والرسائل التذكيرية للزبناء.'
                : 'Renseignez votre numéro WhatsApp pour envoyer les tickets et les relances à vos clients.'}
            </p>

            <form onSubmit={saveWhatsapp} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Input
                  label={isAr ? 'رقم واتساب المحل' : 'Numéro WhatsApp du magasin'}
                  value={waForm.whatsapp_number}
                  onChange={(e) => setWaForm((f) => ({ ...f, whatsapp_number: e.target.value }))}
                  placeholder="0612345678"
                  error={
                    waForm.whatsapp_number.trim() && !normalizeWaPhone(waForm.whatsapp_number)
                      ? isAr
                        ? 'رقم غير صالح'
                        : 'Numéro invalide'
                      : undefined
                  }
                />
                <Input
                  label={isAr ? 'رابط الكتالوغ العام' : 'Lien du catalogue public'}
                  value={waForm.slug}
                  onChange={(e) =>
                    setWaForm((f) => ({
                      ...f,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                    }))
                  }
                  placeholder={isAr ? 'اسم-المحل' : 'nom-magasin'}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <code className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs text-stone-700 break-all">
                  {waForm.slug ? `${window.location.origin}/c/${waForm.slug}` : '—'}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyCatalogLink()}
                  disabled={!shop?.slug}
                >
                  {copied ? (isAr ? 'تم النسخ ✓' : 'Copié ✓') : isAr ? 'نسخ الرابط' : 'Copier le lien'}
                </Button>
                <span className="text-xs text-stone-500">
                  {isAr
                    ? 'شارك هذا الرابط مع زبناءك ليطّلعوا على منتجاتك.'
                    : "Partagez ce lien avec vos clients pour qu'ils voient vos produits."}
                </span>
              </div>

              <Textarea
                label={isAr ? 'قالب رسالة الوصل' : 'Modèle du message de ticket'}
                value={waForm.whatsapp_ticket_template}
                onChange={(e) => setWaForm((f) => ({ ...f, whatsapp_ticket_template: e.target.value }))}
                placeholder={DEFAULT_TICKET_TEMPLATE}
              />
              <p className="text-xs text-stone-500 -mt-2">
                {isAr ? 'المتغيرات: ' : 'Variables : '}
                <code className="text-stone-700">
                  {'{boutique} {ticket} {date} {articles} {total} {paye} {reste} {client}'}
                </code>
              </p>

              <Textarea
                label={isAr ? 'قالب رسالة التذكير بالكريدي' : 'Modèle de relance de crédit'}
                value={waForm.reminder_template}
                onChange={(e) => setWaForm((f) => ({ ...f, reminder_template: e.target.value }))}
                placeholder={DEFAULT_REMINDER_TEMPLATE}
              />
              <p className="text-xs text-stone-500 -mt-2">
                {isAr ? 'المتغيرات: ' : 'Variables : '}
                <code className="text-stone-700">{'{client} {solde} {boutique} {date}'}</code>
              </p>

              <div className="flex justify-end">
                <Button type="submit" disabled={savingWa}>
                  {savingWa ? (isAr ? 'جاري الحفظ...' : 'Enregistrement...') : isAr ? 'حفظ' : 'Enregistrer'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
