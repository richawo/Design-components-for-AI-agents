import { commerceEnv, commerceFailure } from "@/lib/commerce/env";
import { currentSale } from "@/lib/commerce/sale";

export const dynamic = "force-dynamic";

/** Public: what Pro and Team cost now, and how many are left at that price. */
export async function GET() {
  try {
    return Response.json(await currentSale(await commerceEnv()), { headers: { "Cache-Control": "public, max-age=30" } });
  } catch (error) {
    return commerceFailure(error);
  }
}
