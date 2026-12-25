# 15. Nine-Month Operational Reliability & Proposed SLA Plan
## ADHYA FANCY GENERAL STORE

## 1. Root Cause of "Stops Working After 2–3 Days" & Permanent Mitigations Implemented
| Historical Failure Mode | Mitigation Implemented |
|---|---|
| **Uploaded images vanished after Render restart/deploy** | Replaced ephemeral disk with durable PostgreSQL `stored_media` (`0004_stored_media`) — survives all restarts & deploys. |
| **Admin dashboard failed with `401 Authentication required.` after JWT expiry** | Added single-flight `/auth/refresh` in `apiFetch` + clean `/auth?next=/admin` redirect guard. |
| **Render Free-Tier 15-minute idle sleep (~45–60s cold start)** | Added Next.js ISR (`revalidate=30`) on `/` + `.github/workflows/uptime-monitor.yml` (pings every 15 minutes & validates `/health/ready` + security headers). |
| **Database connection pool exhaustion / idle disconnects** | SQLAlchemy `pool_pre_ping=True`, `pool_size=10`, `max_overflow=20`, `pool_recycle=1800`, `pool_timeout=30`. |

## 2. 24/7 Automated Monitoring & Alerting Foundation
- **Deep Readiness Probe**: `GET https://e-commerce-platform-application-uzj0.onrender.com/health/ready` (verifies PostgreSQL connectivity, active products, and `stored_media` table).
- **Scheduled Monitor**: `.github/workflows/uptime-monitor.yml` runs every 15 minutes checking Vercel HTTPS `200` + security headers, Render `/health/ready`, and `/api/v1/bff/storefront`. Failures automatically trigger GitHub Actions email/notification alerts to repository owners.
- **Recommended Optional External Uptime Monitor**: Configure UptimeRobot / BetterStack (free or paid tier) targeting `/health/ready` and `https://adhya-fancy-and-general-store.vercel.app/` with SMS/WhatsApp/Email alert routing.

## 3. Nine-Month Operational Support Schedule (Post-Acceptance)
- **Month 1**: Post-release stabilization, alert routing verification, baseline error/latency review.
- **Month 2**: Performance & database growth trend review (`stored_media` table size & query timings).
- **Month 3**: Quarterly PostgreSQL backup restoration drill + security header & dependency audit.
- **Month 4**: Database connection pool, index health, and storage capacity review.
- **Month 5**: Auth token refresh, UPI QR payment verification, and API error-rate review.
- **Month 6**: Mid-term Disaster Recovery exercise (full restore + failover verification).
- **Month 7**: Traffic & capacity assessment (evaluate Singapore/Mumbai hosting upgrade if needed).
- **Month 8**: Security patching (`pip` / `npm` CVE updates) & CI regression verification.
- **Month 9**: Final 9-month reliability, backup integrity, and handover audit.

## 4. Proposed Written SLA (For Client Review & Contractual Approval)
- **Proposed Monthly Availability Target**: `99.5%` on current Vercel Hobby + Render Starter/Free stack; **`99.9%`** once upgraded to Render Always-On Standard + Managed PostgreSQL with PITR (no 100% uptime claim is made).
- **Planned Maintenance Window**: Sundays `02:00–04:00 IST` (excluded from SLA downtime).
- **Incident Response Targets** *(subject to contractual support coverage agreement)*:
  - **Sev 1 (Site/Checkout Down)**: Acknowledgement `<= 30 min`, Target Restoration `<= 4 hours`.
  - **Sev 2 (Major Feature Degraded)**: Acknowledgement `<= 2 hours`, Target Restoration `<= 1 business day`.
  - **Sev 3 (Minor/UI Defect)**: Next scheduled release cycle (`<= 5 business days`).
- **Exclusions**: Upstream cloud provider outages (Vercel, Render, GitHub), DNS/registrar misconfiguration outside support control, client-side internet/ISP outages.

## 5. Recommended Optional Paid Infrastructure Upgrades (Requires Client Approval — Not Auto-Enabled)
1. **Render Always-On Web Service (Singapore Region)**: Eliminates free-tier sleep & reduces Karnataka API RTT from `~700 ms` to `~50–80 ms` (`~$7–$25/mo`).
2. **Render Managed PostgreSQL Paid Tier (PITR)**: Enables continuous Point-in-Time Recovery (`~$7–$19/mo`).
3. **Production SMS/Email Gateway (MSG91 / Resend)**: Enables live Mobile OTP login and automated order confirmation emails (`MF-06`).
