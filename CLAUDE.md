# Gym Manager: project brief for Claude Code

Read this file fully before writing any code. Work in small steps, write tests with each feature, and ask me before making a decision that is not covered here.

See also `SETUP.md` for tools, packages, accounts and setup order.

## 1. Context
- A management system for a gym business in Cameroon. The client has **4 gym locations**.
- **Version 1 serves ONE location**, but the data model must already support several gyms and one organization (owner).
- The client has no website and no on-site server. The app runs in the cloud.
- I am a student developer who knows Python and HTML/CSS/JavaScript, and I am learning React and Django REST. Keep code simple, readable and commented where the logic is not obvious. Explain non-trivial choices briefly.
- Currency: **FCFA (XAF)**, stored as **integers** (no decimals). Timezone: `Africa/Douala`. UI language: English first, structured so French can be added later (i18n-ready strings).

## 2. Top priority: reliability
When in doubt, choose the more reliable option over the faster or fancier one.
1. **Check-in must work offline.** The door never stops because of internet or server problems.
2. **Money data must be trustworthy.** Use DB transactions and constraints. Never hard-delete payments, sales, subscriptions or check-ins. Cancel with a reason. Log every change.
3. **Business rules live on the server.** The frontend is never the only protection.
4. **Everything critical has automated tests** (see section 10).
5. **Failures are visible.** Structured logging, error handling with clear messages, health-check endpoint.

## 3. Stack (decided)
- **Backend:** Python, Django, Django REST Framework, token or session-based auth with phone number + PIN.
- **Database:** PostgreSQL in production (target: managed Postgres such as Neon), SQLite allowed for local development. No SQLite-only features. Configure through `DATABASE_URL`.
- **Frontend:** React + Vite, React Router, TanStack Query, Zustand (or Context) for light shared state. Plain CSS with CSS variables or CSS Modules. No paid UI kit.
- **Offline/PWA:** `vite-plugin-pwa` (service worker) + Dexie (IndexedDB).
- **Hosting target:** always-on cloud host for Django (serving the built React app as static files or separately), HTTPS only. Secrets in environment variables.
- Cost rule: prefer free and open-source tools. Production hosting is paid by the client.

## 4. Repository structure
```
gym-manager/
  CLAUDE.md
  backend/
    manage.py
    config/            settings (base/dev/prod), urls
    apps/
      accounts/        users, roles, auth
      organizations/   organization, gyms
      catalog/         services, plans
      members/         members
      subscriptions/   subscriptions, renewals
      payments/        payments
      checkins/        check-ins, offline sync
      sales/           daily sales, day closing
      audit/           audit log
      reports/         dashboard endpoints
  frontend/
    src/
      pages/           Login, Dashboard, Members, MemberProfile, CheckIn, Sales, Payments, Services, Staff
      components/      Card, StatusChip, RingProgress, Button, Modal, Toast...
      api/             API client and query hooks
      offline/         Dexie schema, sync queue
      styles/          design tokens
      auth/            session store, route guards
```

## 5. Roles and permissions
| Role | Scope |
|---|---|
| **owner** | Whole organization. Read dashboards and reports across gyms, read-only. Manages the main manager account. Prices and plans are set by the main manager only *(decided with the client, Dec 2026)*. |
| **main_manager** | One gym (later several). Everything in the gym: members, subscriptions, payments, services, plans, staff accounts, corrections, reports. |
| **service_manager** | Only the services assigned to them (one or several). Can register members, create and renew subscriptions, record payments, check members in, view their services' members and revenue. Cannot change prices, cannot cancel payments, cannot see other services' revenue. |
| **sales_manager** | Same as service_manager but for daily-sales services (cafeteria, car wash): enter and close daily sales for their assigned services only. (Implement as a service_manager assigned to daily-sales services.) |
| **coach** | Judo, karate, boxing... Only their assigned disciplines: their members (including combos that include the discipline), subscriptions and attendance, and checking members in. **Never money**: no payments, sales, reports or registrations. Created by the main manager. *(Decided with the client, Dec 2026.)* **Set aside (Dec 2026):** the screens no longer offer the coach type; the server keeps supporting it and an existing coach can be switched to service manager. |
| **member** | Phase 2. Only their own data. |

