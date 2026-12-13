export interface BusinessSettingsDTO {
  id: number;
  legal_business_name: string;
  store_display_name: string;
  logo_url?: string | null;
  brand_colors: Record<string, string>;
  store_description?: string | null;
  contact_number: string;
  whatsapp_number: string;
  business_email: string;
  physical_address: string;
  state: string;
  district: string;
  city: string;
  pin_code: string;
  gstin?: string | null;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  ai_assistant_enabled: boolean;
}

export interface CategoryDTO {
  id: number;
  parent_id?: number | null;
  name: string;
  slug: string;
  description?: string | null;
  image_url?: string | null;
  icon_name?: string | null;
  display_order: number;
  is_featured: boolean;
  subcategories: CategoryDTO[];
}

export interface ProductVariantDTO {
  id: number;
  sku: string;
  title: string;
  colour?: string | null;
  size?: string | null;
  mrp: number;
  selling_price: number;
  wholesale_price?: number | null;
  available_stock: number;
}

export interface ProductDTO {
  id: number;
  name: string;
  slug: string;
  sku: string;
  category_id: number;
  category_name?: string | null;
  brand_name?: string | null;
  short_description?: string | null;
  description?: string | null;
  product_type: string;
  is_customizable: boolean;
  mrp: number;
  selling_price: number;
  wholesale_price?: number | null;
  discount_percentage: number;
  gst_rate: number;
  rating_avg: number;
  rating_count: number;
  in_stock: boolean;
  available_stock: number;
  images: { id: number; url: string; alt_text?: string | null; is_primary: boolean }[];
  variants: ProductVariantDTO[];
}

export interface CartDTO {
  cart_id: number;
  guest_token?: string | null;
  items: {
    id: number;
    product_id: number;
    variant_id: number;
    product_name: string;
    slug: string;
    sku: string;
    variant_title: string;
    quantity: number;
    unit_price: number;
    tax_amount: number;
    line_total: number;
  }[];
  coupon?: { code: string; discount_amount: number } | null;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  delivery_charge: number;
  total_amount: number;
}
