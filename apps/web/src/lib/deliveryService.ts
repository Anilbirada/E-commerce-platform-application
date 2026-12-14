import crypto from "crypto";
import { cookies } from "next/headers";

export const DELIVERY_AREAS_COOKIE = "rsr_delivery_areas";
export const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;

export interface ServiceableArea {
  pin_code: string;
  area_name: string;
  city: string;
  district: string;
  state: string;
  is_serviceable: boolean;
  base_charge: number;
  free_shipping_above: number | null;
  min_order_amount: number;
  estimated_days: string;
  cod_available: boolean;
  store_pickup_available: boolean;
}

const DEFAULT_AREAS: ServiceableArea[] = [
  {
    pin_code: "560001",
    area_name: "MG Road & Central Store Zone",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 40,
    free_shipping_above: 499,
    min_order_amount: 0,
    estimated_days: "Same day - 1 day",
    cod_available: true,
    store_pickup_available: true,
  },
  {
    pin_code: "560002",
    area_name: "City Market & Chickpet",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 40,
    free_shipping_above: 499,
    min_order_amount: 0,
    estimated_days: "1-2 days",
    cod_available: true,
    store_pickup_available: true,
  },
  {
    pin_code: "560034",
    area_name: "Koramangala",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 40,
    free_shipping_above: 499,
    min_order_amount: 0,
    estimated_days: "1-2 days",
    cod_available: true,
    store_pickup_available: true,
  },
  {
    pin_code: "560038",
    area_name: "Indiranagar",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 40,
    free_shipping_above: 499,
    min_order_amount: 0,
    estimated_days: "1-2 days",
    cod_available: true,
    store_pickup_available: true,
  },
  {
    pin_code: "560076",
    area_name: "Bannerghatta Road & BTM",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 45,
    free_shipping_above: 599,
    min_order_amount: 0,
    estimated_days: "1-3 days",
    cod_available: true,
    store_pickup_available: true,
  },
  {
    pin_code: "560100",
    area_name: "Electronic City",
    city: "Bengaluru",
    district: "Bengaluru Urban",
    state: "Karnataka",
    is_serviceable: true,
    base_charge: 50,
    free_shipping_above: 699,
    min_order_amount: 0,
    estimated_days: "2-3 days",
    cod_available: true,
    store_pickup_available: true,
  },
];

let memoryAreas: ServiceableArea[] | null = null;

function getSecret(): string {
  return (
    process.env.VERCEL_AUTH_SECRET ||
    process.env.JWT_SECRET_KEY ||
    process.env.VERCEL_ADMIN_PASSWORD ||
    "rsr-enterprise-default-hmac-key-2026"
  );
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function isValidIndianPin(pin: string): boolean {
  return INDIAN_PIN_REGEX.test(pin.trim());
}

export async function loadDeliveryAreas(): Promise<ServiceableArea[]> {
  const store = await cookies();
  const raw = store.get(DELIVERY_AREAS_COOKIE)?.value;
  if (raw && raw.includes(".")) {
    const [b64, sig] = raw.split(".");
    if (b64 && sig && sign(b64) === sig) {
      try {
        const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
        if (Array.isArray(parsed)) {
          memoryAreas = parsed;
          return parsed;
        }
      } catch {
        // fallback to memory/default
      }
    }
  }
  return memoryAreas || DEFAULT_AREAS;
}

export function encodeDeliveryAreas(areas: ServiceableArea[]): string {
  memoryAreas = areas;
  const b64 = Buffer.from(JSON.stringify(areas), "utf8").toString("base64url");
  return `${b64}.${sign(b64)}`;
}

export async function checkPinServiceability(rawPin: string) {
  const pin = String(rawPin || "").trim();
  if (!isValidIndianPin(pin)) {
    return {
      valid_format: false,
      pin_code: pin,
      serviceable: false,
      store_pickup_available: true,
      message: "Please enter a valid 6-digit PIN code.",
    };
  }

  const areas = await loadDeliveryAreas();
  const match = areas.find((a) => a.pin_code === pin && a.is_serviceable);
  if (!match) {
    return {
      valid_format: true,
      pin_code: pin,
      serviceable: false,
      store_pickup_available: true,
      message: "Unable to deliver the product to this location. Please change the PIN code.",
    };
  }

  return {
    valid_format: true,
    pin_code: match.pin_code,
    serviceable: true,
    area_name: match.area_name,
    city: match.city,
    district: match.district,
    state: match.state,
    base_charge: match.base_charge,
    free_shipping_above: match.free_shipping_above,
    min_order_amount: match.min_order_amount,
    estimated_days: match.estimated_days,
    cod_available: match.cod_available,
    store_pickup_available: match.store_pickup_available,
    message: "Great! Delivery is available at your location.",
  };
}
