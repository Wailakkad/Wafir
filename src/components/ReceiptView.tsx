import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { formatDateTime, formatMAD, cn } from '../lib/utils.ts';
import { buildTicketMessage, normalizeWaPhone } from '../lib/whatsapp.ts';
import type { Language, Sale, SaleItem, Shop } from '../shared/types.ts';
import { Button } from './ui/Primitives.tsx';
import { WhatsAppSendButton } from './WhatsAppSend.tsx';

export function ReceiptView({
  shop,
  sale,
  items,
  lang,
}: {
  shop: Shop;
  sale: Sale;
  items: SaleItem[];
  lang: Language;
}) {
  const [format, setFormat] = useState<'thermal' | 'a4'>('thermal');
  const isAr = lang === 'ar';
  const remaining = Math.max(0, Number(sale.total_amount) - Number(sale.amount_received));
  const shopWaReady = Boolean(normalizeWaPhone(shop.whatsapp_number));
  const ticketText = buildTicketMessage({
    shop,
    sale,
    items,
    lang,
    template: shop.whatsapp_ticket_template,
  });

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setFormat('thermal')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
              format === 'thermal' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
            )}
          >
            {isAr ? 'وصل حراري 80 مم' : 'Ticket 80mm'}
          </button>
          <button
            type="button"
            onClick={() => setFormat('a4')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
              format === 'a4' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
            )}
          >
            {isAr ? 'تنسيق A4' : 'Format A4'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {shopWaReady ? (
            <WhatsAppSendButton
              phone={sale.customer_phone}
              text={ticketText}
              kind="ticket"
              saleId={sale.id}
              customerId={sale.customer_id}
              lang={lang}
            />
          ) : (
            <Link
              to="/app/settings"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-500 hover:bg-stone-50"
            >
              {isAr ? 'أدخل واتساب في الإعدادات' : 'WhatsApp à configurer'}
            </Link>
          )}
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            {isAr ? 'طباعة الوصل' : 'Imprimer / PDF'}
          </Button>
        </div>
      </div>

      <div
        className={cn(
          'mx-auto bg-white border border-stone-200 text-stone-900',
          format === 'thermal'
            ? 'print-thermal max-w-[340px] p-5 font-mono text-xs'
            : 'print-a4 max-w-3xl p-8 rounded-xl text-sm'
        )}
      >
        <div className="border-b border-dashed border-stone-300 pb-3 text-center">
          <h2 className={cn('font-bold tracking-tight', format === 'thermal' ? 'text-base' : 'text-xl')}>
            {shop.shop_name}
          </h2>
          <p className="mt-0.5 text-stone-600">{shop.owner_name}</p>
          <p className="text-stone-600 tabular-nums">
            {isAr ? 'الهاتف:' : 'Tél:'} {shop.phone}
          </p>
        </div>

        <div className="my-3 space-y-1 border-b border-dashed border-stone-300 pb-3">
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">{isAr ? 'رقم الوصل:' : 'N° Vente:'}</span>
            <span className="font-semibold tabular-nums">{sale.sale_number}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">{isAr ? 'التاريخ:' : 'Date:'}</span>
            <span className="tabular-nums">{formatDateTime(sale.created_at, lang)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">{isAr ? 'الزبون:' : 'Client:'}</span>
            <span className="font-medium">
              {sale.customer_name || (isAr ? 'زبون عابر' : 'Client comptoir')}
            </span>
          </div>
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-stone-300 text-stone-500">
              <th className="py-1.5 text-start font-medium">{isAr ? 'المنتج' : 'Article'}</th>
              <th className="py-1.5 text-end font-medium">{isAr ? 'الكمية' : 'Qté'}</th>
              <th className="py-1.5 text-end font-medium">{isAr ? 'الثمن' : 'P.U'}</th>
              <th className="py-1.5 text-end font-medium">{isAr ? 'المجموع' : 'Total'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="py-2 pe-2">
                  <div className="font-medium">{item.product_name}</div>
                  <div className="text-[11px] text-stone-500">
                    {item.selling_unit === 'carton'
                      ? `${isAr ? 'كرتونة' : 'Carton'} · ${item.pieces_per_unit} ${isAr ? 'قطعة' : 'pièce(s)'}`
                      : isAr
                        ? 'قطعة'
                        : 'Pièce'}
                  </div>
                </td>
                <td className="py-2 text-end tabular-nums">{item.quantity}</td>
                <td className="py-2 text-end tabular-nums">{Number(item.unit_price).toFixed(2)}</td>
                <td className="py-2 text-end font-medium tabular-nums">{Number(item.line_total).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 space-y-1.5 border-t border-dashed border-stone-300 pt-3">
          <div className="flex justify-between text-base font-bold border-t border-stone-200 pt-1.5">
            <span>{isAr ? 'الإجمالي:' : 'TOTAL:'}</span>
            <span className="tabular-nums">{formatMAD(sale.total_amount, lang)}</span>
          </div>
          <div className="flex justify-between text-emerald-800">
            <span>{isAr ? 'المقبوض:' : 'Encaissé:'}</span>
            <span className="tabular-nums">{formatMAD(sale.amount_received, lang)}</span>
          </div>
          {remaining > 0 && (
            <div className="flex justify-between font-semibold text-red-700">
              <span>{isAr ? 'الباقي في الحساب:' : 'Reste sur le compte:'}</span>
              <span className="tabular-nums">{formatMAD(remaining, lang)}</span>
            </div>
          )}
        </div>

        <div className="mt-4 border-t border-dashed border-stone-300 pt-3 text-center text-stone-500">
          <p>{isAr ? 'شكراً لثقتكم' : 'Merci pour votre confiance'}</p>
        </div>
      </div>
    </div>
  );
}
