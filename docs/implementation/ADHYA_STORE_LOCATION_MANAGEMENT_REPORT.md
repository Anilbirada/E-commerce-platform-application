# ADHYA FANCY GENERAL STORE — Live Shop Address & Business Location Management Report

**Date:** 2026-12-26  
**Verified Official Google Maps URL:** https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6  
**Admin Location:** `Admin Dashboard → Store Settings → Business Location` ([StoreSettingsManager.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/admin/StoreSettingsManager.tsx))

## 1. Configurable Location Fields
Admin can add, edit, preview, and save live to PostgreSQL (`business_settings` via `PATCH /api/v1/settings`):
- Store Display Name & Contact Number
- Building Name, Street / Landmark, Locality, City, State, PIN Code
- Complete Formatted Shop Address
- Google Maps Location Link (`https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6`)
- Optional Latitude & Longitude coordinates
- Business Hours & Store Pickup Availability toggle
- One-click **Preview on Google Maps** verification button

## 2. Live Customer Storefront Synchronization
- **Contact Page** ([contact/page.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/app/contact/page.tsx)): Renders live address, store hours, and **`Get Directions (Google Maps)`** button pointing to `https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6`.
- **Footer** ([Footer.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/Footer.tsx)): Renders live address & **`View Store on Google Maps (Get Directions) →`** link.
- **Customer AI Assistant**: Reads `BusinessSetting.physical_address` & `google_maps_url` live when customers ask *"Where is your shop?"*.
- **Production PostgreSQL (`ecom_db_x6ui`)**: Updated directly with `google_maps_url = https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6`.
