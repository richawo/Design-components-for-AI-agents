import type {ComponentSource} from "../../lib/registry-types";
type SharedText=string|{parts:(string|{ref:string})[]};
export type StyleDelta={format:"dfa-style-delta-v3";slug:string;baseCodeSha256:string;codeEdits:{at:number;end:number;text:SharedText}[];promptSuffix:SharedText;visualStyle:Record<string,unknown>;styleCss:SharedText;sharedSha256:string|null};
export function sharedStyleText(material:Record<string,unknown>|null):Record<string,string>|null;
export function packStyleSource(base:ComponentSource,variant:ComponentSource&{codeEdits?:{at:number;end:number;text:string}[];styleCss:string},shared?:Record<string,string>|null):StyleDelta;
export function restoreStyleSource(base:ComponentSource,delta:StyleDelta,shared?:Record<string,string>|null):ComponentSource&{visualStyle:string;styleCss:string};
