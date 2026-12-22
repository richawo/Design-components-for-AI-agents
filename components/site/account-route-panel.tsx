"use client";

import { useSearchParams } from "next/navigation";
import { AccountPanel } from "./account-panel";
import { useSiteI18n } from "./site-i18n";
import { planById } from "@/lib/pricing";

/** URL options affect presentation; authenticated data is fetched by AccountPanel. */
export function AccountRoutePanel() {
  const query = useSearchParams();
  const single = (key: string) => {
    const values = query.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  return <AccountPanel welcome={single("welcome") === "1"} pending={single("pending") === "1"} plan={single("plan")} />;
}

/** Someone sent here by a buy button is checking out, not visiting an account they already have. */
export function AccountHeading() {
  const { localize } = useSiteI18n();
  const buying = !!planById(useSearchParams().get("plan") ?? "");
  return localize(
    <>
      <p className="site-in text-[13px] text-site-fg-3">{buying ? "Checkout" : "Account"}</p>
      <h1 className="site-in mt-4 text-[clamp(2.5rem,1.6rem+3.4vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.05em] [--i:1]">{buying ? "One step to Pro." : "Your licence."}</h1>
    </>,
  );
}
