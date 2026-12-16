import React, { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button, Input, Modal } from './ui/Primitives.tsx';
import { apiRequest } from '../lib/api.ts';
import { buildWaLink, normalizeWaPhone } from '../lib/whatsapp.ts';
import type { Language } from '../shared/types.ts';

/**
 * Opens WhatsApp with a pre-filled message (free, no API).
 * If the phone is missing/invalid, asks for it first.
 * Logs the send server-side so reminders can show "last reminder".
 */
export function WhatsAppSendButton({
  phone,
  text,
  kind,
  customerId = null,
  saleId = null,
  lang,
  label,
  variant = 'outline',
  size = 'md',
  className,
  onSent,
}: {
  phone?: string | null;
  text: string;
  kind: 'ticket' | 'reminder';
  customerId?: string | null;
  saleId?: string | null;
  lang: Language;
  label?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onSent?: () => void;
}) {
  const isAr = lang === 'ar';
  const [asking, setAsking] = useState(false);
  const [manualPhone, setManualPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const defaultLabel = isAr ? 'واتساب' : 'WhatsApp';

  const fire = async (target: string) => {
    const link = buildWaLink(target, text);
    if (!link) {
      setPhoneError(isAr ? 'رقم غير صالح' : 'Numéro invalide.');
      setAsking(true);
      return;
    }
    window.open(link, '_blank', 'noopener,noreferrer');
    setAsking(false);
    setPhoneError(null);
    try {
      await apiRequest('/api/messages/log', {
        method: 'POST',
        body: JSON.stringify({ kind, phone: target, customer_id: customerId, sale_id: saleId }),
      });
    } catch {
      /* logging is best-effort */
    }
    onSent?.();
  };

  const handleSend = () => {
    if (normalizeWaPhone(phone)) {
      void fire(phone!);
      return;
    }
    setManualPhone(phone ?? '');
    setPhoneError(null);
    setAsking(true);
  };

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeWaPhone(manualPhone);
    if (!normalized) {
      setPhoneError(isAr ? 'رقم غير صالح' : 'Numéro invalide.');
      return;
    }
    void fire(manualPhone);
  };

  return (
    <>
      <Button variant={variant} size={size} className={className} onClick={handleSend}>
        <MessageCircle className="h-4 w-4" />
        {label ?? defaultLabel}
      </Button>

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title={isAr ? 'رقم واتساب' : 'Numéro WhatsApp'}
        maxWidth="max-w-md"
      >
        <form onSubmit={submitManual} className="space-y-4">
          <p className="text-sm text-stone-600">
            {isAr
              ? 'أدخل رقم الزبون (مثال: 0612345678 أو 212612345678).'
              : 'Entrez le numéro du client (ex : 0612345678 ou 212612345678).'}
          </p>
          <Input
            label={isAr ? 'الرقم' : 'Numéro'}
            value={manualPhone}
            onChange={(e) => setManualPhone(e.target.value)}
            placeholder="0612345678"
            error={phoneError ?? undefined}
            autoFocus
          />
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setAsking(false)}>
              {isAr ? 'إلغاء' : 'Annuler'}
            </Button>
            <Button type="submit">{isAr ? 'فتح واتساب' : 'Ouvrir WhatsApp'}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
