"use client";
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import {X} from "lucide-react";
import {SiteLink as Link} from "./site-link";
import {useSiteI18n} from "./site-i18n";
import {fetchProAccess} from "@/lib/pro-access-client";
import {VISUAL_STYLES,parseStyleChoice,shownStyle,type VisualStyle} from "@/lib/visual-styles";

type Access="checking"|"active"|"locked"|"error";
type StyleContext={/** What the reader picked, or null until they do. */choice:VisualStyle|null;/** The style of the component in scope. */visualStyle:VisualStyle;supported:boolean;access:Access;busy:boolean;upsell:boolean;choose:(style:VisualStyle)=>void;/** Back to each component in its own style. */reset:()=>void;checkAccess:()=>void};
const Context=createContext<StyleContext>({choice:null,visualStyle:"original",supported:true,access:"checking",busy:false,upsell:false,choose:()=>{},reset:()=>{},checkAccess:()=>{}});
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
 const reset=useCallback(()=>{sequence.current++;setChoice(null);setBusy(false);setUpsell(false);writeUrl(null);try{localStorage.removeItem(PREFERENCE);localStorage.removeItem(EARLIER);}catch{/* Nothing was kept. */}},[]);
 const checkAccess=useCallback(async()=>{const request=sequence.current;setAccess("checking");try{const paid=await fetchProAccess();if(request===sequence.current)setAccess(paid?"active":"locked");}catch{if(request===sequence.current)setAccess("error");}},[]);
 useEffect(()=>{
  let saved:VisualStyle|null=null;try{saved=savedChoice();}catch{}
  const wanted=parseStyleChoice(new URLSearchParams(window.location.search).get("visualStyle"))??saved;
  if(wanted)void choose(wanted);
  else setAccess("locked");
  return()=>{sequence.current++;};
 },[choose]);
 useEffect(()=>{writeUrl(choice);},[pathname,choice]);
 return <Context.Provider value={{choice,visualStyle:choice??"original",supported:true,access,busy,upsell,choose,reset,checkAccess}}>{children}</Context.Provider>;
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
/** In the gallery, a choice made on a component page is worn by every card. Say so, and offer the way back. */
export function StyleChoiceNote(){
 const{localize}=useSiteI18n();const{choice,reset}=useComponentStyle();
 if(!choice)return null;
 return localize(<button type="button" data-style-choice onClick={reset} aria-label={choice==="glass"?"Showing Glass. Show every component in its own style":"Showing Original. Show every component in its own style"} className="site-glass inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[14px] text-site-fg-2 transition-colors hover:text-site-fg sm:h-[50px]"><span>{choice==="glass"?"Showing Glass":"Showing Original"}</span><X className="size-3.5" strokeWidth={1.75} aria-hidden="true"/></button>);
}
export function ComponentStyleSelector(){
 const{localize}=useSiteI18n();const{visualStyle,supported,access,busy,upsell,choose}=useComponentStyle();
 if(!supported)return null;
 return localize(<div className="border-b border-site-ink/[0.06] px-3 py-2 sm:px-4"><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><span className="text-[13px] text-site-fg-3">Style</span><div role="group" aria-label="Component style" className="inline-flex items-center gap-1 rounded-lg border border-site-line p-1">{VISUAL_STYLES.map(style=><button key={style.id} type="button" aria-label={style.name+" style"} aria-pressed={visualStyle===style.id} aria-busy={busy&&style.tier==="pro"} onClick={()=>choose(style.id)} className={`flex min-h-11 items-center gap-2 rounded-md px-3 text-[13px] transition-colors ${visualStyle===style.id?"site-chosen text-site-fg":"text-site-fg-3 hover:text-site-fg"}`}><span translate="no">{style.name}</span>{style.tier==="pro"&&<><span className="text-[13px] text-site-fg-3">Pro</span>{access!=="active"&&<Lock/>}</>}</button>)}</div>{busy&&<span role="status" className="text-xs text-site-fg-3">Checking Pro access</span>}</div>{upsell&&<div className="mt-3 border-t border-site-line pt-3"><ProMessage/></div>}</div>);
}
