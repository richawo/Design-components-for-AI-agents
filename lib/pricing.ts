import type { Plan } from "./license";

/** Edit prices here. Stripe price ids come from env so test and live can differ. */
export const PLANS: {
  id: Plan;
  name: string;
  price: number;
  cadence: "year" | "once";
  seats: number;
  stripePriceEnv: string;
  mode: "subscription" | "payment";
}[] = [
  { id: "pro-yearly", name: "Pro yearly", price: 99, cadence: "year", seats: 1, stripePriceEnv: "STRIPE_PRICE_PRO_YEARLY", mode: "subscription" },
  { id: "pro-lifetime", name: "Pro lifetime", price: 179, cadence: "once", seats: 1, stripePriceEnv: "STRIPE_PRICE_PRO_LIFETIME", mode: "payment" },
  { id: "team-yearly", name: "Team yearly", price: 299, cadence: "year", seats: 10, stripePriceEnv: "STRIPE_PRICE_TEAM_YEARLY", mode: "subscription" },
  { id: "team-lifetime", name: "Team lifetime", price: 499, cadence: "once", seats: 10, stripePriceEnv: "STRIPE_PRICE_TEAM_LIFETIME", mode: "payment" },
];

export const planById = (id: string) => PLANS.find((p) => p.id === id);

/**
 * The launch prices. Each step lasts until that many lifetime licences, Pro and Team together, have
 * sold since LAUNCH_FROM; after the last one the prices in PLANS return. Sales alone move the price,
 * so the number left that the site shows is always the real one.
 *
 * Every price needs its own Stripe price, in the plan's variable with the price on the end:
 * STRIPE_PRICE_PRO_LIFETIME_49.
 */
export const LAUNCH_FROM = Date.UTC(2026, 11, 23);
type LaunchPlan = "pro-lifetime" | "team-lifetime";
export const LAUNCH_STEPS: ({ until: number } & Record<LaunchPlan, number>)[] = [
  { until: 50, "pro-lifetime": 49, "team-lifetime": 149 },
  { until: 150, "pro-lifetime": 79, "team-lifetime": 229 },
  { until: 300, "pro-lifetime": 129, "team-lifetime": 349 },
];

export type Sale = {
  /** What each plan costs now. */
  prices: Record<Plan, number>;
  /** Null once the launch is over. */
  launch: { left: number; of: number; next: Record<LaunchPlan, number> } | null;
};

export function saleAt(sold: number): Sale {
  const prices = Object.fromEntries(PLANS.map((plan) => [plan.id, plan.price])) as Sale["prices"];
  const index = LAUNCH_STEPS.findIndex((step) => sold < step.until);
  if (index < 0) return { prices, launch: null };
  const step = LAUNCH_STEPS[index], after = LAUNCH_STEPS[index + 1];
  const next = { "pro-lifetime": after?.["pro-lifetime"] ?? prices["pro-lifetime"], "team-lifetime": after?.["team-lifetime"] ?? prices["team-lifetime"] };
  return {
    prices: { ...prices, "pro-lifetime": step["pro-lifetime"], "team-lifetime": step["team-lifetime"] },
    launch: { left: step.until - sold, of: step.until - (LAUNCH_STEPS[index - 1]?.until ?? 0), next },
  };
}

/** Every price a plan has been or will be sold at, with the variable that holds its Stripe price. */
export function stripePrices(plan: (typeof PLANS)[number]) {
  const launch = plan.id === "pro-lifetime" || plan.id === "team-lifetime" ? LAUNCH_STEPS.map((step) => step[plan.id as LaunchPlan]) : [];
  return [{ price: plan.price, env: plan.stripePriceEnv }, ...launch.map((price) => ({ price, env: `${plan.stripePriceEnv}_${price}` }))];
}
