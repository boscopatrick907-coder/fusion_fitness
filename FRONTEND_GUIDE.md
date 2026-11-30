# Fusion Fitness — Frontend Step-by-Step Building Guide

Companion to [CLAUDE.md](./CLAUDE.md), [SETUP.md](./SETUP.md), and [TASKS.md](./TASKS.md).  
This guide divides the entire frontend build into **9 structured phases**, integrates proven open-source GitHub repositories tailored to our Cameroon mobile environment, and maps specialized subagents to every phase.

---

## 1. Context & Operational Constraints

- **Users & Devices:** Staff at the gym entrance and counters using **Android smartphones (`390px` mobile-first)**, plus the gym **Owner** monitoring revenue and expiring members from their phone.
- **Location & Money:** Cameroon (`Africa/Douala` timezone), currency in **FCFA (XAF) whole integers** (no decimals).
- **Language:** English-first via a lightweight custom `t("key")` dictionary (`src/i18n/en.js`), structured so a French dictionary (`src/i18n/fr.js`) drops in cleanly later without refactoring screens.
- **Styling Rule:** Plain CSS variables (`tokens.css`) + CSS Modules (`*.module.css`) per `CLAUDE.md` Section 13 — pink & white aesthetic, `20px` rounded cards, pill buttons/chips, `48px+` tap targets. No Tailwind, no paid UI kits.
- **API Contract:** Django REST API under `/api/v1/` (note: **no trailing slashes**, e.g. `/api/v1/auth/login`, `/api/v1/members`, `/api/v1/services`). Errors always follow `{ code, message, details }`.
- **Windows PowerShell Note:** If PowerShell Execution Policy blocks `npm.ps1` / `npx.ps1`, always use **`npm.cmd`** and **`npx.cmd`**.

---

## 2. Project Objectives & Strategic Frontend Proposals

Every technical choice in this guide directly serves the three acceptance targets in `CLAUDE.md` Section 14:

### Objective A — Register & Pay a Member in Under 1 Minute
1. **Unified 3-Step Mobile Wizard:** Instead of forcing staff to jump between *Members → Subscriptions → Payments*, provide a single fast flow:
   - **Step 1 (Member):** Type phone number (`inputMode="tel"`) → live duplicate check (`POST /members` returns `201` if new, `200` if existing at this gym, `409` if registered at another gym).
   - **Step 2 (Service & Plan):** Tap a service pill → tap a plan card (shows duration + integer FCFA price).
   - **Step 3 (Payment):** Tap payment method pill (**Cash**, **MTN MoMo**, **Orange Money**) → confirm. Done in ~30–40 seconds.
2. **Cameroon Phone Ergonomics:** Accept local 9-digit numbers (`690 00 00 00`) or `+237...` effortlessly; let the backend normalize to E.164 (`+237690000000`).

### Objective B — Check-In Under 5 Seconds (Even Offline)
1. **Door-First Navigation:** For `service_manager` roles assigned to subscription services, **Check-in** is the default landing screen and primary bottom-tab button.
2. **Dual-Mode Scanner + Instant Search:**
   - **Camera QR Scan (`nimiq/qr-scanner`):** Opens rear Android camera immediately and decodes `member.qr_token` in a WebWorker.
   - **Phone / Name Fallback:** 1-tap toggle to an autofocused search bar (`690...` or last 4 digits) filtering the local IndexedDB `activeMembers` cache instantaneously (zero network latency).
3. **Full-Screen Verdict Banner:** Clear high-contrast result for 2–3 seconds before auto-readying the next scan:
   - **Green:** Active (`end_date >= today + 7d`)
   - **Amber:** Expiring soon (`<= 7 days` left — shows days remaining so staff can remind the member)
   - **Coral Red:** Refused with explicit reason (`expired`, `frozen`, `no_subscription`)
4. **Visible Sync Trust:** Persistent `Pending sync (N)` pill powered by Dexie's live `useLiveQuery` hook. Never discard queued check-ins on network failure or partial sync errors.

### Objective C — Owner Sees Today's Revenue Without Calling Anyone
1. **Zero-Jargon Owner Home:** At the top of `/dashboard`: **Today's Revenue (FCFA)** + **This Month (FCFA)** in heavy condensed uppercase numerals, followed by a **Cash / MTN MoMo / Orange Money** breakdown, **Per-Service cards**, **Check-ins Today**, and **Expiring This Week** (with 1-tap tap-to-call `tel:` links).

