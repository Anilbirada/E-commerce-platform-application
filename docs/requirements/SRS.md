# Software Requirements Specification (SRS)
## RSR Technologies — Enterprise E-Commerce & Digital Retail Management Platform

**Project Name:** [CLIENT TO CONFIRM]  
**Development Company:** RSR Technologies  
**Business Model:** Single-store physical retail digitization with B2C & B2B capabilities (scalable to multi-branch)  
**Primary Market:** India | **Currency:** INR (₹) | **Timezone:** Asia/Kolkata  

---

## 1. Existing System Assessment
- **Repository State:** Greenfield (`e:\E commerce application beng` was empty at project start).
- **Target Architecture:** Monorepo (`apps/web`, `apps/mobile`, `apps/api-gateway`, `apps/backend`, `packages/*`, `infrastructure/*`, `docs/*`).

## 2. Client Onboarding Configuration (Pending Client Input)
All client-specific details are stored dynamically in the `business_settings` table and editable via the Admin Portal. No business details are hardcoded.
- Legal / Display Name, Logo, Brand Colours, Store Description
- Owner Name, Contact Number, WhatsApp Number, Business Email
- Physical Address (State, District, City, PIN Code), GSTIN, Registration Details
- Opening/Closing Hours, Weekly Holidays, Pickup Instructions, Delivery PIN Codes
- Payment Gateway Credentials (Razorpay / Cashfree), Shipping Partner, Policies

## 3. Functional Scope
1. **Dynamic Product Catalogue (16 Primary Categories):** Bangles & Fashion Accessories; Beauty & Personal Care; Daily Home Needs & Hygiene; Pooja & Devotional; Groceries, Masala & Snacks; Stationery & Writing; Paper, Books & Office; Arts, Crafts & School Projects; Printing, Xerox & Document Services; Customized Gifts & Photo Printing; Tailoring & Sewing; Mobile Accessories & Electronics; Household & Utility; Children's Toys & Educational; Gift Wrapping & Celebration; Festival & Traditional.
2. **Customer E-Commerce Storefront:** Discovery, search, 16-category navigation, filters, sorting, variants, wishlist, persistent/guest cart, multi-step checkout (Home Delivery / Store Pickup, UPI/Cards/NetBanking/Wallets/COD), order tracking, returns/cancellations.
3. **Customized Printing & Gift Design Studio:** Interactive canvas editor (upload photo/logo/artwork, text, fonts, colors, move/resize/rotate, product color/size, digital representation preview), approval & revision workflow, private S3/object storage.
4. **Online Xerox & Printing Order System:** Upload PDF/DOCX/JPG/PNG, configure B&W/Colour, A4/A3, copies, single/double-sided, paper type, binding, lamination; configurable pricing engine + manual quote fallback; dedicated Printing Staff Dashboard.
5. **Admin & Shop Management Portal:** Real-time DB analytics, Product/Category/Brand/Variant CRUD, Auditable Inventory Ledger, Suppliers & Purchase Orders, Retail/Wholesale/Bulk pricing, Order/Return/Refund management, Coupons & Offers, GST & Financial Reports, 13-role RBAC with audit logs.
6. **Delivery & Fulfilment:** PIN code serviceability, delivery charges, partner/staff assignment, proof of delivery, store pickup verification.
7. **B2B & Corporate Ordering:** Business registration with GSTIN, wholesale pricing, MOQ, bulk quotation requests, negotiated quotes, PO references, bulk invoicing.
8. **AI Shopping Assistant (Modular):** Toggleable feature flag; natural-language search, recommendations, FAQ & order-status assistance (authenticated ownership check), grounded strictly in verified DB/catalogue data.
9. **Mobile Application:** React Native (Expo) sharing API contracts and backend with web.
