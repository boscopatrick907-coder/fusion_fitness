# Deployment guide

How to put Gym Manager online: **Neon** (database) + **Render** (API and app) + **GitHub Actions** (nightly backups to Google Drive).
Everything here is free to start. Create the accounts **in the gym's name** where possible (SETUP.md section 6), so the gym owns its data.

```
Phones (PWA) ──HTTPS──> fusion-fitness-app.onrender.com   (React, static, always on)
                    └─> fusion-fitness-api.onrender.com   (Django, sleeps when idle on the free plan)
                                     │
                                     └──> Neon Postgres (Frankfurt)
GitHub Actions, every night 02:17 ──> dump, test, encrypt ──> Google Drive
```

## Before you start: what "free" costs you
| Piece | Free plan limit | What it means for the gym |
|---|---|---|
| Render API | Sleeps after 15 min with no requests, about 1 min to wake | First screen of the morning is slow. **The door still works**: check-in is offline-first and syncs when the API is awake. |
| Render app | None that matters (static files) | Always fast. |
| Neon database | 1 GB storage, **about 100 compute-hours a month**, sleeps after 5 min idle | 1 GB is years of data. Compute hours are the real limit, see below. |
| GitHub Actions | Free for public repositories | Backups cost nothing. |

**Neon compute hours.** The database is awake whenever the app is used, plus 5 minutes. The smallest size uses about 0.25 compute units, so 100 compute-hours ≈ **400 awake hours a month ≈ 13 hours a day**. The gyms are open 16.5 hours a day. During a quiet pilot it fits. With staff using the app all day it may not, and **when the hours run out, Neon stops the database until the next month** (the door keeps working offline, nothing else does).
- Watch it: Neon dashboard → Usage, once a week during the pilot.
- When the gym goes live for real, switch Neon to the paid **Launch** plan (pay for what you use, no monthly minimum) and Render to **Starter**, so the API never sleeps. CLAUDE.md: "Production hosting is paid by the client". Check current prices on neon.com/pricing and render.com/pricing.
- Render's health check uses `/api/v1/health/live`, which never touches the database, so the host's pings do not keep Neon awake.

## 1. Neon: the database
1. Sign up at neon.com, create a project **fusion-fitness**, region **AWS Europe (Frankfurt)**, latest Postgres version.
2. Dashboard → **Connect**. Copy two connection strings:
   - **Pooled** (host contains `-pooler`): for the API (`DATABASE_URL` on Render).
   - **Direct** (no `-pooler`): for backups (`BACKUP_DATABASE_URL` on GitHub) and for running commands from your computer.
   Both end with `?sslmode=require`. Keep them secret: they contain the password.

## 2. Render: the API and the app
1. Sign up at render.com with GitHub, give it access to the `fusion_fitness` repository.
2. **New → Blueprint**, pick the repository. Render reads `render.yaml` and proposes two services:
   - `fusion-fitness-api` (Python, free, Frankfurt)
   - `fusion-fitness-app` (static site)
3. It asks for the values marked `sync: false`:
   - `DATABASE_URL`: the Neon **pooled** string.
   - `SENTRY_DSN`: leave empty for now (section 5).
4. Click **Apply**. The API build runs `backend/build.sh`: installs packages, refuses to continue if the production settings are unsafe, collects static files, applies migrations.
5. If Render gave the services other names (because a name was taken), update these to the real addresses, in `render.yaml` and on the dashboard:
   - API: `DJANGO_ALLOWED_HOSTS` = the API host, `CORS_ALLOWED_ORIGINS` = `https://` + the app host.
   - App: `VITE_API_URL` = `https://` + the API host + `/api/v1`, then **Manual Deploy → Clear build cache & deploy** (Vite puts it in the build).
6. Check: open `https://fusion-fitness-api.onrender.com/api/v1/health`. Expected: `{"status": "ok", "database": "ok", ...}`.

