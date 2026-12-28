export type ScreenPart = { needs: string[]; code: string };
export function screenParts(source?: string): Map<string, ScreenPart>;
export function embedScreenKit(text: string, parts?: Map<string, ScreenPart>): string | null;
export const KIT_FILE: string;
export function hasScreenKit(): boolean;
export const APP_KIT_FILE: string;
export const GAME_KIT_FILE: string;
