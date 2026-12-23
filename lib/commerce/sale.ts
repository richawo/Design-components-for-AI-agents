import "server-only";
import { LAUNCH_FROM, saleAt } from "@/lib/pricing";
import type { CommerceEnv } from "./env";

/** Today's prices. Counts purchases, not live licences, so a refund never lowers the price again. */
export async function currentSale(env: Pick<CommerceEnv, "COMMERCE_DB">) {
  const row = await env.COMMERCE_DB.prepare("SELECT count(*) AS sold FROM licences WHERE plan IN ('pro-lifetime', 'team-lifetime') AND created_at>=?")
    .bind(LAUNCH_FROM).first<{ sold: number }>();
  if (!row) throw new Error("Sales count unavailable");
  return saleAt(row.sold);
}
