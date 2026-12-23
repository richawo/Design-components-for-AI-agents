"use client";
import { useSiteI18n } from "@/components/site/site-i18n";

import { useReducedMotion } from "@/lib/use-reduced-motion";

import { AnimatePresence, motion } from "motion/react";
import { SiteLink as Link } from "@/components/site/site-link";
import { useEffect, useState, type CSSProperties } from "react";
import { useSiteTheme } from "@/lib/site-theme";
import { SegmentedControl } from "@/registry/free/segmented-control/segmented-control";
import { CountUp } from "./count-up";
import { planFeatures } from "@/lib/copy";
import { setSale, useSale } from "@/lib/use-sale";
import type { Sale } from "@/lib/pricing";
import { LaunchNote } from "./sale";
import { deviceHeaders, flush, track } from "@/lib/analytics/client";
import { readWanted, type Wanted } from "@/lib/wanted-component";

type Counts = { free: number; pro: number; mobile: number; total: number };

/** First-view order: the page header holds steps 0–2, the cadence toggle 3, the cards 4–6. */
const TOGGLE_STEP = 3;
const CARD_STEP = 4;
/** Feature lines follow their card in by this many steps. */
const FEATURE_LAG = 3;
const step = (i: number) => ({ "--i": i }) as CSSProperties;

export function PricingPlans({ counts, prices: list }: { counts: Counts; prices: Record<string, number> }) {
  const { localize, href, locale } = useSiteI18n();
  const theme = useSiteTheme();
  const sale = useSale();
  const prices: Record<string, number> = sale?.prices ?? list;
  // A year that costs more than owning it outright isn't an offer, so it waits for the launch prices to pass it.
  const yearly = Boolean(sale) && prices["pro-lifetime"] > prices["pro-yearly"];

  // Arriving from a Pro component, the plan names it. Other editions keep the translated line.
  const [wanted, setWanted] = useState<Wanted | null>(null);
  useEffect(() => { if (locale === "en") setWanted(readWanted()); }, [locale]);
  const [cadence, setCadence] = useState<"lifetime" | "yearly">("lifetime");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function checkout(plan: string) {
    setBusy(plan);
    setError(null);
    track("checkout_clicked", { plan, cadence, surface: "pricing", price: prices[plan] ?? null, component: readWanted()?.slug ?? null });
    try {
      const res = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json", ...deviceHeaders() }, body: JSON.stringify({ plan, price: sale?.prices[plan as keyof Sale["prices"]] }) });
      const json = (await res.json()) as { url?: string; signInUrl?: string; error?: string; sale?: Sale };
      if (json.sale) setSale(json.sale);
      if (res.status === 401 && json.signInUrl) {
        track("checkout_redirected", { plan, destination: "sign_in", surface: "pricing" }); flush();
        window.location.href = href(json.signInUrl);
      } else if (json.url) {
        track("checkout_redirected", { plan, destination: "stripe", surface: "pricing" }); flush();
        window.location.href = json.url;
      } else {
        track("checkout_error", { plan, status: res.status, error: (json.error ?? "unavailable").slice(0, 120), surface: "pricing" });
        setError(json.error ?? "Checkout is unavailable right now.");
      }
    } catch {
      track("checkout_error", { plan, status: 0, error: "network", surface: "pricing" });
      setError("Checkout is unavailable right now.");
    } finally {
      setBusy(null);
    }
  }

  const pro = cadence === "lifetime" ? "pro-lifetime" : "pro-yearly";
  const team = cadence === "lifetime" ? "team-lifetime" : "team-yearly";
  const suffix = cadence === "lifetime" ? "once" : "/ year";
  const features = planFeatures(counts, cadence);

  return (
    localize(<div>
      {yearly && <div className="site-in flex justify-center" style={step(TOGGLE_STEP)}>
        <SegmentedControl
          theme={theme}
          label="Billing"
          value={cadence}
          onValueChange={(value) => { setCadence(value as "lifetime" | "yearly"); track("plan_cadence_changed", { cadence: value }); }}
          options={[{ value: "lifetime", label: "Pay once, keep forever" }, { value: "yearly", label: "Yearly" }]}
          icons={false}
          width="content"
          className="!w-[300px] max-w-full [&>div]:mx-auto [&_button]:min-h-11"
        />
      </div>}

      <div className="mt-6 grid gap-4 sm:mt-9 lg:grid-cols-3 lg:items-stretch">
        <Card
          order={0}
          name="Free"
          price={0}
          note={sale?.launch && cadence === "lifetime" ? <p className="mt-3 text-[14px] font-medium text-site-fg">For everyone.</p> : null}
          suffix="forever"
          blurb="The open core. MIT licensed, no account, no email."
          features={features.free}
          cta={
            <Link href="/components?tier=free" className="site-btn site-btn-secondary h-11 w-full text-[14px]">
              Browse free components
            </Link>
          }
        />
        <Card
          featured
          order={1}
          name="Pro"
          price={sale ? prices[pro] : null}
          was={list[pro]}
          note={cadence === "lifetime" ? <LaunchNote className="mt-3 text-[14px] font-medium text-site-fg" /> : null}
          suffix={suffix}
          blurb={wanted ? `${wanted.name} and every other component, for one person.` : "Every component, including the showpieces. For one person."}
          features={features.pro}
          cta={
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => checkout(pro)}
              aria-busy={busy === pro}
              className="site-btn site-btn-accent h-11 w-full text-[14px]"
            >
              {busy === pro && <Spinner />}
              {busy === pro ? "Opening checkout…" : `Get Pro ${cadence === "lifetime" ? "for life" : "yearly"}`}
            </button>
          }
        />
        <Card
          order={2}
          name="Team"
          price={sale ? prices[team] : null}
          was={list[team]}
          note={cadence === "lifetime" ? <LaunchNote plan="team-lifetime" className="mt-3 text-[14px] font-medium text-site-fg" /> : null}
          suffix={suffix}
          blurb="Pro for up to 10 people, one invoice."
          features={features.team}
          cta={
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => checkout(team)}
              aria-busy={busy === team}
              className="site-btn site-btn-secondary h-11 w-full text-[14px]"
            >
              {busy === team && <Spinner />}
              {busy === team ? "Opening checkout…" : "Get Team"}
            </button>
          }
        />
      </div>
      {error && (
        <p role="alert" className="site-rise mx-auto mt-6 max-w-xl rounded-xl border border-site-danger/30 bg-site-danger/10 px-5 py-3 text-center text-[14px] text-site-danger">
          {error}
        </p>
      )}
    </div>)
  );
}

