import type { PackedContent } from "./content-pack.mjs";
export type RegistryContentPacks = Record<string, PackedContent>;
export type RegistryPayloadReference = { offset: number; bytes: number; encoding: string; sha256: string; slugs: string[]; copies: number };
type Verification = { binaryBytes: number; binarySha256: string; payloads: RegistryPayloadReference[] };
export const REGISTRY_CONTENT_BINARY: string;
export function loadRegistryContentPacks(root: string): RegistryContentPacks;
export function prepareBinaryRegistryContent(source: string, packs: RegistryContentPacks, options?: { sourceMap?: object; file?: string }): Verification & { code: string; binary: Buffer; map: object | null; encodedBytesBefore: number; declarationBytesBefore: number };
export function assertBinaryRegistryContentCopy(source: string, binary: Uint8Array, packs: RegistryContentPacks, references: RegistryPayloadReference[]): Verification;