### Additional Reliability & Mobile-Native Proposals
- **2G/3G Bundle Budget (`< 150 KB` gzipped initial JS):** Use browser-native `Intl.NumberFormat` (for `15 000 FCFA`) and `Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Douala" })` instead of heavy date/formatting libraries (`moment`, `date-fns`, `chart.js`). Build simple SVG charts/rings directly (like `RingProgress`).
- **Android Mobile-Native CSS:** Use `min-height: 100dvh` (avoids the Android Chrome `100vh` address-bar jump), `16px+` input font size (prevents auto-zoom on focus), `inputMode="numeric"` on PIN/FCFA/phone fields, `overscroll-behavior-y: contain`, and `env(safe-area-inset-bottom)` on the sticky bottom nav.
- **Parallel Mock-First Development (`msw`):** Never wait idly for an unmerged backend PR. Define handlers in `src/mocks/handlers.js` matching `/api/v1/docs` so frontend screens and Vitest suites run realistically before and after backend merges.
- **Error Code Mapping (`src/i18n/`):** Switch UI behavior on backend `error.code` (e.g., `account_locked`, `member_exists_in_other_gym`, `forbidden_field`) and show clear translated guidance rather than raw HTTP codes.
- **Cash Closing Safeguard:** On Daily Sales, compute `difference = counted_cash - amount_cash` live with color feedback (`0` = balanced, non-zero = warning) and require a confirmation modal before locking the day (`POST /daily-sales/{id}/close`).

---

## 3. Integrated Open-Source GitHub Repositories

All packages below are free, open-source, lightweight, and map directly to `SETUP.md` and our mobile Android PWA needs:

