import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Language } from '../shared/types.ts';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Convert a dirham amount (number or numeric string) to integer centimes. */
export function toCents(value: number | string): number {
  return Math.round(Number(value) * 100);
}

export function formatMAD(amount: number | string, lang: Language = 'fr'): string {
  const num = Number(amount || 0);
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'fr-MA' : 'fr-MA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return lang === 'ar' ? `${formatted} د.م` : `${formatted} DH`;
}

export function formatDateTime(dateStr: string, lang: Language = 'fr'): string {
  if (!dateStr) return '—';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : 'fr-MA', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(dateStr));
}

export function formatDateOnly(dateStr: string, lang: Language = 'fr'): string {
  if (!dateStr) return '—';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-MA' : 'fr-MA', {
    dateStyle: 'medium',
  }).format(new Date(dateStr));
}

/**
 * Display a piece count as cartons + loose pieces (e.g. 108 pieces with
 * 100 pieces/carton → "1 carton(s) + 8 pièce(s)").
 */
export function formatStock(stockPieces: number, piecesPerCarton: number | null, lang: Language = 'fr'): string {
  const isAr = lang === 'ar';
  const unit = (n: number) => (isAr ? 'قطعة' : `pièce${n > 1 ? 's' : ''}`);
  const carton = (n: number) => (isAr ? 'كرتونة' : `carton${n > 1 ? 's' : ''}`);
  if (!piecesPerCarton || piecesPerCarton <= 1) {
    return `${stockPieces} ${unit(stockPieces)}`;
  }
  const cartons = Math.floor(stockPieces / piecesPerCarton);
  const pieces = stockPieces % piecesPerCarton;
  if (cartons === 0) return `${pieces} ${unit(pieces)}`;
  if (pieces === 0) return `${cartons} ${carton(cartons)}`;
  return `${cartons} ${carton(cartons)} + ${pieces} ${unit(pieces)}`;
}

export interface StockBreakdown {
  /** Number of full boxes */
  boxes: number;
  /** Loose pieces in the current box (0 when exact) */
  remainder: number;
  /** How full the current box is, 0..1 (1 when an exact multiple) */
  fraction: number;
  piecesPerCarton: number | null;
}

/** Split a piece count into boxes + remainder for the box-SVG display. */
export function stockBreakdown(stockPieces: number, piecesPerCarton: number | null): StockBreakdown {
  const safe = Math.max(0, Math.floor(stockPieces));
  const ppc = piecesPerCarton && piecesPerCarton > 0 ? Math.floor(piecesPerCarton) : null;
  if (!ppc) {
    return { boxes: 0, remainder: safe, fraction: safe > 0 ? 1 : 0, piecesPerCarton: null };
  }
  const boxes = Math.floor(safe / ppc);
  const remainder = safe % ppc;
  const fraction = safe === 0 ? 0 : remainder === 0 ? 1 : remainder / ppc;
  return { boxes, remainder, fraction, piecesPerCarton: ppc };
}

/**
 * Auto-calculated box price: prix pièce × pièces par boîte (rounded to centimes).
 * Returns null when not applicable.
 */
export function suggestCartonPrice(
  piecePrice: number | string,
  piecesPerCarton: number | null | undefined
): number | null {
  const price = Number(piecePrice);
  const ppc = Number(piecesPerCarton);
  if (!isFinite(price) || price < 0 || !isFinite(ppc) || ppc <= 0) return null;
  return Math.round(price * ppc * 100) / 100;
}
