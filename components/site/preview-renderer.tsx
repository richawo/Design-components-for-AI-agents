"use client";
import { useSiteI18n } from "@/components/site/site-i18n";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { useAccent } from "@/lib/accent-client";
import { parseAccent } from "@/lib/accent";
import { previewAccentCss, type PreviewAccent } from "@/lib/preview-accent";
import { loadPreview } from "@/lib/preview-loader";
import { formatLocale } from "@/lib/i18n/routing";
import { DemoAborted, DemoPlayer, whenSmooth, type CursorHandle } from "@/lib/demo/player";
import { PREVIEW_CHANNEL, parseToPreview, type Body, type FromPreview } from "@/lib/demo/protocol";
import { parseSteps } from "@/lib/demo/schema.mjs";
import type { ControlValue, DemoScript } from "@/lib/registry-types";
import { parseVisualStyle } from "@/lib/visual-styles";
import { DemoCursor } from "./demo-cursor";

/** Pause between loops of a looping demo. */
const LOOP_GAP_MS = 1600;
/** Let a remounted component paint before the script starts. */
const MOUNT_SETTLE_MS = 120;

/** Embedded, a preview takes the light of the page around it. On its own, `?surface=light` asks for it. */
function useDaylight() {
  return useSyncExternalStore((notify) => {
    if (window.parent === window) return () => {};
    const watch = new MutationObserver(notify);
    watch.observe(window.parent.document.documentElement, { attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, () => (window.parent === window ? new URLSearchParams(window.location.search).get("surface") === "light" : window.parent.document.documentElement.dataset.theme !== "dark"), () => false);
}

/** A tablet-ready app gets a tablet to run on as soon as the frame has room for one. */
function useRoomForTablet(ready: boolean) {
  return useSyncExternalStore((notify) => { window.addEventListener("resize", notify); return () => window.removeEventListener("resize", notify); }, () => ready && window.innerWidth >= 700, () => false);
}

type AnyComponent = ComponentType<Record<string, ControlValue>>;

/**
 * Renders one registry component on a bare page. The component page embeds
 * this in an iframe so breakpoints respond to the frame width, not the window.
 * Mobile (React Native) components render inside a phone-sized viewport.
 *
 * Embedded, it speaks a small postMessage protocol with its same-origin parent
 * (lib/demo/protocol.ts): props from the Customize panel are merged over the
 * demo's own, and the parent can play, stop or replay the demo script. Opened
 * on its own (screenshots, a new tab) nothing autoplays.
 */
export function PreviewRenderer({ slug, platform, tablet = false, theme: ownTheme, glassTheme, surface, demo, accentConfig, initialLocale }: { surface?: string; accentConfig: PreviewAccent; slug: string; platform: "web" | "mobile"; tablet?: boolean; theme: "light" | "dark"; glassTheme?: "light"; demo?: DemoScript; initialLocale?: string }) {
  const { localize, locale } = useSiteI18n();
  const onTablet = useRoomForTablet(tablet);

  const accent = useAccent();
  const [styleMaterial, setStyleMaterial] = useState<string | null>(null);
  const [styleStatus, setStyleStatus] = useState<"original" | "loading" | "active" | "locked" | "error">("original");
  const [styleAttempt, setStyleAttempt] = useState(0);
  useEffect(() => {
    if (parseVisualStyle(new URLSearchParams(window.location.search).get("visualStyle")) !== "glass") return;
    const controller = new AbortController();
    let live = true;
    setStyleStatus("loading");
    const timeout = window.setTimeout(() => { if (live) { live = false; setStyleStatus("error"); controller.abort(); } }, 8000);
    fetch(`/api/styles/${encodeURIComponent(slug)}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) return "locked" as const;
      // A component outside the style simply keeps its own look.
      if (response.status === 404) return "original" as const;
      if (!response.ok) throw new Error("Style could not be loaded");
      const data = await response.json();
      if (data.locked === true) return "locked" as const;
      if (data.visualStyle !== "glass" || typeof data.css !== "string") throw new Error("Invalid style material");
      return { css: data.css as string };
    }).then((result) => {
      if (!live) return;
      window.clearTimeout(timeout);
      if (typeof result === "string") return setStyleStatus(result);
      setStyleMaterial(result.css);
      setStyleStatus("active");
    }).catch((error) => { if (live && error.name !== "AbortError") { window.clearTimeout(timeout); setStyleStatus("error"); } });
    return () => { live = false; window.clearTimeout(timeout); controller.abort(); };
  }, [slug, styleAttempt]);
  const daylit = useDaylight(), day = daylit && !!surface;
  const [Comp, setComp] = useState<AnyComponent | null>(null);
  const [overrides, setOverrides] = useState<Record<string, ControlValue>>({});
  const [mount, setMount] = useState(0);
  const [worn, setWorn] = useState<"light" | "dark" | null>(null);
  const cursor = useRef<CursorHandle>(null);
  const run = useRef<AbortController | null>(null);
  const steps = useMemo(() => (demo ? parseSteps(demo.steps) : null), [demo]);

  useEffect(() => {
    let live = true;
    loadPreview(slug)?.then((m) => live && setComp(() => m.default as AnyComponent));
    return () => {
      live = false;
    };
  }, [slug]);

  const post = useCallback((msg: Body<FromPreview>) => {
    if (window.parent !== window) window.parent.postMessage({ channel: PREVIEW_CHANNEL, ...msg }, window.location.origin);
  }, []);

  const stop = useCallback(
    (reason: "user" | "stopped") => {
      if (!run.current) return;
      run.current.abort();
      run.current = null;
      post({ type: "demo-state", playing: false, reason });
    },
    [post],
  );

  const play = useCallback(
    async (fresh: boolean) => {
      if (!Comp || styleStatus === "loading" || !steps || !cursor.current) return;
      run.current?.abort();
      const ctl = new AbortController();
      run.current = ctl;
      post({ type: "demo-state", playing: true });
      const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
      try {
        for (let pass = 0; ; pass++) {
          if (fresh || pass > 0) {
            // Start from the component's first state, as a visitor would.
            setMount((m) => m + 1);
            await wait(MOUNT_SETTLE_MS);
          }
          await whenSmooth(window);
          if (ctl.signal.aborted) return;
          await new DemoPlayer(window, cursor.current!, ctl.signal).play(steps);
          if (!demo?.loop || ctl.signal.aborted) break;
          await wait(LOOP_GAP_MS);
          if (ctl.signal.aborted) return;
        }
        if (run.current === ctl) {
          run.current = null;
          post({ type: "demo-state", playing: false, reason: "finished" });
        }
      } catch (e) {
        if (!(e instanceof DemoAborted)) throw e;
      }
    },
    [Comp, styleStatus, steps, demo?.loop, post],
  );

  // Messages from the component page.
  useEffect(() => {
    if (window.parent === window) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const msg = parseToPreview(e.data);
      if (!msg) return;
      if (msg.type === "hello") {
        if (Comp && styleStatus !== "loading") post({ type: "ready", hasDemo: !!steps, ...(styleStatus === "locked" ? { styleLocked: true } : {}) });
      }
      else if (msg.type === "props") {
        setOverrides(msg.props);
        if (msg.remount) setMount((m) => m + 1);
      } else if (msg.action === "stop") stop("stopped");
      // Autoplay never runs with reduced motion; an explicit replay always does.
      else if (msg.action === "play") {
        if (!reduce.matches && !run.current) void play(false);
      } else void play(true);
    };
    window.addEventListener("message", onMessage);
    if (Comp && styleStatus !== "loading") post({ type: "ready", hasDemo: !!steps, ...(styleStatus === "locked" ? { styleLocked: true } : {}) });
    const motionPreference = () => { if (reduce.matches) stop("stopped"); };
    reduce.addEventListener("change", motionPreference);
    return () => {
      window.removeEventListener("message", onMessage);
      reduce.removeEventListener("change", motionPreference);
    };
  }, [Comp, styleStatus, play, stop, post, steps]);

  // Any real input hands control back to the visitor at once. Capture phase,
  // so the demo has stopped before the component sees the event.
  useEffect(() => {
    const takeOver = (e: Event) => {
      if (!e.isTrusted || !run.current) return;
      if (e.type === "pointermove" && (e as PointerEvent).movementX === 0 && (e as PointerEvent).movementY === 0) return;
      stop("user");
    };
    const types = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    for (const t of types) window.addEventListener(t, takeOver, { capture: true, passive: true });
    return () => {
      for (const t of types) window.removeEventListener(t, takeOver, { capture: true });
    };
  }, [stop]);

  useEffect(() => () => run.current?.abort(), []);

  // A component with its own theme switch keeps its theme on its root. The glass behind it follows.
  useEffect(() => {
    const host = styleMaterial && Comp ? document.querySelector("[data-preview-slug]") : null;
    if (!host) return;
    const machine = window.matchMedia("(prefers-color-scheme: light)");
    const read = () => {
      const own = host.querySelector(":scope > [data-theme]")?.getAttribute("data-theme");
      setWorn(own === "system" ? (machine.matches ? "light" : "dark") : own === "light" || own === "dark" ? own : null);
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(host, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
    machine.addEventListener("change", read);
    return () => { watch.disconnect(); machine.removeEventListener("change", read); };
  }, [styleMaterial, Comp, mount]);

  const effectiveAccent = (accentConfig.prop && parseAccent(overrides[accentConfig.prop])) || accent;
  const accentProps = accent && accentConfig.prop ? { [accentConfig.prop]: accent } : {};
  const accentCss = effectiveAccent ? previewAccentCss(accentConfig.variables, effectiveAccent) : "";
  // A component that comes in both is dark at night, whichever it was written to open in.
  const night = surface ? "dark" : ownTheme;
  // Glass follows the component's own light or dark surface, and opens some of them light.
  const theme = day ? "light" : styleMaterial ? glassTheme ?? night : night;
  const surfaceProps = surface && (day || ownTheme === "light") ? { [surface]: day ? "light" : "dark" } : {};
  const asked = overrides[surface ?? "theme"], tone = worn ?? (asked === "light" || asked === "dark" ? asked : theme);
  const node = <>{styleMaterial && <style data-licensed-visual-style>{styleMaterial}</style>}{accentCss && <style data-preview-accent>{accentCss}</style>}{Comp ? <Comp key={mount} locale={initialLocale ?? formatLocale(locale === "en" ? "en-US" : locale)} {...accentProps} {...(theme !== ownTheme && !day ? { theme } : {})} {...surfaceProps} {...overrides} /> : null}</>;

  // Inside a component page a locked style leaves the component working in its own look; the page says so.
  if(styleStatus === "locked" && window.parent === window || styleStatus === "error" || styleStatus === "loading") {
    return localize(<div data-preview-slug={slug} data-preview-ready={styleStatus!=="loading"} className={`flex min-h-dvh items-center justify-center p-8 ${day ? "bg-[#f4f4f5] text-[#101014]" : "bg-black text-white"}`}><div className="max-w-md text-center">
      {styleStatus==="loading"?<p role="status" className="text-sm opacity-65">Loading Glass</p>:styleStatus==="locked"?<><p className="text-xl font-medium">Glass is a Pro style.</p><p className="mt-3 text-sm leading-relaxed opacity-65">Sign in with an active Pro licence to use this style.</p><a href="/account" target="_top" className={`mt-5 inline-flex min-h-11 items-center rounded-full ${day ? "bg-[#101014] text-white" : "bg-white text-black"} px-5 text-sm`}>Sign in</a></>:<><p role="status" className="text-sm opacity-70">We couldn't load Glass. Please try again.</p><button type="button" onClick={()=>setStyleAttempt(n=>n+1)} className="mt-5 min-h-11 rounded-full border border-current/20 px-5 text-sm">Retry Glass</button></>}
    </div></div>);
  }
  if (platform === "mobile") {
    return (
      localize(<div data-preview-slug={slug} data-preview-ready={!!Comp} className={`flex min-h-dvh items-center justify-center p-0 sm:p-8 ${daylit ? "bg-[linear-gradient(160deg,#f1f3f9,#dfe5f1_55%,#f2e9e6)]" : "bg-black"}`}>
        <div
          data-preview-device="mobile"
          className={`relative w-full overflow-hidden bg-white ${onTablet ? "sm:rounded-[36px]" : "sm:rounded-[54px]"} ${daylit ? "sm:shadow-[0_0_0_10px_#16161a,0_0_0_11px_#3a3a42,0_44px_90px_-28px_rgba(40,52,92,0.5)]" : "sm:shadow-[0_0_0_10px_#1a1a1c,0_0_0_11px_#2e2e33,0_40px_120px_-20px_rgba(0,0,0,0.9)]"}`}
          // Registry utilities use a later CSS layer; keep the device bounds independent of them.
          style={onTablet ? { maxWidth: 1210, height: "min(1180px, calc(100dvh - 64px))" } : { maxWidth: 390, height: "min(844px, 100dvh)" }}
        >
          <div className="flex h-full w-full flex-col">{node}</div>
          {!onTablet && <div className="pointer-events-none absolute left-1/2 top-[11px] hidden h-[34px] w-[122px] -translate-x-1/2 rounded-full bg-black sm:block" />}
        </div>
        {steps && <DemoCursor ref={cursor} />}
      </div>)
    );
  }

  return (
    localize(<div data-preview-slug={slug} data-preview-ready={!!Comp} {...(styleMaterial ? { "data-dfa-style": "glass", "data-dfa-stage": "", "data-dfa-tone": tone } : {})} className={`min-h-dvh [&>:not([data-demo-cursor])]:min-h-dvh ${theme === "dark" ? "bg-black" : "bg-white"}`}>
      {node}
      {steps && <DemoCursor ref={cursor} />}
    </div>)
  );
}
