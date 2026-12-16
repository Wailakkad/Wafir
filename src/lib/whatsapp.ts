import type { Language, Sale, SaleItem, Shop } from '../shared/types.ts';

/** Strip everything but digits, drop leading zeros and country prefixes. */
export function normalizeWaPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;

  // +212 / 00212 / 212
  if (digits.startsWith('00212')) digits = digits.slice(5);
  else if (digits.startsWith('212')) digits = digits.slice(3);
  // Moroccan local: 06... / 07...
  if (digits.startsWith('0')) digits = digits.slice(1);

  if (digits.length < 9 || digits.length > 12) return null;
  return digits;
}

export function buildWaLink(phone: string | null | undefined, text: string): string | null {
  const normalized = normalizeWaPhone(phone);
  if (!normalized) return null;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function openWaLink(phone: string | null | undefined, text: string): boolean {
  const link = buildWaLink(phone, text);
  if (!link) return false;
  window.open(link, '_blank', 'noopener,noreferrer');
  return true;
}

/** Replace {placeholders}; unknown placeholders are left untouched. */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match
  );
}

export const DEFAULT_TICKET_TEMPLATE = `Bonjour,
Voici le ticket de {boutique}.

N° {ticket} — {date}

{articles}

Total : {total} MAD
Payé : {paye} MAD
{reste_ligne}
Merci de votre confiance.`;

export const DEFAULT_REMINDER_TEMPLATE = `Bonjour {client},

Sauf erreur de notre part, votre solde chez {boutique} s'élève à {solde} MAD au {date}.

Merci de régulariser dès que possible.

Cordialement,
{boutique}`;

function formatAmount(value: number): string {
  return Number(value)
    .toFixed(2)
    .replace(/\.00$/, '');
}

export interface TicketSaleInput {
  shop: Shop;
  sale: Sale;
  items: SaleItem[];
  lang: Language;
  template?: string | null;
}

export function buildTicketMessage({ shop, sale, items, lang, template }: TicketSaleInput): string {
  const isAr = lang === 'ar';
  const total = Number(sale.total_amount);
  const received = Number(sale.amount_received);
  const remaining = Math.max(0, total - received);

  const articles = items
    .map((item) => {
      const unitLabel =
        item.selling_unit === 'carton'
          ? isAr
            ? `كرتونة (${item.pieces_per_unit} قطعة)`
            : `carton (${item.pieces_per_unit} p)`
          : isAr
            ? 'قطعة'
            : 'pièce';
      return `• ${item.product_name} — ${item.quantity} ${unitLabel} × ${formatAmount(
        item.unit_price
      )} = ${formatAmount(item.line_total)} MAD`;
    })
    .join('\n');

  const vars: Record<string, string> = {
    boutique: shop.shop_name,
    ticket: sale.sale_number,
    date: new Date(sale.created_at).toLocaleString(isAr ? 'ar-MA' : 'fr-MA', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Africa/Casablanca',
    }),
    articles,
    total: formatAmount(total),
    paye: formatAmount(received),
    reste: formatAmount(remaining),
    reste_ligne: remaining > 0 ? `Reste sur le compte : ${formatAmount(remaining)} MAD` : '',
    client: sale.customer_name || (isAr ? 'زبون عابر' : 'Client comptoir'),
  };

  const tpl = template?.trim() || DEFAULT_TICKET_TEMPLATE;
  const rendered = renderTemplate(tpl, vars);

  // Template without {articles} still needs the line items.
  return tpl.includes('{articles}') ? rendered : `${rendered}\n\n${articles}`;
}

export interface ReminderInput {
  shop: Shop;
  customerName: string;
  balance: number;
  lang: Language;
  template?: string | null;
}

export function buildReminderMessage({ shop, customerName, balance, lang, template }: ReminderInput): string {
  const isAr = lang === 'ar';
  const vars: Record<string, string> = {
    client: customerName,
    boutique: shop.shop_name,
    solde: formatAmount(balance),
    date: new Date().toLocaleDateString(isAr ? 'ar-MA' : 'fr-MA', {
      dateStyle: 'long',
      timeZone: 'Africa/Casablanca',
    }),
  };
  return renderTemplate(template?.trim() || DEFAULT_REMINDER_TEMPLATE, vars);
}

/** Readable public catalog URL for the shop. */
export function catalogUrl(shop: Shop): string | null {
  const slug = shop.slug?.trim();
  if (!slug) return null;
  return `${window.location.origin}/c/${slug}`;
}