| GitHub Repository | Package | License | Phase(s) | Purpose & Why It Fits Fusion Fitness |
|---|---|---|---|---|
| [remix-run/react-router](https://github.com/remix-run/react-router) | `react-router-dom` | MIT | 1, 3–8 | Declarative routes + `RequireAuth` / `RequireRole` wrappers. |
| [TanStack/query](https://github.com/TanStack/query) | `@tanstack/react-query` | MIT | 1, 3–8 | Server caching, retry handling on spotty mobile networks, mutation invalidation. |
| [pmndrs/zustand](https://github.com/pmndrs/zustand) | `zustand` | MIT | 1, 2, 3 | Tiny persisted auth session store + global toast/offline UI state. |
| [dexie/Dexie.js](https://github.com/dexie/Dexie.js) | `dexie`, `dexie-react-hooks` | Apache-2.0 | 1, 7 | Clean IndexedDB wrapper + `useLiveQuery` for reactive `Pending sync (N)` badges and `< 5s` offline lookups. |
| [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | `vite-plugin-pwa` | MIT | 1, 7, 9 | Zero-config Workbox service worker, offline app-shell precaching, and Android "Add to Home Screen". |
| [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | `lucide-react` | ISC | 2–8 | Crisp, tree-shakeable SVG icons (only imported icons enter the bundle). |
| [zpao/qrcode.react](https://github.com/zpao/qrcode.react) | `qrcode.react` | ISC | 4 | Renders crisp SVG member pass QR codes from `member.qr_token` (zero external API calls). |
| [nimiq/qr-scanner](https://github.com/nimiq/qr-scanner) | `qr-scanner` | MIT | 7 | Fast WebWorker QR decoder (~16 KB gzipped) built for mobile cameras. *(Fallback if older Android WebViews struggle: [mebjas/html5-qrcode](https://github.com/mebjas/html5-qrcode)).* |
| [dumbmatter/fakeIndexedDB](https://github.com/dumbmatter/fakeIndexedDB) | `fake-indexeddb` *(dev)* | Apache-2.0 | 7 | In-memory IndexedDB for Vitest so Dexie offline caching & sync queues run in CI without a browser. |
| [mswjs/msw](https://github.com/mswjs/msw) | `msw` *(dev)* | MIT | 3–8 | Network-level `/api/v1/*` mocking for Vitest tests and unblocked parallel dev before backend steps merge. |
| [alan2207/bulletproof-react](https://github.com/alan2207/bulletproof-react) | *(Reference)* | MIT | All | Proven React folder conventions, API client patterns, and component testing structure. |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | *(Design skill)* | MIT | 2–8 | Anti-slop UI review (`shape`, `critique`, `polish`) keeping our pink-and-white visual language sharp. |

**Intentionally skipped:** Tailwind CSS, Material UI / Chakra / Ant Design, `moment` / `dayjs`, and heavy charting suites — keeps CSS aligned with `CLAUDE.md` Section 13 and keeps mobile JS bundles small.

---

## 4. Standard Per-Screen Workflow & Git Ritual

1. **One branch per phase:** `frontend/<task>` (e.g., `frontend/f2-design-system`). Never push directly to `main`.
2. **Per-screen loop:**
   1. Check the exact backend contract in `/api/v1/docs` (or the backend PR/serializers).
   2. Create a mobile (`390px`) mockup in **Stitch** (`StitchMCP`) and draft a short `shape` UX spec (loading, empty, error, offline, worst-case long names / huge FCFA totals).
   3. Build the component/screen with CSS Modules, `t()` i18n strings, and `lucide-react` icons.
   4. Review & polish for mobile ergonomics (`48px` targets, contrast, labels, focus rings).
   5. Write Vitest + Testing Library + MSW tests covering happy path, errors, and permissions.
   6. Run `npm.cmd test` and `npm.cmd run build` (must exit `0`).
   7. Commit cleanly, **push the branch to GitHub**, and open a PR for Patrick to review.

---

## 5. Step-by-Step Phased Building Guide

### Phase 1 (`F1`) — Project Foundation & Tooling
- **Branch:** `frontend/f1-setup` *(created from `setup/project-docs`)*
- **Backend dependency:** None (already includes `/api/v1/health` and Dev Vite proxy to `:8000`).
- **Lead Subagent:** `frontend-builder` (verified by `frontend-qa-tester`)
- **Packages:** `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `zustand`, `dexie`, `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`.
- **Files:**
  - `frontend/package.json`, `frontend/vite.config.js`, `frontend/index.html`, `frontend/public/icon.svg`, `frontend/.env.example`
  - `frontend/src/api/client.js` (`apiRequest` + `ApiError`), `frontend/src/api/queryClient.js`
  - `frontend/src/auth/sessionStore.js` (Zustand persisted session)
  - `frontend/src/offline/db.js` (Dexie `FusionFitnessDB` schema stub)
  - `frontend/src/App.jsx`, `frontend/src/main.jsx`, `frontend/src/styles/base.css`
  - `frontend/src/test/setup.js`, `frontend/src/App.test.jsx`
  - `.github/workflows/ci.yml` (`frontend` job: `npm ci`, `npm test`, `npm run build`)
- **Definition of Done:** `npm.cmd test` and `npm.cmd run build` (generating PWA manifest + service worker in `dist/`) both pass cleanly; branch pushed to GitHub.

---

### Phase 2 (`F2`) — Design System, Tokens, Formatters & App Shell
- **Branch:** `frontend/f2-design-system` *(rebase/branch after `frontend/f1-setup` merges)*
- **Backend dependency:** None.
- **Lead Subagents:** `frontend-ui-designer` → `frontend-builder` → `frontend-qa-tester`
- **Additional Packages:** `npm.cmd install lucide-react`
- **Files to Create:**
  - `frontend/src/styles/tokens.css` — CSS custom properties from `CLAUDE.md` Section 13:
    - Colors: `--bg: #FFFAFB`, `--surface: #FFFFFF`, `--primary: #D81B60`, `--primary-soft: #FCE4EC`, `--text: #2A1030`, `--text-muted: #8A7390`, `--gold: #E8B04A`
    - Status: `--status-active`, `--status-expiring`, `--status-expired` (and soft pill backgrounds with accessible contrast)
    - Radii & shadows: `--radius-card: 20px`, `--radius-pill: 9999px`, `--shadow-card` (soft pink-tinted)
    - Typography: condensed uppercase display font stack + clean sans body
  - `frontend/src/i18n/en.js`, `frontend/src/i18n/index.js` (`t(key, vars)` + `translateErrorCode(code, fallbackMessage)`)
  - `frontend/src/utils/format.js` — `formatFCFA(intAmount)`, `formatDateDouala(iso)`, `formatDateTimeDouala(iso)`, `daysRemaining(endDate)`
  - `frontend/src/components/`:
    - `Button.jsx` + `Button.module.css` (pill variants: `primary`, `secondary`, `ghost`, `danger`; `min-height: 48px`)
    - `Card.jsx` + `Card.module.css` (`20px` radius, pink-tinted shadow)
    - `StatusChip.jsx` + `StatusChip.module.css` (`active` green, `expiring_soon` amber, `expired` / `cancelled` coral red)
    - `RingProgress.jsx` + `RingProgress.module.css` (lightweight SVG ring for days remaining / capacity / progress)
    - `Modal.jsx` + `Modal.module.css` (accessible focus/Escape close, mobile bottom-sheet feel)
    - `Toast.jsx` + `toastStore.js` (accessible live-region notifications)
    - `Input.jsx` / `Select.jsx` (`16px` font size to stop Android zoom, clear label + inline error)
    - `EmptyState.jsx`, `OfflineBanner.jsx`, `AppShell.jsx` (sticky header + role-aware mobile bottom tab bar)
- **Step-by-Step Build:**
  1. Generate a Stitch design system & mobile shell mockup for the pink-and-white palette.
  2. Implement `tokens.css` and import it before `base.css` in `main.jsx`.
  3. Build `t()` and FCFA/Douala formatters with unit tests (verifying integer FCFA formatting and `Africa/Douala` output).
  4. Build all shared components with CSS Modules + keyboard focus styles (`:focus-visible`).
  5. Add a dev-only `/design-system` preview route (or component tests) verifying worst-case long names and large FCFA totals (`12 500 000 FCFA`).
- **Definition of Done:** All UI components and formatters tested in Vitest; `npm.cmd run build` passes; `frontend-ui-designer` critique has zero contrast/tap-target issues; branch pushed.

---

### Phase 3 (`F3`) — Authentication, Role Guards & API Mocking (`MSW`)
- **Branch:** `frontend/f3-login-auth`
- **Backend dependency:** **Step 1 (merged in `setup/project-docs`)** + Step 2 `/auth/me` `services` field.
- **Lead Subagents:** `frontend-builder` + `frontend-qa-tester` + `api-contract-reviewer`
- **Additional Packages:** `npm.cmd install -D msw`
- **Backend Endpoints:**
  - `POST /api/v1/auth/login` → `{ phone, pin, organization? }` → `{ token, expires_at, user }`
  - `GET /api/v1/auth/me` → `{ id, name, phone, role, organization, gyms, services }`
  - `POST /api/v1/auth/logout` → `204`
- **Files to Create/Update:**
  - `frontend/src/mocks/handlers.js`, `frontend/src/mocks/server.js` (MSW setup in `src/test/setup.js`)
  - `frontend/src/api/auth.js` (`loginApi`, `meApi`, `logoutApi`)
  - `frontend/src/auth/RouteGuards.jsx` (`RequireAuth`, `RequireRole`, role-based default home resolver)
  - `frontend/src/pages/LoginPage.jsx` + `LoginPage.module.css`
- **Step-by-Step Build:**
  1. Build mobile Login screen: phone input (`inputMode="tel"`), 4–6 digit PIN input (`inputMode="numeric"`, `type="password"` with show/hide toggle), large pill Submit button.
  2. Handle all backend error codes cleanly:
     - `invalid_credentials` (`401`) → inline message
     - `account_locked` (`403`) → show `details.locked_until` formatted in `Africa/Douala`
     - `organization_required` (`400`) → reveal organization selector
     - `throttled` (`429`) → tell user to wait a moment
  3. On boot, if a token exists in `useSessionStore`, verify it with `GET /api/v1/auth/me` so role/gyms/services stay fresh; clear session on `401`.
  4. Wire `RequireAuth` and `RequireRole` (`owner`, `main_manager`, `service_manager` with subscription vs daily-sales detection using `user.services`).
- **Definition of Done:** MSW tests cover valid login, wrong PIN, locked account, 401 auto-logout, and role route redirects; `api-contract-reviewer` signs off; branch pushed.

---

### Phase 4 (`F4`) — Members List, Duplicate-Safe Registration & Member Profile
- **Branch:** `frontend/f4-members`
- **Backend dependency:** **Step 2 (`backend/step-2-catalog-members`)**
- **Lead Subagents:** `frontend-ui-designer` → `frontend-builder` → `frontend-qa-tester` → `api-contract-reviewer`
- **Additional Packages:** `npm.cmd install qrcode.react`
- **Backend Endpoints:**
  - `GET /api/v1/members?search=&gym=&page=`
  - `POST /api/v1/members` (`201` created, `200` existing in accessible gym, `409 member_exists_in_other_gym`)
  - `GET /api/v1/members/{id}`, `PATCH /api/v1/members/{id}`
  - `POST /api/v1/members/{id}/regenerate-qr`
- **Files to Create:**
  - `frontend/src/api/members.js` (TanStack Query hooks: `useMembers`, `useMember`, `useRegisterMember`, `useUpdateMember`, `useRegenerateQr`)
  - `frontend/src/pages/MembersPage.jsx` + `MembersPage.module.css`
  - `frontend/src/pages/MemberProfilePage.jsx` + `MemberProfilePage.module.css`
  - `frontend/src/components/MemberFormModal.jsx`
- **Step-by-Step Build:**
  1. **Members List:** Debounced search bar (matches name or phone, even with spaces), pagination / "Load more", floating/header "+ New Member" button (hidden for `owner`).
  2. **Duplicate Phone UX:** When `POST /members` returns `200` (existing member), show a toast (`"Member already registered — opened profile"`) and navigate straight to `/members/:id`. When `409` (`member_exists_in_other_gym`), show a clear alert telling staff they belong to another branch.
  3. **Member Profile:** Header card with phone (`tel:` link), gym badge, **QR Pass card** rendered via `qrcode.react` (`QRCodeSVG` with `member.qr_token`), **Regenerate QR** button behind a confirmation `Modal`, Edit modal (`PATCH`), and placeholder section ready for Phase 6 subscriptions/payments.
  4. Enforce permission guard: daily-sales-only managers and `member` role cannot access `/members`.
- **Definition of Done:** Tests verify search, `201` vs `200` duplicate redirect, `409` error handling, QR display + regeneration modal, and `owner` read-only state; branch pushed.

---

### Phase 5 (`F5`) — Services, Plans & Staff Management
- **Branch:** `frontend/f5-services-staff`
- **Backend dependency:** **Step 2 (`backend/step-2-catalog-members`)**
- **Lead Subagents:** `frontend-ui-designer` → `frontend-builder` → `frontend-qa-tester` → `api-contract-reviewer`
- **Backend Endpoints:**
  - `GET/POST /api/v1/services`, `GET/PATCH /api/v1/services/{id}`
  - `GET/POST /api/v1/plans`, `GET/PATCH /api/v1/plans/{id}` (`owner` may PATCH `price` only)
  - `GET/POST /api/v1/staff`, `GET/PATCH /api/v1/staff/{id}` (`owner` manages `main_manager`; `main_manager` manages `service_manager`)
- **Files to Create:**
  - `frontend/src/api/catalog.js`, `frontend/src/api/staff.js`
  - `frontend/src/pages/ServicesPage.jsx` + `ServicesPage.module.css`
  - `frontend/src/pages/StaffPage.jsx` + `StaffPage.module.css`
- **Step-by-Step Build:**
  1. **Services & Plans:** Group plans under each service card. `main_manager` can add/rename/deactivate services (`type` locked after creation) and add/edit/deactivate plans for `subscription` services only. `owner` sees an **"Edit Price"** inline action on plans (never sends other fields so `403 forbidden_field` cannot trigger).
  2. **Staff Screen:** Filter by role/active/gym; show locked badge if `is_locked === true`. Creation modal adapts by logged-in role (`owner` creates `main_manager`; `main_manager` creates `service_manager` with multi-select checkboxes for services).
  3. **Staff Actions:** Edit assigned services, **Reset PIN** (warns that active sessions will be signed out), **Unlock account**, and **Deactivate** (confirmation modal, never hard-delete).
- **Definition of Done:** Tests verify `owner` price-only plan edit, `main_manager` service/plan CRUD, staff role hierarchy, service assignment checkboxes, and PIN reset/unlock; branch pushed.

---

### Phase 6 (`F6`) — Subscriptions & Payments (`< 1 Minute` Flow)
- **Branch:** `frontend/f6-payments`
- **Backend dependency:** **Step 3 (`backend/step-3-subscriptions-payments`)** — use MSW mocks matching `CLAUDE.md` Sections 7–9 if Step 3 is still in review.
- **Lead Subagents:** `frontend-ui-designer` → `frontend-builder` → `frontend-qa-tester` → `api-contract-reviewer`
- **Backend Endpoints:**
  - `GET/POST /api/v1/subscriptions`, `POST /api/v1/subscriptions/{id}/renew`
  - `GET/POST /api/v1/payments`, `POST /api/v1/payments/{id}/cancel`
- **Files to Create:**
  - `frontend/src/api/subscriptions.js`, `frontend/src/api/payments.js`
  - `frontend/src/pages/QuickSubscribePage.jsx` + `QuickSubscribePage.module.css` (the `< 1 min` wizard)
  - `frontend/src/pages/PaymentsPage.jsx` + `PaymentsPage.module.css`
  - Update `frontend/src/pages/MemberProfilePage.jsx` to show active/expiring/expired subscriptions (`RingProgress` + "Renew" 1-tap button) and member payment history.
- **Step-by-Step Build:**
  1. Build the **Quick Register & Pay** wizard (`< 1 min` target): Member lookup/create → Service & Plan selector → Payment Method pills (`Cash`, `MTN MoMo`, `Orange Money`) → instant receipt summary showing `new_end_date` and integer FCFA amount.
  2. Display **Renewal date rule preview** on the UI (`old_end + duration_days` if still active; `today + duration_days` if expired) — while letting the server compute and store the authoritative dates and `plan_price_snapshot`.
  3. **Payments Log:** Filter by date, method, service, and status (`valid` vs `cancelled`).
  4. **Cancel Payment (`main_manager` only):** Show "Cancel" button only for `main_manager` (and `owner` if permitted); require a non-empty `cancel_reason` in a confirmation modal; visually strike/badge cancelled rows (`StatusChip` coral red) instead of hiding them.
- **Definition of Done:** Tests cover `<1 min` wizard submission, renewal extension preview, `main_manager` cancel with required reason, and `service_manager` blocked from cancelling; branch pushed.

---

### Phase 7 (Together) — Offline Check-In PWA, Camera QR & Sync Queue
- **Branch:** `frontend/offline-checkin`
- **Backend dependency:** **Step 4 (`backend/step-4-checkins`)** — coordinate exact payload/response shapes with Patrick before coding.
- **Lead Subagents:** `offline-pwa-engineer` + `frontend-ui-designer` → `frontend-qa-tester` → `api-contract-reviewer`
- **Additional Packages:**
  - `npm.cmd install qr-scanner dexie-react-hooks`
  - `npm.cmd install -D fake-indexeddb`
- **Backend Endpoints:**
  - `GET /api/v1/checkins/active-members?service=` (cache download after login & periodically)
  - `POST /api/v1/checkins` (optional online shortcut)
  - `POST /api/v1/checkins/sync` (batch idempotent sync by `client_uuid`, returns per-item results)
- **Files to Create/Update:**
  - `frontend/src/offline/db.js` (complete schema: `activeMembers`, `checkinQueue`, `syncMeta`)
  - `frontend/src/offline/syncEngine.js` (`refreshActiveMembers`, `evaluateLocalCheckin`, `enqueueCheckin`, `flushCheckinQueue`)
  - `frontend/src/components/QrScannerView.jsx` (wraps `nimiq/qr-scanner` with graceful camera-permission denial fallback)
  - `frontend/src/pages/CheckInPage.jsx` + `CheckInPage.module.css`
- **Step-by-Step Build:**
  1. **Active Members Cache:** After login (and every 10–15 min when online, plus manual "Refresh list" button), pull `GET /api/v1/checkins/active-members?service=` into Dexie `activeMembers`, storing `{ id, gym_id, service_id, name, phone, qr_token, status, end_date, synced_at }`.
  2. **Instant Local Verdict (`< 5s`):** On QR scan or phone selection, check `activeMembers` locally:
     - Active (`end_date >= today` & not frozen) → Green (`active`) or Amber (`expiring_soon`, `<= 7 days`) → generate `client_uuid = crypto.randomUUID()`, save to Dexie `checkinQueue` (`status: "pending"`), show giant Green/Amber confirmation card.
     - Refused (`expired`, `frozen`, `no_subscription`) → show Coral Red refusal card with clear reason (do not silently ignore).
  3. **Pending Sync Indicator & Background Flush:** Use `useLiveQuery` from `dexie-react-hooks` to show `Pending sync (N)` in the header. Automatically flush on `window.addEventListener("online")`, on page focus, and via manual "Sync now" button.
  4. **Idempotent Reconciliation:** Send queued items to `POST /api/v1/checkins/sync`. Mark `accepted` / `duplicate` items as synced and remove/archive cleanly; surface `rejected` (e.g. expired-while-offline) items in a "Needs attention" drawer so nothing is ever lost silently.
- **Definition of Done:** `fake-indexeddb` + MSW tests verify offline check-in verdict speed/logic, duplicate `client_uuid` idempotency, out-of-order batch sync, expired-while-offline server rejection surfacing, and queue persistence across reloads; branch pushed.

---

### Phase 8 (`F7` & `F8`) — Daily Sales & Owner Dashboard
- **Branch:** `frontend/f7-daily-sales` then `frontend/f8-owner-dashboard` *(or sequential PRs)*
- **Backend dependency:** **Step 5 (`backend/step-5-daily-sales`)** & **Step 6 (`backend/step-6-reports`)**
- **Lead Subagents:** `frontend-ui-designer` → `frontend-builder` → `frontend-qa-tester` → `api-contract-reviewer`
- **Backend Endpoints:**
  - `GET/POST /api/v1/daily-sales`, `POST /api/v1/daily-sales/{id}/close`
  - `GET /api/v1/reports/dashboard`
- **Files to Create:**
  - `frontend/src/api/sales.js`, `frontend/src/api/reports.js`
  - `frontend/src/pages/DailySalesPage.jsx` + `DailySalesPage.module.css`
  - `frontend/src/pages/DashboardPage.jsx` + `DashboardPage.module.css`
- **Step-by-Step Build:**
  1. **Daily Sales (`F7`):** Service selector (daily-sales services like Cafeteria / Laundry), date picker (default today in `Africa/Douala`), inputs for `amount_cash`, `amount_momo`, `amount_orange`, and `counted_cash`. Live auto-computed **Cash Difference** (`counted_cash - amount_cash`). **"Close Day"** button opens confirmation modal (`POST /daily-sales/{id}/close`). Once closed, fields lock for `service_manager`/`sales_manager`; only `main_manager` sees an "Edit Closed Entry" toggle (server logs audit diff).
  2. **Owner Dashboard (`F8`):**
     - Hero KPIs: **Today's Revenue** & **Month-to-Date Revenue** (FCFA integers).
     - **Revenue by Service** list/bars (subscription + daily sales).
     - **Payment Method Split** (Cash / MTN MoMo / Orange Money).
     - **Check-ins Today** counter + **Expiring This Week** member cards with phone tap-to-call.
     - Pull-to-refresh / manual refresh button + last-updated timestamp in `Africa/Douala`.
- **Definition of Done:** Tests verify cash difference math, locked state after closing, `main_manager` edit flow, and Owner Dashboard rendering with zero/empty states and large FCFA figures; branches pushed.

---

### Phase 9 (Step 8) — PWA Hardening, Real Android QA & Launch Prep
- **Branch:** `frontend/step-8-hardening` *(coordinate with backend Step 8)*
- **Lead Subagents:** `offline-pwa-engineer` + `frontend-qa-tester` + `api-contract-reviewer`
- **Checklist:**
  1. **React Error Boundary & Error Tracking Hook:** Catch unexpected render crashes gracefully with a friendly reload screen and optional Sentry hook (`VITE_SENTRY_DSN`).
  2. **Bundle & Workbox Audit:** Run `npm.cmd run build` and verify initial JS chunk size and precache manifest entries.
  3. **Real Android Smartphone Hardware Test:**
     - Install PWA via Chrome "Add to Home Screen" over HTTPS.
     - Test camera QR scanning in bright and dim gym lighting.
     - Turn on **Airplane Mode** → perform 5 check-ins → verify Green/Amber/Red verdicts `< 5s` → close/reopen app → turn internet back on → verify `Pending sync (5)` drains to `0` cleanly.
     - Test with Chrome DevTools **Slow 3G** throttling.
  4. **Deployment & Open Decisions Check (`CLAUDE.md` Section 16):** Finalize gym name, logo SVG/icons, official plan prices, owner edit permissions, and production `VITE_API_URL` / CORS origin.

---

## 6. Subagents Roster & Phase Assignment

Five specialized subagents have been configured for this project:

| Subagent | Access | Assigned Phases | When to Invoke It |
|---|---|---|---|
| **`frontend-ui-designer`** | Read-only + Stitch MCP | 2, 4, 5, 6, 7, 8 | Before coding a new screen (Stitch mockup + UX `shape` spec) and after coding (mobile ergonomics, contrast, and `CLAUDE.md` design critique). |
| **`frontend-builder`** | Read/Write + Shell | 1–6, 8 | Implementing React pages, CSS Modules, `t()` i18n keys, TanStack Query hooks, and Zustand state. |
| **`offline-pwa-engineer`** | Read/Write + Shell | 7, 9 | Building Dexie caching, `useLiveQuery` sync badge, `nimiq/qr-scanner` camera integration, `POST /checkins/sync` batch logic, and PWA hardening. |
| **`frontend-qa-tester`** | Read/Write + Shell | 1–9 | Setting up MSW + `fake-indexeddb` and writing Vitest + Testing Library test suites for every screen, role guard, and edge case. |
| **`api-contract-reviewer`** | Read-only (backend + frontend) | 3–9 (Pre-PR) | Before pushing any PR: cross-checks frontend URLs, payloads, status codes (`201`/`200`/`409`), error codes, and security against `backend/`. |

### Example Prompts to Invoke Each Subagent
- **Design a screen (`frontend-ui-designer`):** *"Create a mobile 390px Stitch mockup and shape spec for Phase 4 Members List + Member Profile with QR pass, handling long names and duplicate-phone 200/409 feedback."*
- **Build a screen (`frontend-builder`):** *"Implement Phase 3 LoginPage, RequireAuth/RequireRole guards, and auth API hooks using our tokens.css, CSS Modules, and t() i18n dictionary."*
- **Build offline check-in (`offline-pwa-engineer`):** *"Implement Phase 7 CheckInPage with nimiq/qr-scanner, instant phone search on Dexie activeMembers, client_uuid queue, and idempotent POST /checkins/sync."*
- **Test a phase (`frontend-qa-tester`):** *"Write Vitest + MSW + fake-indexeddb tests for Phase 7 covering offline check-in, duplicate client_uuid, and expired-while-offline sync results."*
- **Pre-PR audit (`api-contract-reviewer`):** *"Audit frontend/src/api/members.js and MembersPage against backend/apps/members/ before we commit and push."*

---

## 7. Target `frontend/src/` Directory Map

```text
frontend/
  index.html
  package.json
  vite.config.js
  .env.example
  public/
    icon.svg
  src/
    main.jsx
    App.jsx
    App.test.jsx
    styles/
      tokens.css          # Phase 2: CLAUDE.md Section 13 variables
      base.css            # Global reset, 100dvh, focus-visible
    i18n/
      index.js            # t(key, vars) + translateErrorCode()
      en.js               # Phase 2: English UI copy
      fr.js               # Later: French drop-in copy
    utils/
      format.js           # Integer FCFA & Africa/Douala date formatters
    api/
      client.js           # apiRequest() + ApiError
      queryClient.js      # TanStack Query client
      auth.js             # Phase 3
      members.js          # Phase 4
      catalog.js          # Phase 5
      staff.js            # Phase 5
      subscriptions.js    # Phase 6
      payments.js         # Phase 6
      checkins.js         # Phase 7
      sales.js            # Phase 8
      reports.js          # Phase 8
    auth/
      sessionStore.js     # Zustand persisted token + user
      RouteGuards.jsx     # Phase 3: RequireAuth & RequireRole
    offline/
      db.js               # Dexie FusionFitnessDB
      syncEngine.js       # Phase 7: activeMembers cache & checkinQueue flush
    components/           # Phase 2 shared UI + CSS Modules
      AppShell.jsx
      Button.jsx
      Card.jsx
      EmptyState.jsx
      Input.jsx
      Modal.jsx
      OfflineBanner.jsx
      QrScannerView.jsx   # Phase 7
      RingProgress.jsx
      StatusChip.jsx
      Toast.jsx
    pages/                # Phase 3–8 screens
      LoginPage.jsx
      CheckInPage.jsx
      MembersPage.jsx
      MemberProfilePage.jsx
      QuickSubscribePage.jsx
      PaymentsPage.jsx
      DailySalesPage.jsx
      ServicesPage.jsx
      StaffPage.jsx
      DashboardPage.jsx
    mocks/                # Phase 3+: MSW handlers & server for tests/dev
      handlers.js
      server.js
    test/
      setup.js            # @testing-library/jest-dom + MSW lifecycle
```
