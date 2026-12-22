/** How a card frames a recording: zoom, and shift in percent of the card. See scripts/build-card-focus.mjs. */
export type CardFocus = {
  s: number;
  x: number;
  y: number;
  /** The recording sits on a near-black stage that the card replaces with a lit one. */
  lift?: boolean;
};

/** Fits a known box (left, top, right, bottom in percent of the recording) into a card, never past the picture's edge. */
export function frameFocus([left, top, right, bottom]: readonly number[]): CardFocus {
  const s = Math.max(1, Math.min(1.8, 86 / Math.max(1, right - left), 86 / Math.max(1, bottom - top)));
  const room = (s - 1) * 50, shift = (from: number, to: number) => Number(Math.max(-room, Math.min(room, (50 - (from + to) / 2) * s)).toFixed(1));
  return { s: Number(s.toFixed(3)), x: shift(left, right), y: shift(top, bottom) };
}

/** Asks for a picture as large as the zoom will show it. */
export function focusedSizes(sizes: string, zoom: number): string {
  if (zoom <= 1.05) return sizes;
  return sizes
    .split(/,(?![^(]*\))/)
    .map((part) => part.trim().replace(/^(\([^)]*\)\s+)?(.+)$/, (_, condition = "", length) => `${condition}calc((${length}) * ${zoom.toFixed(2)})`))
    .join(", ");
}

/** The transform that brings the interface forward. Restyled media keeps its own edges in view. */
export function focusTransform({ s, x, y }: CardFocus, contain = false): string | undefined {
  if (s <= 1.01 && Math.abs(x) < 1 && Math.abs(y) < 1) return undefined;
  const room = ((s - 1) / 2) * 100;
  const hold = (v: number) => (contain ? Math.max(-room, Math.min(room, v)) : v);
  return `translate(${hold(x)}%, ${hold(y)}%) scale(${s})`;
}
