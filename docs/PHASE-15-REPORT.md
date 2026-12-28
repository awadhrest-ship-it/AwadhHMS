# Phase 15 implementation report

## Verified
- Automated: 18 Phase 15 tests and 388 earlier tests pass. Frontend production build succeeds.
- Browser (390 px, demo data): all 36 reports open without errors or sideways scrolling; dashboard; PDF download; WhatsApp fallback.

## Files
New: services/reportCenter.js, services/ownerDashboard.js, services/banquetConsumption.js, routes/reports.js, migrations/phase15-owner-permission.js, tests/phase15.test.js, pages Reports.jsx, OwnerDashboard.jsx, BanquetFood.jsx.
Changed: permissions, routes, App.jsx, AppLayout.jsx, expense and refund list limits (lifted for reports), food-cost report and screen (banquet figure).
Reused: finance, bar, kitchen, staff and inventory services.

## Workflow coverage
1 and 8 booking to room release, 2-4 room service to folio and stock, 7 maintenance, 9 night audit and cashier: new end-to-end tests.
Split/transfer (2), bar (5), purchasing (6): covered by the existing step tests of Phases 6, 8 and 9, not by one new chain each.

## Not verified
- WhatsApp file sharing on a real phone.
- Every report figure against known data (checked: room revenue, ADR, RevPAR, discounts, bar item/category, expense volume, dashboard payments, sales, rooms, cash shortage).
- Tablet and desktop layouts, multi-page PDF appearance, the rebuilt food-cost view, submitting the banquet screen in a browser.
- No frontend component tests or large-load tests.

## Limitations
- Item, category and order-taker restaurant figures are menu value before discounts.
- ADR and RevPAR use room charges by posting date; past occupancy uses today's room inventory.
- Banquet dishes are entered by hand; a correction needs a stock adjustment.

## Awaiting hotel confirmation
Approval thresholds, dashboard access for Director/GM, alert recipients and channels, payment methods, whether waiters use the system, restaurant/bar closing in night audit.
