/** The colour that reads on a pane of this luminance, or null when the authored one already does. */
export function readable(color: number[], tone: string, ground: number, plain: number[]): number[] | null;
/** With the solid colour of a faded variable: the percentage of it that reads. */
export function readable(color: number[], tone: string, ground: number, plain: number[], solid: number[] | undefined): number[] | number | null;
export type Inks = { vars: Record<string, { value: string; where?: string[] }>; rules: [string, string, string | null][]; text: Record<string, [string, string]> };
type Read = { rules: { sel: string; media: string | null; prop: string; raw: string; firm: boolean; color: number[] | null; container: boolean | string }[]; vars: Record<string, { color: number[]; inline?: boolean; where?: string[] }>; painted: string[] };
/** Declarations that make one theme's text read on its panes. */
export function inksFor(input: { inks: Read; code: string; tone: string; ground: number; islands?: number[][]; marks?: { color: number[]; ground: number }[] }): Inks;
