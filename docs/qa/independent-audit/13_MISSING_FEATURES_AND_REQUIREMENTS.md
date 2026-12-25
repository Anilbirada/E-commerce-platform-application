# 13. Missing Features & Unimplemented Requirements
## ADHYA FANCY GENERAL STORE — Independent QA Audit

Per Section 7 of the QA mandate, unimplemented requirements are tracked separately from defects so engineering can prioritize them cleanly.

| ID | Module | Missing Requirement | Current State | Business Impact |
|---|---|---|---|---|
| **MF-01** | Product Images | Persistent Cloud Object Storage (Cloudinary / S3 / Vercel Blob) for admin uploads | Currently saves to Render ephemeral local disk (wiped on restart/deploy) | Critical for production product & custom gift image durability |
| **MF-02** | Product Images | Drag-and-drop / explicit product image reordering (`TC049`) | `display_order` DB column exists, but no UI or API reorder endpoint | Medium — admins can only set primary or delete |
| **MF-03** | Invoices | Customer-facing Invoice PDF download on `/account` (`TC210`, `TC220`) | Admin-only endpoint (`/api/v1/admin/invoices/{id}/pdf`) | High — customers expect self-service GST/retail invoice downloads |
| **MF-04** | Navigation | Mobile & Tablet Hamburger Drawer (`TC317–TC323`) | Top links hidden below `lg` breakpoint with no drawer menu | Medium — `Custom Gifts`, `Wholesale`, `Contact`, `Wishlist` hidden on mobile/tablet |
| **MF-05** | Customer Support | Dedicated Customer Support Ticket UI (`/support` or `/account` tab) | Backend `/api/v1/support/tickets` exists, but no customer UI page | Medium — customers cannot open/track tickets online |
| **MF-06** | Auth / Notifications | Live SMS / Email OTP & Order Notification Gateway (MSG91/Twilio/SMTP) | `OTP_TEST_MODE` only; no production SMS/SMTP credentials configured | Medium — mobile OTP login & automated order emails inactive in prod |
| **MF-07** | Payments | Online Card / NetBanking / Razorpay Checkout UI (`TC183–TC185`) | Intentionally removed from Checkout UI per client decision (`"i dont want razor"`) | N/A (Client-directed exclusion; UPI QR + COD active) |
| **MF-08** | Storefront UX | Custom Branded `not-found.tsx` (404 Page) | Falls back to Next.js default dark 404 block | Low — visual polish |
| **MF-09** | Infrastructure | Always-On Asia-Region Backend Hosting (Singapore/Mumbai) + Managed Redis | Render free/starter Oregon instance (~700ms RTT from India + 15-min idle sleep) | Medium — eliminates remaining interactive API cold starts & latency |