Enforce with DRF permission classes and queryset filtering by gym and assigned services. Every endpoint needs a permission test.

## 6. Services
- **Subscription services:** weight room, fitness room, judo, karate, boxing. Members have subscriptions with plans and expiry dates. Check-in applies.
- **Daily-sales services:** cafeteria, car wash ("Lavage auto"; it was a laundry in the first brief, corrected by the client Dec 2026). No members, no plans, no check-in. The manager enters a daily total with a payment-method split, then closes the day.
- **Single sessions ("séance"):** a session plan sells one visit today, paid at the door. The visitor's name is optional, no registration fee, no subscription. *(Decided with the client, Dec 2026.)*
- **Combos:** a subscription service can include other services' doors (e.g. "Muscu + Fitness" opens both rooms). One level only: a combo cannot include a combo.
- **Registration fee:** set on the organization (5 000 FCFA for Fusion Fitness). Paid **once per member, ever**, added automatically to their first subscription. Renewals, later disciplines and sessions never pay it. Members registered before the fee existed count as paid. Cancelling the fee payment makes it due again. *(Decided with the client, Dec 2026.)*
- **Prices (client's price list, Dec 2026):** Musculation and Gym/Fitness: session 2 000 / 1 500, monthly 15 000, 3 months 40 000, 6 months 75 000, year 140 000. Muscu + Fitness: session 2 500, monthly 25 000, 3 months 70 000, 6 months 130 000, year 230 000. Opening hours 6h–21h, Sunday 6h–18h.
- **Rental services:** hall rental. No members, no plans, no check-in. Each booking is one payment: customer name and phone, event date, amount agreed and typed by the manager, method, note. No booking calendar in v1. *(Decided with the client, Dec 2026.)*
- Services are data, not code. The main manager can add or deactivate services.
- A user can manage **several services**.

## 7. Data model
All tables have `id`, `created_at`, `updated_at`. All gym data carries `gym_id`.

- **Organization**: name, registration_fee (int FCFA, 0 = none)
- **Gym**: organization, name, city, active
- **User**: organization, name, phone (unique per organization), hashed PIN, role, active
- **UserService**: user, service (many-to-many: services a user manages)
- **Service**: gym, name, type (`subscription` | `daily_sales` | `rental`), active, includes (combo: other services whose doors it opens)
- **Plan**: service (subscription only), name, kind (`period` | `session`), duration_days, price (int FCFA), active
- **Member**: gym, name, phone (unique per organization), photo (optional), qr_token (random, regenerable), created_by, registration_paid_on
- **Subscription**: member, service, plan, start_date, end_date, status (`active` | `frozen` | `cancelled`), created_by
- **Payment**: gym, kind (`subscription` | `registration` | `session` | `rental`), member (nullable), subscription (nullable), amount (int), method (`cash` | `mtn_momo` | `orange_money`), plan_price_snapshot, status (`valid` | `cancelled`), cancel_reason, recorded_by
- **CheckIn**: gym, member, service, checked_by, client_uuid (unique, for idempotent sync), checked_at (device time), synced_at
- **DailySale**: gym, service, date, amount_cash, amount_momo, amount_orange, counted_cash, difference, status (`open` | `closed`), entered_by, closed_by. Unique on (service, date).
- **AuditLog**: user, action, model, object_id, before (JSON), after (JSON), created_at. Append-only.

## 8. Business rules (must be implemented and tested)
1. **Duplicate prevention:** member phone is unique per organization. Registering an existing phone returns the existing member instead of creating a new one.
2. **One active subscription per member per service.** Renewing extends it.
3. **Renewal date:** if the subscription is still active, `new_end = old_end + plan.duration_days`. If expired, `new_end = today + plan.duration_days`.
4. **Status:** active if `end_date >= today`; "expiring soon" if within 7 days; expired otherwise.
5. **Check-in is allowed only** if the member has an active, non-frozen subscription to that service. Otherwise return a clear reason (`expired`, `no_subscription`, `frozen`). Only one check-in per member per service per day counts; repeats return the existing one.
6. **Payments are never deleted.** Cancelling needs a reason and sets status `cancelled`. Only `main_manager` (and owner if configured) may cancel. **Cancelling a subscription payment takes back what it bought:** if it was the subscription's only valid payment, the subscription is cancelled; if it was the latest renewal, the end date goes back to the previous one; an older payment removes its days. *(Decided with the client, Dec 2026.)*
7. **Price snapshot:** a payment stores the plan price at that time. Changing a plan price affects future renewals only.
8. **Daily sales:** one entry per service per day. After closing, only `main_manager` can edit it, and the edit is logged. `difference = counted_cash - amount_cash`.
9. **Permissions** are enforced server-side by gym and assigned services.
10. **Audit log:** every create, update and cancel on members, subscriptions, payments, sales and users.
11. **Soft deactivation** for users, services and plans instead of deletion.

## 9. API (REST, JSON, versioned under `/api/v1/`)
- `POST /auth/login` (phone + PIN), `POST /auth/logout`, `GET /auth/me`
- `GET/POST /members`, `GET/PATCH /members/{id}`; `GET /members?search=` (name or phone)
- `GET/POST /services`, `GET/POST /plans`
- `GET/POST /subscriptions`, `POST /subscriptions/{id}/renew`
- `GET/POST /payments` (`?kind=`), `POST /payments/sessions` (single session), `POST /payments/{id}/cancel`
- `POST /checkins` (single), `POST /checkins/sync` (batch from offline queue, idempotent by `client_uuid`), `GET /checkins/active-members?service=` (list for offline cache)
- `GET/POST /daily-sales`, `POST /daily-sales/{id}/close`
- `GET /reports/dashboard` (revenue today/month per service, expiring this week, check-ins today)
- `GET /reports/revenue?from=&to=` (any period up to 3 years: totals by method, previous-period comparison, chart by day/week/month, by service, registrations, counts)
- `GET/POST /staff`, `PATCH /staff/{id}`
- `GET /follow-ups?group=ending|ended|lapsed`, `POST /follow-ups`, `GET /follow-ups/counts`, `GET/PATCH /follow-ups/templates` ("Relances", see section 15)
- `GET /health`
Use pagination, consistent error format `{code, message, details}`, and OpenAPI docs.

## 10. Testing requirements
- Unit tests for every business rule in section 8.
- Permission tests: each role against each endpoint (allowed and forbidden, other gym, other service).
- Sync tests: duplicate `client_uuid`, out-of-order batches, expired-while-offline cases.
- A minimal frontend test for the check-in screen and the offline queue.
- CI-ready: one command runs all tests.

## 11. Offline check-in design
- After login and periodically, the app downloads the active-members list per assigned service into IndexedDB (member id, name, phone, qr_token, end_date per service).
- Check-in decides locally using that list, shows green or red instantly, and stores the check-in in a queue with a `client_uuid`.
- When online, the queue syncs to `POST /checkins/sync`. The server re-validates and returns per-item results. Show a "pending sync" indicator and never lose queued items.
- Everything else may require connection, but fail gracefully with clear messages.

## 12. Security
- Hash PINs (Django password hashers), rate-limit login, lock after repeated failures.
- HTTPS only in production, secure cookies or token storage, CORS restricted.
- No secrets in the repo. Provide `.env.example`.
- Validate all input server-side. Never trust the client for role, gym or price.

## 13. UI design system: Encre & Framboise
*(Chosen with the client in December 2026 from five directions; replaces the earlier pink-and-white brief. Concept page: claude.ai artifact "Fusion Fitness redesign concepts", row "E, refined".)*
- **Colour:** ink `#141414` on paper `#F8F7F5`, white cards with hairline borders `#E7E5E1`. Raspberry `#C2185B` means "do this": **one** raspberry button per screen (Check in, Confirm). Ink buttons record or save; outlined buttons are the alternatives. Status: green (days left), amber (ending soon), raspberry (expired), always said in words too.
- **One gradient**, ink to raspberry glowing from the top-right corner, used only for the day's money on the dashboard.
- **Typography:** Instrument Serif (one weight, never bold) for money, names and greetings; Geist for the interface. Sentence case, no capital-letter labels. Amounts use aligned figures. Both fonts are served with the app.
- **Shapes:** 14px buttons (not pills), 20px cards, sections that open with a fine ink rule, rows split by hairlines (never boxes inside boxes). Segmented switches for choices (method, scan/search). Large tap targets, mobile first (390px).
- **Navigation:** Accueil (the door), Membres, Encaisser (take a payment), Tableau, Plus. The owner sees "Paiements" (read-only) instead of Encaisser. The daily till is called "Caisse du jour" and is one tap from Accueil. Language, theme and sign-out live in the account button (top right). A new member goes straight on to plan and payment. Coach: Accueil and Membres only. The staff app is kept out of search engines (`noindex` meta and `X-Robots-Tag`); the public website lives on the domain root.
- **Dark mode** (Dec 2026): same rules on a night background (`:root[data-theme="dark"]` in `tokens.css`). Follows the phone until the person taps the moon/sun button; the choice is remembered. Chart colours are tokens (`--chart-1..5`), validated for both modes.
- Tokens are defined once in `frontend/src/styles/tokens.css`. Accessibility: every text colour passes 4.5:1, labels on inputs, one visible focus ring.

## 14. Build order and acceptance criteria
1. **Foundation:** Django project, settings split, Postgres via `DATABASE_URL`, users and roles, login, audit log base, health endpoint, tests.
2. **Catalog and members:** services, plans, members with duplicate check.
3. **Subscriptions and payments:** renewal rule, price snapshot, cancellation.
4. **Check-in:** online endpoint, then offline queue and sync endpoint.
5. **Daily sales:** entry, closing, difference.
6. **Dashboard reports.**
7. **React app:** auth and route guards, then screens in the order above, then PWA and offline.
8. **Hardening:** backups script, logging, error tracking hooks, deployment guide, runbook.

Acceptance targets: register and pay a member in under 1 minute; check-in under 5 seconds even offline; the owner sees today's revenue per service without asking anyone; every critical rule has a passing test.

## 15. Out of scope for version 1
Member-facing app and rotating QR, **automatic** reminders by SMS or WhatsApp (v1 has "Relances" instead, Dec 2026: the list of members whose subscription ends within 7 days or ended, a button that opens WhatsApp with the gym's message ready, a person presses send, and the app records who contacted whom; messages written by the main manager), real mobile-money integration (payments are recorded manually), frozen subscriptions and refunds UI, discounts, item-level cafeteria sales and stock, multi-gym "All locations" dashboard, public website. Keep the data model ready for them.

## 16. Open decisions (ask me before assuming)
- ~~Plan prices~~ for Musculation, Gym/Fitness and the combo: decided (section 6). **Still open:** judo, karate and boxing prices and coaches.
- ~~Test data before go-live~~: staff test in the real app, then **one clean start** per gym before real money is recorded (Dec 2026): the only exception to "never delete". `manage.py clean_start` keeps the setup (gym, services, plans, accounts), removes members, subscriptions, payments, check-ins, daily sales and their audit entries, archives every removed row in the `clean_start_archive` schema first, signs everyone out, runs once (`docs/RUNBOOK.md`).
- ~~Whether the owner can edit data~~: **read-only** (Dec 2026). Screens he doesn't use are explained politely ("Your team runs this screen"), never as a refusal.
- ~~Hosting provider and region~~: Render + Neon, both Frankfurt; free plans for the pilot, paid when live (Dec 2026, `docs/DEPLOYMENT.md`).
- ~~Backup destination~~: Google Drive, nightly, encrypted (Dec 2026, `docs/RUNBOOK.md`).
- ~~Gym name~~: the first gym is **Borne 15** (organization Fusion Fitness; created as "TKC" by mistake; migration `organizations/0003` renames it on deploy, `manage.py rename_gym` does the same by hand). Logo and other branding assets: still open.

## 17. How to work with me
- Start with step 1 of the build order. Propose the plan, then implement.
- After each step: run tests, summarize what changed, list what I should review.
- Prefer small, reviewable commits with clear messages.
- If a requirement here conflicts with reliability or security, tell me before deciding.
