import React, { useId } from 'react';
import { formatStock, cn, stockBreakdown } from '../lib/utils.ts';
import type { Language } from '../shared/types.ts';

/**
 * A cute little box that fills up with the loose pieces of the current box.
 * fraction: 0 = empty, 1 = full (exact multiple of the box size).
 */
export function BoxStockSvg({
  fraction,
  size = 22,
  tone = 'normal',
}: {
  fraction: number;
  size?: number;
  tone?: 'normal' | 'low' | 'out';
}) {
  const rawId = useId();
  const clipId = `bx${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const frac = Math.max(0, Math.min(1, fraction));
  const fill = tone === 'out' ? '#DC2626' : tone === 'low' ? '#D97706' : '#0F5132';

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <defs>
        <clipPath id={clipId}>
          <rect x="5.5" y="12" width="21" height="14.5" rx="2.5" />
        </clipPath>
      </defs>
      {/* open lid flaps */}
      <path
        d="M5.5 12 L9 5.5 L16 8.8 L23 5.5 L26.5 12"
        fill="#E7E5E4"
        stroke="#A8A29E"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* box body */}
      <rect x="5.5" y="12" width="21" height="14.5" rx="2.5" fill="#FAFAF9" />
      {/* fill = loose pieces of the current box */}
      <g clipPath={`url(#${clipId})`}>
        <rect
          x="5.5"
          y={12 + 14.5 * (1 - frac)}
          width="21"
          height={14.5 * frac}
          fill={fill}
          opacity="0.85"
        />
      </g>
      {/* center tape + outline on top */}
      <line x1="16" y1="12" x2="16" y2="26.5" stroke="#A8A29E" strokeWidth="1" opacity="0.45" />
      <rect
        x="5.5"
        y="12"
        width="21"
        height="14.5"
        rx="2.5"
        fill="none"
        stroke="#A8A29E"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/**
 * Stock display: box SVG (how full the current box is) + numbers,
 * e.g. "19 cartons + 50 pièces".
 */
export function StockBadge({
  stockPieces,
  piecesPerCarton,
  lang,
  tone = 'normal',
  showTotal = false,
  iconSize = 22,
  className,
}: {
  stockPieces: number;
  piecesPerCarton: number | null;
  lang: Language;
  tone?: 'normal' | 'low' | 'out';
  showTotal?: boolean;
  iconSize?: number;
  className?: string;
}) {
  const { fraction, piecesPerCarton: ppc } = stockBreakdown(stockPieces, piecesPerCarton);
  const text = formatStock(stockPieces, piecesPerCarton, lang);
  const toneClass = tone === 'out' ? 'text-red-700' : tone === 'low' ? 'text-amber-700' : 'text-stone-700';

  return (
    <span
      className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', toneClass, className)}
      title={`${stockPieces} ${lang === 'ar' ? 'قطعة' : 'pièce(s)'}`}
    >
      {ppc != null && <BoxStockSvg fraction={fraction} tone={tone} size={iconSize} />}
      <span className="font-medium tabular-nums">{text}</span>
      {showTotal && <span className="text-xs font-normal text-stone-400 tabular-nums">= {stockPieces}</span>}
    </span>
  );
}
