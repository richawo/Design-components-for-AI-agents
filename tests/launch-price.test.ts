import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { commerceFixture } from "./commerce-db";
import { APP, planForPrice, PriceMoved, startCheckout } from "@/lib/commerce/billing";
import { currentSale } from "@/lib/commerce/sale";
import { LAUNCH_FROM, PLANS, saleAt, stripePrices } from "@/lib/pricing";
import type { CommerceEnv } from "@/lib/commerce/env";

function shop() {
  const { env, sql } = commerceFixture();
  for (const plan of PLANS) for (const { price, env: name } of stripePrices(plan)) (env as unknown as Record<string, string>)[name] = `price_${plan.id}_${price}`;
  sql.prepare("INSERT INTO users VALUES (?, ?, ?, ?)").run("usr", "buyer@example.invalid", "cus", Date.now());
  const sell = (count: number, plan = "pro-lifetime", at = LAUNCH_FROM + 1) => {
    for (let i = 0; i < count; i++) {
      const id = crypto.randomUUID();
      sql.prepare("INSERT INTO licences(id, user_id, checkout_session_id, stripe_customer_id, plan, seats, status, created_at, updated_at) VALUES (?, 'usr', ?, 'cus', ?, 1, 'refunded', ?, ?)").run(id, id, plan, at, at);
    }
  };
  const create = vi.fn(async (params: Stripe.Checkout.SessionCreateParams) => ({ id: "cs", url: `https://checkout.stripe.com/${params.line_items![0].price}` }));
  const stripe = {
    prices: { retrieve: vi.fn(async (id: string) => { const [, plan, amount] = id.match(/^price_(.+)_(\d+)$/)!; return { active: true, currency: "usd", unit_amount: Number(amount) * 100, recurring: null, metadata: { plan }, product: { metadata: { app: APP } } }; }) },
    customers: { retrieve: vi.fn(async () => ({ id: "cus", metadata: { app: APP, user_id: "usr" } })) },
    checkout: { sessions: { create, retrieve: vi.fn(), expire: vi.fn() } },
  } as unknown as Stripe;
  return { env, sql, sell, stripe, create, user: { id: "usr", email: "buyer@example.invalid", stripe_customer_id: "cus" } };
}

describe("launch prices", () => {
  it("steps up on the sale that fills each step, and ends at the full price", () => {
    const at = (sold: number) => { const { prices, launch } = saleAt(sold); return [prices["pro-lifetime"], prices["team-lifetime"], launch?.left ?? null, launch?.next["pro-lifetime"] ?? null]; };
    expect(at(0)).toEqual([49, 149, 50, 79]);
    expect(at(49)).toEqual([49, 149, 1, 79]);
    expect(at(50)).toEqual([79, 229, 100, 129]);
    expect(at(150)).toEqual([129, 349, 150, 179]);
    expect(at(299)).toEqual([129, 349, 1, 179]);
    expect(at(300)).toEqual([179, 499, null, null]);
  });

  it("counts lifetime purchases since the launch, refunds included, and nothing else", async () => {
    const f = shop();
    f.sell(30); f.sell(19, "team-lifetime"); f.sell(40, "pro-yearly"); f.sell(40, "pro-lifetime", LAUNCH_FROM - 1);
    expect((await currentSale(f.env)).launch?.left).toBe(1);
    f.sell(1);
    expect((await currentSale(f.env)).prices["pro-lifetime"]).toBe(79);
    f.sql.close();
  });

  it("charges the price of the moment, and never more than the buyer was shown", async () => {
    const f = shop();
    expect(await startCheckout(f.env, f.user, "pro-lifetime", f.stripe, 49)).toContain("price_pro-lifetime_49");
    expect(f.create.mock.calls[0][0].branding_settings?.display_name).toBe("Design for AI");
    expect(String(f.create.mock.calls[0][0].custom_text?.submit && f.create.mock.calls[0][0].custom_text.submit.message)).toContain("/docs/terms");
    f.sql.prepare("DELETE FROM checkout_requests").run();
    f.sell(50);
    await expect(startCheckout(f.env, f.user, "pro-lifetime", f.stripe, 49)).rejects.toBeInstanceOf(PriceMoved);
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(await startCheckout(f.env, f.user, "pro-lifetime", f.stripe, 79)).toContain("price_pro-lifetime_79");
    f.sql.close();
  });

  it("recognises every price it has ever sold at, and has each one configured for production", () => {
    const f = shop();
    const wrangler = fs.readFileSync("wrangler.jsonc", "utf8");
    for (const plan of PLANS) for (const { price, env: name } of stripePrices(plan)) {
      expect(planForPrice(f.env as CommerceEnv, `price_${plan.id}_${price}`)?.id).toBe(plan.id);
      expect(wrangler).toMatch(new RegExp(`"${name}": "price_\\w+"`));
    }
    f.sql.close();
  });
});
