# ADHYA FANCY GENERAL STORE — Customer & Admin AI Assistants Report

**Date:** 2026-12-26  
**Backend:** [admin_ai.py](file:///e:/E%20commerce%20application%20beng/apps/backend/app/api/v1/admin_ai.py)  
**Customer UI:** [AiAssistantWidget.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/AiAssistantWidget.tsx)  
**Admin UI:** [AdminAiAssistantWidget.tsx](file:///e:/E%20commerce%20application%20beng/apps/web/src/components/admin/AdminAiAssistantWidget.tsx)

## 1. Customer AI Store Assistant — "Ask Adhya AI" (`POST /api/v1/ai/assistant`)
- **UI**: Floating **"Ask Adhya AI"** button on all customer-facing pages (auto-hidden on `/admin`), stacked cleanly above the Floating WhatsApp Button, with starter prompts, rich product cards (real images, live `₹` selling price, live stock badge, direct PDP link, 1-click **Add to Cart**), and WhatsApp support fallback link.
- **Strict Grounding & Security**:
  - Queries ONLY published active PostgreSQL products (`publication_status="published"`, `selling_price > 0`) and real `Inventory` availability.
  - Answers Bengaluru ₹500 free home-delivery policy, live shop location (`https://maps.app.goo.gl/fFhwmMPq6gbVZwfW6`), printing/Xerox rates, and customized gifts from database records.
  - Strict customer order privacy: requires authentication and verifies `Order.user_id == user.id` — never exposes another customer's order or internal Admin data.

## 2. Admin AI Business Assistant (`POST /api/v1/admin/ai/assistant`)
- **RBAC Security**: Strictly requires `dashboard:view` permission (`401`/`403` for unauthenticated users and customers — verified by automated test).
- **Live PostgreSQL Insights**:
  - Out-of-stock / zero-stock SKUs (`available <= 0`)
  - Low-stock items at or below reorder threshold
  - Products missing retail prices (`selling_price <= 0`)
  - Unpublished / draft product counts
  - Today's orders, pending/processing orders, recent orders
  - 30-day revenue (excluding cancelled orders) & top-selling products
- **No Fabricated Numbers**: Every count and table row is computed directly from PostgreSQL.
