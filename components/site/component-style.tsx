"use client";
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {SiteLink as Link} from "./site-link";
import {useSiteI18n} from "./site-i18n";
import {fetchProAccess} from "@/lib/pro-access-client";
import {VISUAL_STYLES,parseStyleChoice,shownStyle,type VisualStyle} from "@/lib/visual-styles";

type Access="checking"|"active"|"locked"|"error";
type StyleContext={/** What the reader picked, or null until they do. */choice:VisualStyle|null;/** The style of the component in scope. */visualStyle:VisualStyle;supported:boolean;access:Access;busy:boolean;upsell:boolean;choose:(style:VisualStyle)=>void;checkAccess:()=>void};
const Context=createContext<StyleContext>({choice:null,visualStyle:"original",supported:true,access:"checking",busy:false,upsell:false,choose:()=>{},checkAccess:()=>{}});
export const useComponentStyle=()=>useContext(Context);
const PREFERENCE="dfa-component-style-v2";
/** v1 was written without being asked, so only a paid style in it was ever a choice. */
const EARLIER="dfa-component-style-v1";
function savedChoice(){const saved=parseStyleChoice(localStorage.getItem(PREFERENCE));if(saved)return saved;const earlier=parseStyleChoice(localStorage.getItem(EARLIER));return earlier==="original"?null:earlier;}
function savePreference(style:VisualStyle){try{localStorage.setItem(PREFERENCE,style);}catch{/* The current tab can still select a style. */}}
function writeUrl(style:VisualStyle|null){
 if(!/\/(?:components|blocks)(?:\/[^/]+)?$/.test(window.location.pathname))return;
 const url=new URL(window.location.href);if(style)url.searchParams.set("visualStyle",style);else url.searchParams.delete("visualStyle");
 // Older links carried a theme for the whole style. Components choose their own.
 url.searchParams.delete("theme");
 window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);
}
/** Public recorded previews follow the selection. Live material and source remain gated separately. */
export function SiteStyleProvider({children}:{children:ReactNode}){
 const[choice,setChoice]=useState<VisualStyle|null>(null),[access,setAccess]=useState<Access>("checking"),[busy,setBusy]=useState(false),[upsell,setUpsell]=useState(false);
 const sequence=useRef(0);const pathname=usePathname();
 const choose=useCallback(async(style:VisualStyle)=>{
  const request=++sequence.current;setUpsell(false);
  setChoice(style);savePreference(style);writeUrl(style);
  if(style==="original"){setBusy(false);return;}
  setBusy(true);
  try{const paid=await fetchProAccess();if(request!==sequence.current)return;setAccess(paid?"active":"locked");setUpsell(!paid);}
  catch{if(request===sequence.current){setAccess("error");setUpsell(true);}}
  finally{if(request===sequence.current)setBusy(false);}
 },[]);
 const checkAccess=useCallback(async()=>{const request=sequence.current;setAccess("checking");try{const paid=await fetchProAccess();if(request===sequence.current)setAccess(paid?"active":"locked");}catch{if(request===sequence.current)setAccess("error");}},[]);
 useEffect(()=>{
  let saved:VisualStyle|null=null;try{saved=savedChoice();}catch{}
  const wanted=parseStyleChoice(new URLSearchParams(window.location.search).get("visualStyle"))??saved;
  if(wanted)void choose(wanted);
  else setAccess("locked");
  return()=>{sequence.current++;};
 },[choose]);
 useEffect(()=>{writeUrl(choice);},[pathname,choice]);
 return <Context.Provider value={{choice,visualStyle:choice??"original",supported:true,access,busy,upsell,choose,checkAccess}}>{children}</Context.Provider>;
}
/** Settles the style for one component: the reader's choice where it is supported, otherwise the default for its tier. */
export function ComponentStyleProvider({styles,tier,recorded,children}:{slug:string;styles?:VisualStyle[];tier:"free"|"pro";/** Glass recordings are published for this component. */recorded?:boolean;children:ReactNode}){
 const site=useComponentStyle();const{checkAccess}=site;
 const supported=Boolean(styles?.includes("glass"));
 const visualStyle=shownStyle(site.choice,{tier,supported,recorded});
 const byDefault=visualStyle==="glass"&&!site.choice;
 useEffect(()=>{if(byDefault)checkAccess();},[byDefault,checkAccess]);
 return <Context.Provider value={{...site,visualStyle,supported,...(supported?{}:{upsell:false,busy:false})}}>{children}</Context.Provider>;
}

