import type { VisualStyle } from "./visual-styles";

export type CardMediaSource = {
  thumb: string | null;
  srcSet?: string;
  video: { mp4: string; webm: string | null } | null;
  compact?: boolean;
};
/** A light edition of one recording, shown while the site is light. */
export type DaylightMedia = { thumb: string; mp4: string; /** A smaller take for the moving rows. */ conveyor?: string };
export type CardStylePosters = Partial<Record<VisualStyle, string>>;
export type RecordedStyleMedia = {
  thumb: string | null;
  video: CardMediaSource["video"];
  conveyorVideo?: CardMediaSource["video"];
};
/** Whether a component has its Glass film and poster. */
export const isRecorded = (styles: CardStylePreviews | undefined) => Boolean(styles?.glass);
export type CardStylePreviews = Partial<Record<VisualStyle, string | RecordedStyleMedia>>;

/** Select a matched poster and recording. Original media must not cover a styled card. */
export function cardStyleMedia(original: CardMediaSource, styles: CardStylePreviews | undefined, style: VisualStyle, day?: DaylightMedia): CardMediaSource {
  if (day) {
    const small = original.compact ? day.conveyor : undefined;
    return { thumb: day.thumb, srcSet: undefined, video: { mp4: small ?? day.mp4, webm: null }, compact: Boolean(small) };
  }
  const selected = style !== "original" && styles?.[style];
  if (!selected) return original;
  // A prefetched catalogue can contain the previous deployment's poster map.
  if (typeof selected === "string") return { thumb: selected, srcSet: undefined, video: null, compact: false };
  const compact = Boolean(original.compact && selected.conveyorVideo);
  return { thumb: selected.thumb, srcSet: undefined, video: compact ? selected.conveyorVideo! : selected.video, compact };
}