function Card({
  order,
  name,
  price,
  was,
  note,
  suffix,
  blurb,
  features,
  cta,
  featured = false,
}: {
  order: number;
  name: string;
  /** Null until the server has said what it costs today. */
  price: number | null;
  /** The full price, struck through while the launch price is lower. */
  was?: number;
  note?: React.ReactNode;
  suffix: string;
  blurb: string;
  features: string[];
  cta: React.ReactNode;
  featured?: boolean;
}) {
  const { localize } = useSiteI18n();

  const reduce = useReducedMotion();
  return (
    localize(<div
      className={`site-in relative flex flex-col rounded-[28px] p-7 sm:p-9 ${featured ? "site-plan-pro max-lg:order-first" : "site-plan"}`}
      style={step(CARD_STEP + order)}
    >
      {featured && (
        <span className="absolute right-6 top-7 site-pro rounded-full px-3 py-1 text-[13px] font-medium sm:right-8 sm:top-8">
          Everything
        </span>
      )}
      <h3 className="text-[15px] font-medium text-site-fg">{name}</h3>
      <p className="mt-4 flex items-baseline gap-2">
        {/* Counts up on first view, then tweens whenever the billing toggle changes it. */}
        <span className="text-5xl font-semibold tracking-[-0.05em] text-site-fg">
          {price === null ? <span className="invisible">$00</span> : <>$<CountUp value={price} delay={0.45 + order * 0.06} /></>}
        </span>
        {price !== null && was !== undefined && was > price && <s className="site-rise text-[20px] tracking-[-0.03em] text-site-fg-3">{`$${was}`}</s>}
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={suffix}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, filter: "blur(2px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="text-[14px] text-site-fg-2"
          >
            {suffix}
          </motion.span>
        </AnimatePresence>
      </p>
      {note}
      <p className="mt-3 text-[14px] leading-relaxed text-site-fg-2 lg:min-h-[2lh]">{blurb}</p>
      <div className="mt-7">{cta}</div>
      <ul className="mt-7 flex-1 space-y-3 border-t border-site-ink/[0.07] pt-7">
        {/* Lines are keyed by position so a cadence switch cross-fades the one that changes, in place. */}
        {features.map((f, j) => (
          <li key={j} className="site-in flex gap-3 text-[14px] text-site-fg-2" style={step(CARD_STEP + order + FEATURE_LAG + j)}>
            <svg viewBox="0 0 16 16" className={`mt-0.5 size-4 shrink-0 ${featured ? "text-site-fg" : "text-site-fg-3"}`} fill="none" aria-hidden="true">
              <path d="M3 8.5l3 3 7-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span key={f} className="site-rise">
              {f}
            </span>
          </li>
        ))}
      </ul>
    </div>)
  );
}

function Spinner() {
  const { localize } = useSiteI18n();

  return localize(<span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-[1.5px] border-current border-r-transparent opacity-70" />);
}