function Lock(){return <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V4a3 3 0 0 1 6 0v3"/></svg>;}
function ProMessage(){const{localize}=useSiteI18n();const{access}=useComponentStyle();return localize(<div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-site-fg-2"><p>{access==="error"?"We couldn't check your Pro access. Please try again.":"Preview the look. Pro unlocks Glass components, prompts and MCP access."}</p><Link href="/pricing" className="underline underline-offset-4 hover:text-site-fg">Get Pro access</Link><Link href="/account" className="underline underline-offset-4 hover:text-site-fg">Sign in</Link></div>);}
/** A drawing of the idea. The licensed material itself never reaches public pages. */
function GlassSample(){const{localize}=useSiteI18n();return localize(<div role="img" aria-label="Glass style sample: a clear panel over soft light" className="relative my-3 h-[168px] overflow-hidden rounded-xl bg-[#07070a]">
 <span className="absolute -left-10 -top-16 size-52 rounded-full bg-[#ff9a6b] opacity-70 blur-3xl"/><span className="absolute -right-8 -top-6 size-44 rounded-full bg-[#6f7dff] opacity-60 blur-3xl"/><span className="absolute -bottom-24 left-1/3 size-52 rounded-full bg-[#2fb7c9] opacity-50 blur-3xl"/>
 <div className="absolute inset-x-8 top-7 rounded-2xl bg-black/35 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.35),inset_0_0_0_1px_rgba(255,255,255,.1),0_24px_48px_-20px_rgba(0,0,0,.7)] backdrop-blur-xl"><div className="flex items-center gap-3"><span className="size-8 rounded-full bg-white/85"/><span className="grid flex-1 gap-1.5"><span className="h-2 w-2/3 rounded-full bg-white/80"/><span className="h-1.5 w-2/5 rounded-full bg-white/40"/></span></div><div className="mt-4 flex gap-2"><span className="h-8 flex-1 rounded-lg bg-white/10"/><span className="h-8 w-20 rounded-lg bg-white/90"/></div></div>
</div>);}
export function SiteStyleSelector(){
 const{localize}=useSiteI18n();const{choice,access,busy,upsell,choose,checkAccess}=useComponentStyle();const[open,setOpen]=useState(false);const scope=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(open)checkAccess();},[open,checkAccess]);
 useEffect(()=>{if(!open)return;const dismiss=(e:PointerEvent)=>{if(!scope.current?.contains(e.target as Node))setOpen(false);};const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();setOpen(false);trigger.current?.focus();}};document.addEventListener("pointerdown",dismiss);document.addEventListener("keydown",key);return()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("keydown",key);};},[open]);
 return localize(<div ref={scope} className="relative" data-style-selector><button ref={trigger} type="button" aria-expanded={open} aria-controls="site-style-menu" aria-label="Choose component style" onClick={()=>setOpen(v=>!v)} className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-[13px] text-site-fg-2 hover:bg-white/[0.06] hover:text-site-fg"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="m3 14 11-11 3 3L6 17H3v-3ZM11.5 5.5l3 3"/></svg>{choice?<span className="hidden sm:inline" translate="no">{VISUAL_STYLES.find(s=>s.id===choice)?.name}</span>:<span className="hidden sm:inline">Style</span>}<span aria-hidden="true">⌄</span></button>
 {open&&<div id="site-style-menu" role="region" aria-label="Component styles" className="fixed inset-x-4 top-16 z-[70] mt-2 max-h-[calc(100dvh-88px)] w-auto overflow-y-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:w-[350px] sm:max-w-[calc(100vw-32px)] rounded-2xl border border-white/15 bg-[#111113] p-4 text-site-fg shadow-2xl"><p className="mb-3 text-sm font-medium">Component style</p><div role="group" aria-label="Site component style" className="grid grid-cols-2 gap-2">{VISUAL_STYLES.map(style=><button key={style.id} type="button" aria-pressed={style.id===choice} aria-busy={busy&&style.tier==="pro"} onClick={()=>{choose(style.id);if(style.id==="original"||access==="active")setOpen(false);trigger.current?.focus();}} className={`flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm ${style.id===choice?"border-white/50 bg-white/10":"border-white/10 hover:bg-white/5"}`}><span translate="no">{style.name}</span>{style.tier==="pro"&&<span className="flex items-center gap-1.5 text-[10px] uppercase text-site-fg-3">Pro{access!=="active"&&<Lock/>}</span>}</button>)}</div><GlassSample/>{!choice&&<p className="mb-3 text-xs leading-relaxed text-site-fg-3">Pro components open in Glass and free ones in Original until you pick a style.</p>}{access==="active"&&<p className="mb-3 text-xs leading-relaxed text-site-fg-3">Gallery cards and live previews follow your selection.</p>}{access==="checking"?<p role="status" className="text-xs text-site-fg-3">Checking Pro access</p>:access!=="active"||upsell?<ProMessage/>:<p role="status" className="text-xs text-site-fg-2">Your Pro access unlocks both styles across the library.</p>}{busy&&<p role="status" className="mt-3 text-xs text-site-fg-3">Checking Pro access</p>}</div>}
 </div>);
}
export function ComponentStyleSelector(){
 const{localize}=useSiteI18n();const{visualStyle,supported,access,busy,upsell,choose}=useComponentStyle();
 if(!supported)return null;
 return localize(<div className="border-b border-white/[0.06] px-3 py-2 sm:px-4"><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><span className="text-[13px] text-site-fg-3">Style</span><div role="group" aria-label="Component style" className="inline-flex items-center gap-1 rounded-lg border border-site-line p-1">{VISUAL_STYLES.map(style=><button key={style.id} type="button" aria-label={style.name+" style"} aria-pressed={visualStyle===style.id} aria-busy={busy&&style.tier==="pro"} onClick={()=>choose(style.id)} className={`flex min-h-11 items-center gap-2 rounded-md px-3 text-[13px] transition-colors ${visualStyle===style.id?"bg-white/[0.1] text-site-fg":"text-site-fg-3 hover:text-site-fg"}`}><span translate="no">{style.name}</span>{style.tier==="pro"&&<><span className="text-[13px] text-site-fg-3">Pro</span>{access!=="active"&&<Lock/>}</>}</button>)}</div>{busy&&<span role="status" className="text-xs text-site-fg-3">Checking Pro access</span>}</div>{upsell&&<div className="mt-3 border-t border-site-line pt-3"><ProMessage/></div>}</div>);
}
