# Gym Manager: who does what

Two people, learning as we go. **Patrick = backend (Django)**, **Emmanuel = frontend (React)**.
Swap if that fits you better. Tick a box when its pull request is merged.

## How we work (both)
- Never push to `main`. One branch per task: `backend/<task>` or `frontend/<task>`.
- Open a pull request (PR). The **other** person reviews and merges it. Ask questions in the PR, that is how we both learn.
- All tests must pass before merging (`cd backend && pytest`, later `cd frontend && npm test`).
- Before building a screen, agree what the endpoint sends and returns. The backend publishes docs at `/api/v1/docs`.
- Stuck for more than an hour? Ask the other person or Claude, do not stay blocked.

## Skills per person
| Patrick (backend) | Emmanuel (frontend) |
|---|---|
| `/code-review` before each PR | Superdesign or Stitch for mockups |
| `/security-review` on login, permissions, payments | Impeccable `shape` before a screen, `critique` after |
| `/simplify` to keep code readable | `frontend-design` while coding screens |
| `/run` to start the API and try it | UI Design Review `review` then `polish` |

Per screen (Emmanuel): mockup → `shape` → build → `review` → `polish` → `critique` → PR.
Per feature (Patrick): models → API → tests → `/code-review` → PR.

## Patrick: backend
- [x] **Step 1 Foundation:** settings, Postgres via `DATABASE_URL`, users and roles, login with phone + PIN, audit log, health endpoint, tests, CI
- [x] **Step 2 Catalog and members:** services, plans, user-service assignment, members with duplicate phone check, staff endpoints
- [x] **Step 3 Subscriptions and payments:** renewal rule, price snapshot, payment cancellation
- [x] **Step 4 Check-in (server):** single check-in, active-members list, batch sync endpoint
- [x] **Step 5 Daily sales:** entry, closing, difference
- [x] **Step 6 Dashboard reports**

## Emmanuel: frontend
- [x] **F1 Setup:** install skills in Claude Code, `/impeccable init`, create `frontend/` with Vite + React, install the packages from `SETUP.md`
- [x] **F2 Design system:** CSS variables from `CLAUDE.md` section 13, components: Button, Card, StatusChip, Modal, Toast, RingProgress
- [x] **F3 Login + route guards** (fake data first, then the real `/api/v1/auth/login` once Step 1 is merged)
- [x] **F4 Members list and Member profile** (after Step 2)
- [x] **F5 Services and plans, Staff** (after Step 2)
- [x] **F6 Payments** (after Step 3)
- [x] **F7 Daily sales** (after Step 5)
- [x] **F8 Owner dashboard** (after Step 6)

## Together
- [x] **Offline check-in:** Check-in screen, Dexie cache, sync queue, "pending sync" indicator (Emmanuel) + sync endpoint and its tests (Patrick). Design it together before coding.
- [x] **Step 8 Hardening:** backups, error tracking, deployment guide, runbook (`docs/DEPLOYMENT.md`, `docs/RUNBOOK.md`)
- [x] **Hall rental + payment cancel rule** (client decisions, Dec 2026). Frontend part: `docs/handoff/rentals-and-payment-cancel.md` (Emmanuel)
- [ ] **Go live (Patrick, needs the gym's accounts):** Neon, Render Blueprint, `bootstrap_org`, Google Drive + GitHub secrets for backups, first restore drill, Sentry
- [ ] **Android QA on a real phone** (`frontend/LAUNCH_CHECKLIST.md`, both)
- [ ] **Open decisions for the client** (`CLAUDE.md` section 16): plan prices, owner edit rights, gym name and logo (hosting: Render + Neon; backups: Google Drive, decided Dec 2026)
