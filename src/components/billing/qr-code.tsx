'use client';

import { useMemo } from 'react';
import QRCode from 'qrcode';

/**
 * KAZI-1650 — the payment QR (kazispace-ui plans-and-checkout, "The QR screen"): drawn from the text the server
 * gives, at least 200 px on a side, dark on white with a quiet zone of four modules, whatever the theme.
 * Drawn as SVG rectangles, not markup from a string. Never offered for saving or sharing: it is for scanning here.
 */
const QUIET_ZONE = 4;

export function QrCode({
  value,
  label,
  size = 224,
  fallback = null,
}: {
  value: string;
  label: string;
  size?: number;
  /** Shown when the text cannot be encoded, so the screen never has a blank where the QR should be. */
  fallback?: React.ReactNode;
}) {
  const cells = useMemo(() => {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const n = qr.modules.size;
      const dark: Array<[number, number]> = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (qr.modules.get(r, c)) dark.push([r, c]);
        }
      }
      return { n, dark };
    } catch {
      return null;
    }
  }, [value]);

  if (!cells) return <>{fallback}</>;
  const total = cells.n + QUIET_ZONE * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      width={Math.max(size, 200)}
      height={Math.max(size, 200)}
      shapeRendering="crispEdges"
      className="select-none rounded-lg"
      data-testid="payment-qr"
      onContextMenu={(e) => e.preventDefault()}
    >
      <rect width={total} height={total} fill="#ffffff" />
      {cells.dark.map(([r, c]) => (
        <rect key={`${r}-${c}`} x={c + QUIET_ZONE} y={r + QUIET_ZONE} width={1} height={1} fill="#000000" />
      ))}
    </svg>
  );
}
