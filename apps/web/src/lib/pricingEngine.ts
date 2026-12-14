export type PriceStatus = "configured" | "price_unavailable";

export interface CouponRule {
  code: string;
  discount_type: "percentage" | "flat" | "free_delivery";
  discount_value: number;
  min_order_amount: number;
  max_discount_amount?: number;
  description: string;
}

export const STORE_COUPONS: CouponRule[] = [
  {
    code: "WELCOME10",
    discount_type: "percentage",
    discount_value: 10,
    min_order_amount: 299,
    max_discount_amount: 200,
    description: "10% off up to ₹200 on orders ₹299+",
  },
  {
    code: "SAVE50",
    discount_type: "flat",
    discount_value: 50,
    min_order_amount: 499,
    description: "Flat ₹50 off on orders ₹499+",
  },
  {
    code: "FREESHIP",
    discount_type: "free_delivery",
    discount_value: 40,
    min_order_amount: 199,
    description: "Free home delivery on orders ₹199+",
  },
];

export function toPaise(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

export function fromPaise(paise: number): number {
  return Number((Math.max(0, paise) / 100).toFixed(2));
}

export function normalizeProductPricing<T extends Record<string, any>>(product: T): T {
  const selling = Number(product.selling_price || 0);
  const mrp = Number(product.mrp || 0);
  const configured = Number.isFinite(selling) && selling > 0;
  const effectiveMrp = configured ? Math.max(mrp, selling) : 0;
  const discountPaise = configured ? Math.max(0, toPaise(effectiveMrp) - toPaise(selling)) : 0;
  const discountPercentage =
    configured && effectiveMrp > selling
      ? Math.round((discountPaise / toPaise(effectiveMrp)) * 100)
      : 0;

  const normalizedVariants = Array.isArray(product.variants)
    ? product.variants.map((v: any) => {
        const vSelling = Number(v.selling_price || 0);
        const vMrp = Number(v.mrp || 0);
        const vConfigured = Number.isFinite(vSelling) && vSelling > 0;
        const vEffMrp = vConfigured ? Math.max(vMrp, vSelling) : 0;
        return {
          ...v,
          mrp: vEffMrp,
          selling_price: vConfigured ? vSelling : 0,
          price_status: (vConfigured ? "configured" : "price_unavailable") as PriceStatus,
        };
      })
    : [];

  return {
    ...product,
    mrp: effectiveMrp,
    selling_price: configured ? selling : 0,
    discount_amount: fromPaise(discountPaise),
    discount_percentage: discountPercentage,
    price_status: (configured ? "configured" : "price_unavailable") as PriceStatus,
    currency: "INR",
    variants: normalizedVariants,
  };
}

export interface OrderPricingLine {
  unit_price: number;
  quantity: number;
  gst_rate: number;
}

export function calculateOrderTotals(
  lines: OrderPricingLine[],
  couponCode?: string | null,
  fulfilmentType: string = "home_delivery"
) {
  let subtotalPaise = 0;
  let taxPaise = 0;

  for (const line of lines) {
    const linePaise = toPaise(line.unit_price) * Math.max(1, line.quantity);
    const rate = Number.isFinite(line.gst_rate) ? line.gst_rate : 18;
    const lineTaxPaise = Math.round((linePaise * rate) / 100);
    subtotalPaise += linePaise;
    taxPaise += lineTaxPaise;
  }

  let deliveryPaise =
    fulfilmentType === "store_pickup"
      ? 0
      : subtotalPaise > 0 && subtotalPaise < 49900
      ? 4000
      : 0;

  let discountPaise = 0;
  let appliedCoupon: { code: string; description: string } | null = null;

  if (couponCode) {
    const normalizedCode = couponCode.trim().toUpperCase();
    const rule = STORE_COUPONS.find((c) => c.code === normalizedCode);
    if (rule && subtotalPaise >= toPaise(rule.min_order_amount)) {
      appliedCoupon = { code: rule.code, description: rule.description };
      if (rule.discount_type === "percentage") {
        discountPaise = Math.round((subtotalPaise * rule.discount_value) / 100);
        if (rule.max_discount_amount) {
          discountPaise = Math.min(discountPaise, toPaise(rule.max_discount_amount));
        }
      } else if (rule.discount_type === "flat") {
        discountPaise = Math.min(subtotalPaise, toPaise(rule.discount_value));
      } else if (rule.discount_type === "free_delivery") {
        deliveryPaise = 0;
      }
    }
  }

  const totalPaise = Math.max(0, subtotalPaise - discountPaise + taxPaise + deliveryPaise);

  return {
    coupon: appliedCoupon,
    subtotal: fromPaise(subtotalPaise),
    discount_amount: fromPaise(discountPaise),
    tax_amount: fromPaise(taxPaise),
    delivery_charge: fromPaise(deliveryPaise),
    total_amount: fromPaise(totalPaise),
    currency: "INR",
  };
}
