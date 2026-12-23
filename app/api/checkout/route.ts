import { requireUser } from "@/lib/commerce/auth";
import { PriceMoved, startCheckout } from "@/lib/commerce/billing";
import { requestDevice, trackServer } from "@/lib/analytics/server";
import { planById } from "@/lib/pricing";
import { CommerceError, commerceEnv, commerceFailure, privateJson, requireSameOrigin } from "@/lib/commerce/env";

export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const { plan, price } = await req.json() as { plan?: string; price?: number };
    if (typeof plan !== "string") throw new CommerceError(400, "Choose a plan.");
    const env = await commerceEnv();
    let user;
    try { user = await requireUser(env, req); }
    catch (error) {
      if (error instanceof CommerceError && error.status === 401) return privateJson({ error: "Sign in to continue.", signInUrl: `/account?plan=${encodeURIComponent(plan)}` }, 401);
      throw error;
    }
    const url = await startCheckout(env, user, plan, undefined, typeof price === "number" ? price : undefined);
    const chosen = planById(plan);
    await trackServer("checkout_session_created", { userId: user.id, deviceId: requestDevice(req) }, { plan, price: price ?? chosen?.price ?? null, mode: chosen?.mode ?? null });
    return privateJson({ url });
  } catch (error) {
    if (error instanceof PriceMoved) return privateJson({ error: error.message, sale: error.sale }, error.status);
    return commerceFailure(error);
  }
}
