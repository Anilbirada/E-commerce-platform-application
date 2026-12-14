import { cookies } from "next/headers";
import { catalogueData } from "@/lib/snapshotStore";
import { calculateOrderTotals, fromPaise, toPaise } from "@/lib/pricingEngine";

export const CART_COOKIE = "rsr_vercel_cart";
export const COUPON_COOKIE = "rsr_vercel_coupon";

export interface CookieItem {
  id: number;
  product_id: number;
  variant_id: number;
  quantity: number;
}

export async function readCartCookie(): Promise<CookieItem[]> {
  const store = await cookies();
  const raw = store.get(CART_COOKIE)?.value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function readCouponCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(COUPON_COOKIE)?.value || null;
}

export function buildCartResponse(
  items: CookieItem[],
  couponCode?: string | null,
  fulfilmentType: string = "home_delivery"
) {
  const detailed = items
    .map((ci) => {
      const prod = catalogueData.products.find((p) => p.id === ci.product_id);
      if (!prod) return null;
      const v = prod.variants?.find((x: any) => x.id === ci.variant_id) || prod.variants?.[0];
      const unitPrice = Number(v?.selling_price ?? prod.selling_price ?? 0);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) return null;
      const linePaise = toPaise(unitPrice) * ci.quantity;
      const gstRate = Number(prod.gst_rate ?? 18);
      const lineTax = fromPaise(Math.round((linePaise * gstRate) / 100));
      return {
        id: ci.id,
        product_id: prod.id,
        variant_id: v?.id || ci.variant_id,
        product_name: prod.name,
        slug: prod.slug,
        sku: v?.sku || prod.sku,
        variant_title: v?.title || "Standard",
        image_url: prod.images?.[0]?.url || null,
        quantity: ci.quantity,
        unit_price: unitPrice,
        gst_rate: gstRate,
        tax_amount: lineTax,
        line_total: fromPaise(linePaise),
        saved_for_later: false,
      };
    })
    .filter(Boolean) as any[];

  const totals = calculateOrderTotals(
    detailed.map((d) => ({
      unit_price: d.unit_price,
      quantity: d.quantity,
      gst_rate: d.gst_rate,
    })),
    couponCode,
    fulfilmentType
  );

  return {
    cart_id: 1,
    guest_token: "vercel-cookie-cart",
    items: detailed,
    saved_for_later: [],
    ...totals,
  };
}
