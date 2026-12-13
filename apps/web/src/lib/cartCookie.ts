import { cookies } from "next/headers";
import { catalogueData } from "@/lib/snapshotStore";

export const CART_COOKIE = "rsr_vercel_cart";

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
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function buildCartResponse(items: CookieItem[]) {
  let subtotal = 0;
  let taxTotal = 0;
  const detailed = items
    .map((ci) => {
      const prod = catalogueData.products.find((p) => p.id === ci.product_id);
      if (!prod) return null;
      const v = prod.variants?.find((x: any) => x.id === ci.variant_id) || prod.variants?.[0];
      const unitPrice = Number(v?.selling_price ?? prod.selling_price ?? 0);
      const lineTotal = unitPrice * ci.quantity;
      const lineTax = Number(((lineTotal * Number(prod.gst_rate || 18)) / 100).toFixed(2));
      subtotal += lineTotal;
      taxTotal += lineTax;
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
        gst_rate: prod.gst_rate,
        tax_amount: lineTax,
        line_total: lineTotal,
        saved_for_later: false,
      };
    })
    .filter(Boolean);

  const deliveryCharge = subtotal > 0 && subtotal < 499 ? 40 : 0;
  return {
    cart_id: 1,
    guest_token: "vercel-cookie-cart",
    items: detailed,
    saved_for_later: [],
    coupon: null,
    subtotal,
    discount_amount: 0,
    tax_amount: Number(taxTotal.toFixed(2)),
    delivery_charge: deliveryCharge,
    total_amount: Number((subtotal + taxTotal + deliveryCharge).toFixed(2)),
  };
}