**Real client IP.** `NUM_PROXIES=1` tells Django how many proxies sit in front of it, so login rate limiting sees the phone's IP. After the first deploy, log in with a wrong PIN once, look at the API log line for the request, and check the IP is a public address (not 10.x). If it is not, ask in the PR before changing the number.

## 3. First accounts
Render's free plan has no shell, so run this **from your computer** (in `backend/`, with the packages installed), using the Neon **direct** string:

```bash
DATABASE_URL='postgresql://...direct...' python manage.py bootstrap_org --org "Fusion Fitness" --gym "Borne 15" --city "Yaoundé" --owner-name "Owner Name" --owner-phone 6XXXXXXXX --manager-name "Manager Name" --manager-phone 6XXXXXXXX
```

It asks for the two PINs. Then log in on the app as the main manager and create services, plans and staff there.

## 4. Backups to Google Drive
See [RUNBOOK.md, section Backups](RUNBOOK.md#backups) for the full setup (rclone, passphrase, the three GitHub secrets) and how to restore. Do it **before** real data goes in, then run the workflow once by hand and restore that backup as a drill.

## 5. Crash reports (optional, recommended)
1. Sign up at sentry.io (free plan), create a **Django** project and a **React** project.
2. Render → `fusion-fitness-api` → Environment: `SENTRY_DSN` = the Django DSN.
3. Render → `fusion-fitness-app` → Environment: `VITE_SENTRY_DSN` = the React DSN, then redeploy.
Only crashes are sent. Request bodies, cookies and headers never are (a login carries a PIN): see `backend/apps/core/errortracking.py`.

## 6. Uptime monitor (optional)
UptimeRobot (free) on `https://fusion-fitness-api.onrender.com/api/v1/health`, every 30 minutes, alert by email.
Do **not** check every 5 minutes on the free plans: it keeps the API and the database awake all day and uses up Neon's compute hours.

## 7. Updating
Merge to `main`. CI runs the tests; Render builds and deploys both services. If a build fails, the previous version keeps running and Render emails you.
Database migrations run during the build. Write them so the old code still works for the few seconds before the new version starts (add columns as nullable or with a default; never rename or drop in the same release).

## Settings reference (API)
| Variable | Required | Example / meaning |
|---|---|---|
| `DJANGO_SETTINGS_MODULE` | yes | `config.settings.prod` |
| `DJANGO_SECRET_KEY` | yes | Long random string (Render generates it) |
| `DJANGO_ALLOWED_HOSTS` | yes | `fusion-fitness-api.onrender.com` |
| `DATABASE_URL` | yes | Neon pooled connection string |
| `CORS_ALLOWED_ORIGINS` | yes | `https://fusion-fitness-app.onrender.com` |
| `NUM_PROXIES` | recommended | `1` |
| `TOKEN_TTL_DAYS` | no | `30` (days before staff must log in again) |
| `SENTRY_DSN` | no | Crash reports |
| `OWNER_CAN_CANCEL_PAYMENTS` | no | Open decision, off by default |

The API refuses to start if a required one is missing, so a mistake shows immediately in the deploy log.

## 8. The app is served by Vercel (December 2026)
Some Cameroonian mobile networks cut connections to `*.onrender.com`, so phones could not open the app without a VPN. The app is therefore served from **Vercel** (`vercel.app` is reachable), and Vercel passes every `/api/...` request on to the Django API on Render (`frontend/vercel.json`). Phones never contact Render directly.

- Vercel project: `fusion-fitness` (team boys_band), linked to this repository, root directory `frontend`. Every merge to `main` deploys it, like Render.
- No `VITE_API_URL` is needed on Vercel: the app calls `/api/v1` on its own address.
- Vercel waits about 30 seconds for the API. The GitHub workflow `keep-api-awake.yml` pings `/api/v1/health/live` every 10 minutes during opening hours so the free Render API never has to wake up while staff wait. It does not touch the database.
- The old Render static site (`fusion-fitness-app.onrender.com`) still works through a VPN; it can be suspended once everyone uses the Vercel link.
