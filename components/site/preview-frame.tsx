"use client";
import { ComponentStyleSelector, useComponentStyle } from "./component-style";
import { visualStyleQuery } from "@/lib/visual-styles";
import { useSiteI18n } from "@/components/site/site-i18n";

import { useReducedMotion } from "@/lib/use-reduced-motion";
import { surfaceProp } from "@/lib/site-surface";
import { useSiteTheme } from "@/lib/site-theme";

import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PREVIEW_CHANNEL, decodeHash, defaultValues, diffValues, encodeHash, parseFromPreview, type Body, type ToPreview } from "@/lib/demo/protocol";
import type { ComponentControl, ControlValue, PropDoc } from "@/lib/registry-types";
import { useAccent } from "@/lib/accent-client";
import { parseAccent } from "@/lib/accent";
import { previewAccent } from "@/lib/preview-accent";
import { AccentPicker } from "./accent-picker";
import { ControlsPanel } from "./controls-panel";
import { previewControls } from "@/lib/i18n/preview";
import { videoAllowed } from "./card-playback";
import { track } from "@/lib/analytics/client";

const VIEWPORTS = [
  { key: "desktop", label: "Desktop", width: "100%", icon: "M2 3h12v8H2zM6 14h4" },
  { key: "tablet", label: "Tablet", width: "820px", icon: "M4 1.5h8v13H4zM7.5 12.5h1" },
  { key: "mobile", label: "Mobile", width: "390px", icon: "M5 1.5h6v13H5zM7.5 12.5h1" },
] as const;

/** A native app that fits tablets is shown on one, either way up, or on a phone. */
const DEVICES = [
  { ...VIEWPORTS[0], label: "Tablet on its side", icon: "M1.5 4h13v8h-13zM12.5 7.5v1" },
  { ...VIEWPORTS[1], width: "876px" },
  { ...VIEWPORTS[2], label: "Phone" },
] as const;

/** How much of the preview must be on screen before its demo plays. */
const AUTOPLAY_AT = 0.45;

/** On its own page a preview has no site around it to ask, so the address says. */
const previewAddress = (path: string, query: string, day: boolean) => path + query + (day ? `${query ? "&" : "?"}surface=light` : "");

