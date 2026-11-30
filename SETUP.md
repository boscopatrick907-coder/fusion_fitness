# Gym Manager: tools and setup checklist

Companion to `CLAUDE.md`. Lists what is already enabled, what still needs installing, and in which environment. Check each item against its official page before installing, since versions and commands change.

## 1. Already enabled (in the Claude chat)
These were enabled during our design work. They help with design in the chat, not inside your code project.

| Name | Type | Used for |
|---|---|---|
| frontend-design | Anthropic skill | Distinctive design process: plan, check against brief, build, critique |
| UI Design Review | Plugin (UXKIN) | `review`, `polish`, `compare`: find and fix UI problems, compare with real products |
| Superdesign | Plugin | Design and redesign screens on a canvas, with branchable drafts |

## 2. To install in Claude Code (where you build the app)
Skills and plugins from the chat do not automatically exist in Claude Code. Install them there.

| Tool | Why | How (verify on the official README) |
|---|---|---|
| Claude Code | Builds the project from `CLAUDE.md` | Install from the official Claude Code docs |
| frontend-design | Same design process while coding the React screens | Install from the Claude Code plugin list |
| Impeccable (official repo: `pbakaus/impeccable`) | Writes `PRODUCT.md` and `DESIGN.md`, plans UX before code (`shape`), reviews (`critique`) | In Claude Code: `/plugin marketplace add pbakaus/impeccable`, then open `/plugin` and install it |

Safety notes for Impeccable:
- Install only from the official repo. Other repos with the same name may be copies or forks.
- It can run scripts on your computer (for example `npx impeccable` commands). Read what it runs before approving.
- Test it on one screen first and compare the result with your current design.

After installing, in Claude Code run `/impeccable init`, then use `shape` before each screen and `critique` after it.

**Status:** Impeccable 4.12.0 is installed for this project in `.claude/settings.json`
(marketplace `pbakaus/impeccable`, reviewed before install). Claude Code offers to install it
when you open the repo. What it does on your machine:
- Downloads its engine once from the project's GitHub releases and checks it against pinned SHA-256 checksums.
- Runs short automatic checks when a session starts, after file edits, and when Claude finishes a turn.
- Has optional anonymous telemetry. Turn it off on your machine with `impeccable telemetry off` or `DO_NOT_TRACK=1`.

## 3. Software on your computer
| Tool | Needed for |
|---|---|
| Git and a GitHub account | Version control, backups of your code |
| Python 3.12 or newer | Django backend |
| Node.js (current LTS) | React build tools |
| A code editor (VS Code) | Editing |
| PostgreSQL client or Docker (optional) | Running Postgres locally like production |

## 4. Backend packages (Python)
Put these in `backend/requirements.txt`:
- `django`
- `djangorestframework`
- `django-cors-headers`
- `dj-database-url`
- `psycopg` (Postgres driver)
- `gunicorn` (production server)
- `whitenoise` (serves static files)
- `pytest` and `pytest-django` (tests)

## 5. Frontend packages (Node)
Create with Vite (React template), then add:
- `react-router-dom`
- `@tanstack/react-query`
- `zustand`
- `dexie` (offline storage)
- `vite-plugin-pwa` (installable app and service worker)
- `vitest` and `@testing-library/react` (tests)

## 6. Accounts and services to create
Create these in the gym owner's name where possible, so the gym owns its data.

| Service | Purpose | Cost note |
|---|---|---|
| Neon (or other managed Postgres) | Production database | Free plan for the pilot, small monthly cost later |
| Always-on host (Render, Fly.io or similar) | Runs the Django API | Free tiers sleep when idle, so use a paid always-on plan for real use |
| Uptime monitor | Alerts you if the API is down | Free plans exist, check current terms |
| Error tracking (for example Sentry) | Shows crashes with details | Check the free plan |
| Cloud storage for backups | Nightly database export | Check pricing |
| Stitch (Google) | Design mockups | Free to use, check current terms |

## 7. Order of setup
1. Install Git, Python, Node and Claude Code.
2. Create the GitHub repo and put `CLAUDE.md` and this file at the root.
3. Install frontend-design and Impeccable in Claude Code, then run `/impeccable init`.
4. Create the Neon database and keep the connection string in an environment variable, never in the code.
5. Start build step 1 from `CLAUDE.md` (backend foundation).
6. Create the host, uptime monitor and error tracking before the pilot.

## 8. Still to decide
- Final design concept and brand assets (gym name, logo, photos)
- Hosting provider and region
- Backup destination and schedule
- Who pays for hosting and database (recommended: the gym, in an account in its name)
