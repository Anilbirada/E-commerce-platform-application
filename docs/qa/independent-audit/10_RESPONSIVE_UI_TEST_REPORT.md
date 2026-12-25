# 10. Responsive & UI/UX Test Report
## ADHYA FANCY GENERAL STORE — Independent QA Audit

- **Viewports Tested in Live Browser (`https://adhya-fancy-and-general-store.vercel.app`)**:
  - Desktop: `1440×900`
  - Tablet: `768×1024`
  - Mobile: `390×844`
  - Small Mobile: `360×800`

## 1. Viewport Matrix

| Viewport | Horizontal Overflow | Header / Navigation | Product Grid | Bottom Nav / AI Widget | Verdict |
|---|---|---|---|---|---|
| **Desktop (`1440×900`)** | None | All top links + search + category strip visible (auth flicker bug `BUG-019`) | 4-col home / 3-col `/products` aligned | AI button bottom-right clean | **PARTIAL** |
| **Tablet (`768×1024`)** | None (`752.8px / 768px`) | Top links (`Printing`, `Custom Gifts`, `Wholesale`, `Contact`) & `Deliver to` hidden with **no hamburger menu**; search placeholder clips | 2-col product grid clean | AI button (`48×48`) bottom-right clean | **FAIL (`BUG-027`)** |
| **Mobile (`390×844`)** | None (`375.2px / 390px`) | Top announcement bar truncates; `Custom Gifts`, `Wholesale`, `Contact`, `Wishlist`, `Deliver to` unreachable (no hamburger menu) | 1-col product cards readable | Bottom nav (`54.8px`) clean; AI button (`44×44`) clears bottom nav by **`23.2px`**; **but `Home` stays highlighted pink on `/products`** | **FAIL (`BUG-027`)** |
| **Small Mobile (`360×800`)** | None (`344.8px / 360px`) | Same missing hamburger menu; announcement bar truncates aggressively (`"... — P..."`) | Readable, no clipping | Bottom nav clean; AI button clears bottom nav by `23.2px`; stuck `Home` highlight | **FAIL (`BUG-027`)** |

## 2. Additional UI/UX Defects Observed
1. **Broken Image Placeholders (`BUG-017`)**: Admin Products table shows broken `<img>` alt-text icons; Customer `/products` & `/categories/stationery-writing-materials` show generic blue studio SVG shapes instead of uploaded photos.
2. **Residual Branding & Greeting Mismatch (`BUG-028`)**: Admin sidebar footer says `"RSR Technologies"`; `/customization` says `"RSR Custom Gift"`; Admin header says `"Good Morning"` next to `"10:56 pm IST"`.
3. **Default Dark 404 Page (`BUG-029`)**: Unbranded black-background Next.js `404` inside light storefront shell.
4. **Auth Empty-Form UX**: `/auth` relies on native HTML5 `required` tooltips without custom inline validation text.
5. **Minor PDP Copy**: Specification label `"colour"` rendered lowercase instead of `"Colour"`.
