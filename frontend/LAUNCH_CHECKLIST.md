# Fusion Fitness Frontend — Launch & Android QA Checklist

Companion to [FRONTEND_GUIDE.md](../FRONTEND_GUIDE.md) and `CLAUDE.md` Section 16.

---

## 1. Environment & HTTPS Deployment
- Set `VITE_API_URL` in your production build environment (e.g. `https://api.<domain>/api/v1` — **no trailing slash**).
- Ensure the Django backend's `CORS_ALLOWED_ORIGINS` includes the exact HTTPS frontend origin.
- Serve over **HTTPS** so Android Chrome enables both Service Worker offline precaching and rear-camera `getUserMedia` QR scanning.
- Optional: set `VITE_SENTRY_DSN` (or assign `window.__FUSION_ERROR_REPORTER__`) for production crash telemetry from `ErrorBoundary`.

## 2. Bundle & Workbox Precache Audit
Run from `frontend/`:
```bash
npm test
npm run build
```
Confirm:
1. Initial entry JS chunk `dist/assets/index-*.js` is **< 150 KB gzipped** with zero > 500 kB chunk warnings.
2. `dist/sw.js` precaches every lazy route chunk, CSS bundle, `icon.svg`, `manifest.webmanifest`, and `qr-scanner-worker.min-*.js`.

## 3. Real Android Smartphone QA Script
1. **Install PWA:** Open the HTTPS URL in Android Chrome -> tap **Add to Home Screen** -> verify standalone pink/white splash & `100dvh` bottom nav spacing.
2. **Subscribe & Pay (< 1 min):** Open **Payments -> Quick subscribe & pay**, register/select a member, pick a plan + Cash/MoMo/Orange Money, verify FCFA receipt renders immediately.
3. **Camera QR Scan:** At the door on **Check-in**, scan a member's QR profile in bright and dim gym lighting, then test **Search phone / name** (last 4 digits).
4. **Airplane Mode Offline Stress Test:**
   - Ensure active-members count shows > 0 cached.
   - Enable **Airplane Mode** -> perform **5 check-ins** (mix of active, expiring-soon, and expired passes).
   - Verify Green/Amber/Coral-Red verdicts appear instantaneously (`< 5s`) and `Pending sync (5)` appears in header & nav badge.
   - Force-close the PWA, reopen while still offline, and confirm `Pending sync (5)` persists.
   - Turn internet back on -> wait or tap **Sync now** -> confirm `Pending sync` drains cleanly to `All synced` (and check **Needs attention** if any pass expired while offline).
5. **Slow 3G Check:** Throttle Chrome DevTools to **Slow 3G** and confirm lazy routes show the loading indicator and render cleanly.

## 4. Client Sign-Off (`CLAUDE.md` Section 16)
- [ ] Final gym brand name & custom SVG logo in `frontend/public/icon.svg`
- [ ] Official plan names, durations, and FCFA prices entered
- [ ] Confirm `OWNER_CAN_CANCEL_PAYMENTS` backend flag preference
- [ ] Production domain, TLS certificate, and automated Postgres backup schedule verified
