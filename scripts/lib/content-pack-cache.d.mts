import type {PackedContent} from "./content-pack.mjs";
export interface ContentPackReceipt {
  version:1;
  inputSha256:string;
  codecIdentity:string;
  packedSha256:string;
}
type PackResult<T>={packed:T;receipt:ContentPackReceipt;reused:boolean};
/** An encoder that answers with a promise gets a promise back, unless the cache already had the answer. */
export function packCachedContent<T = PackedContent>(content:unknown,options?:{
  previous?:unknown;
  receipt?:Partial<ContentPackReceipt>|null;
  codecIdentity?:string;
  encode?:(content:unknown)=>T;
}):[T] extends [never]?PackResult<T>:[T] extends [Promise<infer P>]?Promise<PackResult<P>>|PackResult<P>:PackResult<T>;