export function PreviewFrame({
  slug,
  name,
  height,
  platform,
  tablet = false,
  theme: ownTheme,
  glassTheme,
  tier = "free",
  hasDemo = false,
  film: films = null,
  controls: suppliedControls = [],
  usage = "",
  props = [],
  prompt = null,
}: {
  slug: string;
  name: string;
  height: number;
  platform: "web" | "mobile";
  /** A native component laid out for tablets as well. */
  tablet?: boolean;
  theme: "light" | "dark";
  /** The surface it opens with in Glass, when that differs. */
  glassTheme?: "light";
  tier?: "free" | "pro";
  /** The component has a demo script: autoplay it when visible and offer Replay. */
  hasDemo?: boolean;
  /** The public Glass recording, for visitors whose licence does not open the live one. */
  film?: { poster: string; video: string; /** Its light edition, for the light site. */ day?: { poster: string; video: string } } | null;
  controls?: ComponentControl[];
  usage?: string;
  props?: PropDoc[];
  /** The free design prompt, for "Copy configured prompt". Pro passes null and fetches it with a licence. */
  prompt?: string | null;
}) {
  const { localize, href, locale } = useSiteI18n();

  const { visualStyle } = useComponentStyle();
  const [styleLocked, setStyleLocked] = useState(false);
  const [live, setLive] = useState(false);
  const glass = visualStyle === "glass";
  // Components that come in both follow the site: light by day, dark at night.
  const surface = useMemo(() => surfaceProp(suppliedControls), [suppliedControls]);
  const daylit = useSiteTheme() === "light", day = daylit && !!surface;
  const opensLight = glass && !styleLocked && glassTheme === "light", theme = opensLight || day ? "light" : surface ? "dark" : ownTheme;
  const controls = useMemo(() => previewControls(suppliedControls, locale).map((control) => (opensLight && control.prop === "theme" ? { ...control, default: "light" } : control)), [suppliedControls, locale, opensLight]);
  const film = daylit ? films?.day ?? films : films;
  const filming = glass && styleLocked && !live && !!film;
  const filmingRef = useRef(false);
  useEffect(() => { filmingRef.current = filming; }, [filming]);
  const reduce = useReducedMotion();
  const [vp, setVp] = useState<(typeof VIEWPORTS)[number]["key"]>("desktop");
  const [key, setKey] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // A film has its own shape. Stretching it over a tall live frame would crop most of it away.
  const filmed = !!film && glass && (!loaded || filming) && !loadError;
  const automaticRetries = useRef(0);
  const failedFrame = useRef<number | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const sizes = platform === "web" ? VIEWPORTS : tablet ? DEVICES : null;
  const width = sizes ? sizes.find((v) => v.key === vp)!.width : "390px";
  const frameHeight = platform === "web" ? height : tablet && vp !== "mobile" ? { desktop: 880, tablet: 1180 }[vp] : 844;

  /* -------------------------------------------------------------- */
  /* Tuned values and the demo, over the preview protocol            */
  /* -------------------------------------------------------------- */
  const accent = useAccent();
  const accentProp = previewAccent("", controls, props).prop;
  const [tuned, setTuned] = useState<Record<string, ControlValue>>({});
  const values = useMemo(() => ({ ...defaultValues(controls), ...(surface && (day || ownTheme === "light") ? { [surface]: day ? "light" : "dark" } : {}), ...(accent && accentProp ? { [accentProp]: accent } : {}), ...tuned }), [controls, day, surface, ownTheme, accent, accentProp, tuned]);
  const [actions, setActions] = useState<Record<string, ControlValue>>({});
  const [playing, setPlaying] = useState(false);
  const ready = useRef(false);
  const visible = useRef(false);
  // Once a visitor takes over (or asks for reduced motion), the demo only runs on Replay.
  const autoplay = useRef(true);
  const remountNext = useRef(false);
  // Latest values for the "ready" handshake, which runs outside React's render.
  const valuesRef = useRef(values);
  const actionsRef = useRef(actions);
  useEffect(() => {
    valuesRef.current = values;
    actionsRef.current = actions;
  }, [values, actions]);

  const send = useCallback((msg: Body<ToPreview>) => {
    const win = ref.current?.contentWindow;
    if (win && ready.current) win.postMessage({ channel: PREVIEW_CHANNEL, ...msg }, window.location.origin);
  }, []);

  // Values from a shared link (#c=…) win over the defaults.
  useEffect(() => {
    if (!controls.length) return;
    const fromHash = decodeHash(controls, window.location.hash);
    if (Object.keys(fromHash).length) setTuned(fromHash);
    // Only on first load; later edits write the hash themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push tuned values to the preview and into the URL (diff only, so a clean page has a clean URL).
  useEffect(() => {
    if (!controls.length) return;
    send({ type: "props", props: { ...diffValues(controls, values), ...(accentProp && values[accentProp] !== undefined ? { [accentProp]: values[accentProp] } : {}), ...actions }, remount: remountNext.current });
    remountNext.current = false;
    // Only component edits belong to a shared link. A browser preference must
    // not turn into a sticky per-component override after reloading.
    const hash = encodeHash(controls, tuned);
    const url = `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", url);
  }, [values, tuned, actions, controls, accentProp, send]);

  // Counted once per page, however the visitor starts.
  const used = useRef(false);
  const playingRef = useRef(false);
  const reportUse = useCallback(() => {
    if (used.current) return;
    used.current = true;
    track("preview_used", { component: slug, tier });
  }, [slug, tier]);

  const tryAutoplay = useCallback(() => {
    if (hasDemo && autoplay.current && visible.current && ready.current && !filmingRef.current) send({ type: "demo", action: "play" });
  }, [hasDemo, send]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== ref.current?.contentWindow) return;
      const msg = parseFromPreview(e.data);
      if (!msg) return;
      if (msg.type === "ready") {
        ready.current = true;
        setLoaded(true);
        setLoadError(false);
        setStyleLocked(!!msg.styleLocked);
        filmingRef.current = !!msg.styleLocked && glass && !!film && !live;
        if (controls.length) send({ type: "props", props: { ...diffValues(controls, valuesRef.current), ...(accentProp && valuesRef.current[accentProp] !== undefined ? { [accentProp]: valuesRef.current[accentProp] } : {}), ...actionsRef.current } });
        tryAutoplay();
      } else {
        setPlaying(msg.playing);
        playingRef.current = msg.playing;
        if (msg.reason === "user") { autoplay.current = false; reportUse(); }
      }
    };
    window.addEventListener("message", onMessage);
    // The frame may have loaded (and said "ready") before we were listening.
    try {
      const win = ref.current?.contentWindow;
      if (win && win.location.origin === window.location.origin) win.postMessage({ channel: PREVIEW_CHANNEL, type: "hello" }, window.location.origin);
    } catch {
      // Not ours yet (still navigating); it will announce itself when it loads.
    }
    return () => window.removeEventListener("message", onMessage);
  }, [controls, accentProp, send, tryAutoplay, reportUse, glass, film, live]);

  // Play when the preview is mostly on screen; stop when it leaves.
  useEffect(() => {
    if (!hasDemo || !box.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionPreference = () => {
      if (!reduce.matches) return;
      autoplay.current = false;
      send({ type: "demo", action: "stop" });
    };
    motionPreference();
    reduce.addEventListener("change", motionPreference);
    const io = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.intersectionRatio >= AUTOPLAY_AT;
        if (visible.current) tryAutoplay();
        else send({ type: "demo", action: "stop" });
      },
      { threshold: [0, AUTOPLAY_AT] },
    );
    io.observe(box.current);
    return () => {
      io.disconnect();
      reduce.removeEventListener("change", motionPreference);
    };
  }, [hasDemo, send, tryAutoplay]);

  // Clicking or tabbing into the frame moves focus out of this window.
  useEffect(() => {
    const onBlur = () => setTimeout(() => {
      // A demo that types focuses its own field; that isn't a visitor.
      if (!playingRef.current && document.activeElement === ref.current) reportUse();
    });
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [reportUse]);

  const goLive = () => {
    filmingRef.current = false;
    setLive(true);
  };
  /** From the Glass film to the component itself, already moving. */
  const tryLive = () => {
    goLive();
    reportUse();
    autoplay.current = true;
    send({ type: "demo", action: "play" });
  };
  const replay = () => {
    goLive();
    setActions({});
    send({ type: "demo", action: "replay" });
  };

  const takeOver = () => {
    goLive();
    autoplay.current = false;
    send({ type: "demo", action: "stop" });
  };
  const setViewport = (next: (typeof VIEWPORTS)[number]["key"]) => {
    if (!filming) takeOver();
    setVp(next);
  };
  const onChange = (c: ComponentControl, v: ControlValue) => {
    takeOver();
    if (c.remount) remountNext.current = true;
    setTuned((cur) => ({ ...cur, [c.prop]: v }));
  };
  const onAction = (c: ComponentControl, v: ControlValue | null) => {
    if (v === null) return replay();
    takeOver();
    setActions((cur) => ({ ...cur, [c.prop]: v }));
  };
  const onReset = () => {
    takeOver();
    remountNext.current = controls.some((c) => c.remount && values[c.prop] !== c.default);
    setTuned({});
    setActions({});
  };

  // The document can finish before the component chunk loads, or before
  // the parent hydrates. Ask the renderer for its actual mounted state.
  const sayHello = useCallback(() => {
    const win = ref.current?.contentWindow;
    if (win) win.postMessage({ channel: PREVIEW_CHANNEL, type: "hello" }, window.location.origin);
  }, []);

  const reload = useCallback(() => {
    ready.current = false;
    setLoaded(false);
    setLoadError(false);
    setPlaying(false);
    setKey(current => current + 1);
  }, []);
  const selection = visualStyle;
  const lastStyle = useRef(selection);
  useEffect(() => { if(lastStyle.current !== selection){lastStyle.current=selection;setStyleLocked(false);setLive(false);reload();}},[selection,reload]);
  const retry = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    automaticRetries.current = 0;
    reload();
  };
  const onFrameLoad = useCallback(() => {
    // A Cloudflare error document also fires onLoad. It cannot answer hello,
    // so retry that failed GET once instead of leaving an endless spinner.
    let failed = false;
    try {
      const frame = ref.current;
      failed = !frame?.contentDocument?.querySelector("[data-preview-slug]");
    } catch { failed = true; }
    if (!failed) return sayHello();
    if (failedFrame.current === key) return;
    failedFrame.current = key;
    if (automaticRetries.current < 1) {
      automaticRetries.current++;
      retryTimer.current = setTimeout(reload, 600);
    } else setLoadError(true);
  }, [key, reload, sayHello]);
  useEffect(() => {
    sayHello();
    // A fast error response may finish before the parent hydrates and binds
    // onLoad. Inspect that already completed document once as well.
    try {
      const document = ref.current?.contentDocument;
      if (document?.readyState === "complete" && document.URL !== "about:blank") onFrameLoad();
    } catch { onFrameLoad(); }
  }, [key, sayHello, onFrameLoad]);
  useEffect(() => {
    if (loaded) return;
    // Loading can also fail before onLoad, for example when a script stalls.
    const deadline = setTimeout(() => setLoadError(true), 15000);
    return () => clearTimeout(deadline);
  }, [key, loaded]);
  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  return (
    localize(<div className="site-surface rounded-[26px]">
      <div className="flex items-center justify-between gap-3 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative flex size-2" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-site-ok opacity-50 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-site-ok" />
          </span>
          <span className="truncate text-[13px] text-site-fg-3" aria-live="polite">
            {playing ? (
              <span key="demo" className="site-rise inline-block">
                Demo<span className="text-site-fg-3/70 normal-case tracking-normal"> · move to take over</span>
              </span>
            ) : filming ? (
              "Recorded preview"
            ) : platform === "mobile" ? (
              "Live · React Native via react-native-web"
            ) : (
              "Live preview"
            )}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {sizes && (
            <div role="radiogroup" aria-label="Preview width" className="hidden rounded-lg border border-site-ink/[0.06] bg-site-ink/[0.02] p-0.5 md:flex">
              {sizes.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  role="radio"
                  aria-checked={vp === v.key}
                  tabIndex={vp === v.key ? 0 : -1}
                  onKeyDown={(event) => {
                    const direction = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
                    if (!direction && event.key !== "Home" && event.key !== "End") return;
                    event.preventDefault();
                    const next = event.key === "Home" ? 0 : event.key === "End" ? sizes.length - 1 : (sizes.findIndex((one) => one.key === v.key) + direction + sizes.length) % sizes.length;
                    setViewport(sizes[next].key);
                    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
                  }}
                  aria-label={v.label}
                  title={v.label}
                  onClick={() => setViewport(v.key)}
                  className={`relative flex h-11 w-11 items-center justify-center rounded-md transition-colors duration-150 ${vp === v.key ? "text-site-fg" : "text-site-fg-3 hover:text-site-fg-2"}`}
                >
                  {vp === v.key && (
                    <motion.span
                      layoutId={reduce ? undefined : `preview-vp-${slug}`}
                      className="absolute inset-0 rounded-md site-chosen"
                      transition={{ type: "spring", stiffness: 500, damping: 40 }}
                    />
                  )}
                  <svg viewBox="0 0 16 16" className="relative size-4 transition-transform duration-150 active:scale-90 motion-reduce:!scale-100" fill="none" aria-hidden="true">
                    <path d={v.icon} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
                  </svg>
                </button>
              ))}
            </div>
          )}
          {hasDemo && (
            <button
              type="button"
              onClick={replay}
              aria-label="Replay demo"
              title="Replay demo"
              className="group/replay flex h-11 items-center gap-1.5 rounded-md px-2 text-site-fg-3 transition duration-150 hover:bg-site-ink/[0.05] hover:text-site-fg active:scale-95 motion-reduce:!scale-100"
            >
              <svg viewBox="0 0 16 16" className="size-4" fill="none" aria-hidden="true">
                <path d="M5.25 3.9v8.2a.6.6 0 0 0 .92.5l6.3-4.1a.6.6 0 0 0 0-1l-6.3-4.1a.6.6 0 0 0-.92.5Z" fill="currentColor" className={playing ? "opacity-40" : ""} />
              </svg>
              <span className="hidden text-[13px] sm:inline">Replay</span>
            </button>
          )}
          <button
            type="button"
            onClick={retry}
            aria-label="Reload preview"
            title="Reload"
            className="flex size-11 items-center justify-center rounded-md text-site-fg-3 transition duration-150 hover:bg-site-ink/[0.05] hover:text-site-fg active:scale-95 motion-reduce:!scale-100"
          >
            <svg
              viewBox="0 0 16 16"
              className="size-4 transition-transform duration-700 ease-site motion-reduce:transition-none"
              style={{ transform: `rotate(${key * 360}deg)` }}
              fill="none"
              aria-hidden="true"
            >
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <a
            href={previewAddress(href(`/preview/${slug}`), visualStyleQuery(styleLocked ? "original" : visualStyle), day)}
            target="_blank"
            rel="noreferrer"
            aria-label="Open preview in a new tab"
            title="Open in new tab"
            className="group/open flex size-11 items-center justify-center rounded-md text-site-fg-3 transition duration-150 hover:bg-site-ink/[0.05] hover:text-site-fg active:scale-95 motion-reduce:!scale-100"
          >
            <svg viewBox="0 0 16 16" className="size-4 transition-transform duration-150 ease-site group-hover/open:-translate-y-px group-hover/open:translate-x-px motion-reduce:!translate-none" fill="none" aria-hidden="true">
              <path d="M9 2.5h4.5V7M13.5 2.5L7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
          {accentProp && <AccentPicker defaultColor={parseAccent(controls.find(c => c.prop === accentProp)?.default) ?? undefined} />}
        </div>
      </div>
      <ComponentStyleSelector />
      <div ref={box} aria-busy={!loaded && !loadError} className={`site-dots relative flex justify-center overflow-hidden bg-site-sunken ${filmed ? "aspect-[16/10]" : ""} ${controls.length ? "" : "rounded-b-[26px]"}`}>
        {!loaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 px-6 text-center" role={loadError ? "status" : undefined}>
            {loadError ? <>
              <p className="text-sm text-site-fg-2">The preview couldn’t load. Please try again.</p>
              <button type="button" onClick={retry} className="site-btn site-btn-secondary h-11 px-5 text-sm">Retry preview</button>
            </> : <span className="size-5 animate-spin rounded-full border-2 border-site-ink/10 border-t-site-ink/50 motion-reduce:animate-none" role="status" aria-label="Loading preview" />}
          </div>
        )}
        {/* The film's first frame holds the place of the live Glass preview, so the page opens in one style. */}
        {filmed && <GlassFilm film={film} name={name} playing={filming} onTry={filming && loaded ? tryLive : undefined} />}
        <iframe
          key={key}
          ref={ref}
          src={`${href(`/preview/${slug}`)}${visualStyleQuery(visualStyle)}`}
          title={`${name} live preview`}
          allow="microphone; clipboard-write"
          onLoad={onFrameLoad}
          aria-hidden={!loaded}
          tabIndex={loaded ? 0 : -1}
          style={{ width, height: frameHeight, maxWidth: "100%" }}
          className={`${filmed ? "absolute top-0" : ""} block transition-[width,opacity] duration-500 ease-site motion-reduce:transition-none ${theme === "dark" ? "bg-black" : "bg-white"} ${loaded ? "opacity-100" : "pointer-events-none opacity-0"} ${vp !== "desktop" && platform === "web" ? "border-x border-site-ink/10" : ""}`}
        />
      </div>
      {glass && styleLocked && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-site-ink/[0.06] px-3 py-2.5 sm:px-4">
          <p role="status" className="text-[13px] text-site-fg-2">{filming ? "Recorded in Glass, which comes with Pro." : "You're trying the original. Glass comes with Pro."}</p>
          {film && <button type="button" onClick={() => { if (filming) tryLive(); else { send({ type: "demo", action: "stop" }); setLive(false); } }} className="site-btn site-btn-secondary h-8 px-3.5 text-xs pointer-coarse:min-h-11">{filming ? "Try it live in Original" : "Watch it in Glass"}</button>}
        </div>
      )}
      {controls.length > 0 && (
        <ControlsPanel
          platform={platform}
          key={slug}
          slug={slug}
          name={name}
          tier={tier}
          controls={controls}
          values={values}
          changed={Object.keys(diffValues(controls, { ...defaultValues(controls), ...tuned })).length}
          actions={actions}
          onChange={onChange}
          onAction={onAction}
          onReset={onReset}
          usage={usage}
          props={props}
          prompt={prompt}
        />
      )}
    </div>)
  );
}

/** The public recording of a component in Glass. It holds its first frame for anyone who asked for less motion or data. */
function GlassFilm({ film, name, playing, onTry }: { film: { poster: string; video: string }; name: string; playing: boolean; /** Pressing the film swaps in the live component. */ onTry?: () => void }) {
  const { localize } = useSiteI18n();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => { setAllowed(videoAllowed()); }, []);
  return localize(<div className="absolute inset-0 z-[5] bg-site-raised">
    {playing && allowed
      ? <video src={film.video} poster={film.poster} autoPlay muted loop playsInline disablePictureInPicture aria-label={`${name} recorded in Glass`} className="size-full object-cover" />
      // eslint-disable-next-line @next/next/no-img-element
      : <img src={film.poster} alt={playing ? `${name} in Glass` : ""} className="size-full object-cover" />}
    {onTry && <button type="button" onClick={onTry} className="group/try absolute inset-0 flex cursor-pointer items-end justify-center pb-6 focus-visible:-outline-offset-4">
      <span className="site-btn site-btn-primary h-11 px-5 text-[14px] duration-200 ease-site group-hover/try:scale-[1.04] group-active/try:scale-[0.98] motion-reduce:!scale-100">Try it live</span>
    </button>}
  </div>);
}
