# Fusion Fitness: what we built and what comes next

*Status on 10 December 2026. Gym: **Borne 15** (Complexe Fusion Fitness, Yaoundé).*

## In one paragraph

A management app for the gym, used on the team's phones. It lets members in at the door (even
without internet), registers members and sells subscriptions, records every franc with its payment
method, runs the cafeteria and car-wash tills, reminds members whose subscription ends, and shows the
owner his revenue live. It is built, tested and online. What is left before real money: backups,
a few prices, the team's tests, and one clean start.

## Where it lives

| What | Where |
|---|---|
| The app (phones) | `fusion-fitness-borne115.vercel.app` (Vercel), installable like an app |
| The server (API) | `fusion-fitness-api.onrender.com` (Render, Frankfurt) |
| The database | Neon PostgreSQL (Frankfurt) |
| The code | GitHub `boscopatrick907-coder/fusion_fitness`, one pull request per change |
| Keep-awake ping | cron-job.org calls `/api/v1/health/live` every 5 minutes |
| Rules of the project | `CLAUDE.md` (the brief), `docs/DEPLOYMENT.md`, `docs/RUNBOOK.md` |

## Who uses it

| Account | Who | What they do |
|---|---|---|
| Owner | Le Papa de Lovely | Sees everything live, read-only: revenue, payments, tills, follow-ups, staff |
| Main manager | Gérant principal | Runs the gym: prices, staff accounts, cancellations, till corrections, messages |
| Service manager (reception) | Abdou Khadre Fall | The door, new members, subscriptions, payments, follow-ups for his services |
| Service manager (cashier) | Yaye Fall (Cafétéria), Ranma (Lavage auto) | Enter and close the daily till of their service |

Coach accounts exist on the server but are no longer offered in the app (decided Dec 2026).

## What we built

### At the door (Accueil)
- Check-in by **QR pass** (camera) or by **search** (name or last 4 digits of the phone).
- **Works offline**: the member list is kept on the phone, entries wait in a queue and sync when the
  network comes back. One entry per member per service per day.
- Green or red answer with the reason (expired, no subscription for this door).
- **Single sessions (séance)** sold at the door, name optional.
- Combos: "Muscu + Fitness" opens both rooms.

### Members and money
- New member in under a minute, **no duplicates** (same phone = same member).
- Subscriptions with the client's prices; **registration fee 5 000 FCFA once per member, ever**.
- Renewal extends the date (from the old end if still active, from today if expired).
- Methods: cash, MTN MoMo, Orange Money. The price always comes from the plan (server side).
- **Payments are never deleted**: only the main manager cancels, with a reason; cancelling takes back
  the days it bought.
- Hall rental: one payment per booking (name, phone, event date, agreed amount).
- Member **QR pass** sent to the member by WhatsApp.
- Payments list grouped by day.

### Daily till (Caisse du jour): cafeteria and car wash
- Dark card with the day's total and the cash / MoMo / Orange split, live while typing.
- Save during the day, **close in the evening with the cash counted**: the app shows the difference.
- Last 7 days as bars, history you can open. After closing, only the main manager corrects (logged).

### Relances (follow-ups on WhatsApp)
- Three lists: **ending** within 7 days, **ended** 1 to 30 days ago, **former** members.
- The WhatsApp button opens the chat with the message ready; the person presses send.
- The app notes who contacted whom ("Relancé le 8 déc. · Abdou"), so nobody writes twice.
- The main manager writes the messages once (`{prenom}`, `{service}`, `{date}`, `{salle}`).
- Nothing is sent automatically.

### For the owner and the manager
- **Dashboard** for any period (today, 7 days, month, 3/6/12 months, custom dates): revenue,
  comparison with the period before, chart, average per day, best day, split by method and by service,
  new members, sessions, check-ins, and a "to do" list (subscriptions ending, tills not closed).
- Staff accounts with phone + PIN, each person sees only their services; nobody sees the phone
  number of someone above them.

### Quality and safety
- Every change on members, subscriptions, payments, tills, follow-ups and staff is written to an
  **audit log that cannot be edited or deleted**.
- PINs hashed, login rate-limited, account locked after repeated wrong PINs.
- Business rules are enforced on the server, not only on the screen.
- **Automated tests**: 399 backend tests and 168 frontend tests, run by GitHub on every pull request.
- The staff app is hidden from Google (`noindex`).

### Look and feel
- Design "Encre & Framboise": ink, paper and one raspberry button per screen; Instrument Serif and Geist.
- New logo: the **C monogram**.
- French (default) and English, light and dark mode, made for the phone (390px).
- Installs on the home screen (Android banner, iPhone instructions), updates itself.
- A clean "server waking up" screen instead of a blank wait.

### Documents delivered
- User guides: owner (FR and EN), main manager, reception, cashier (cafeteria and car wash).
- Staff accounts guide, "Tests before opening" sheet (FR and EN).
- Google referencing guide (domain, Google Business Profile, Search Console).

## Next steps

### 1. Before real money (must do)
- [ ] **Switch on the nightly backups**: add `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE` and
      `RCLONE_CONFIG` as GitHub secrets (workflow `backup.yml`, Google Drive, encrypted). *Today
      nothing is copied anywhere if the database has a problem.*
- [ ] **Judo, karate and boxing prices** from the client; the manager enters them (Plus → Services).
- [ ] **Tom's account**: switch it from coach to service manager with Judo (Personnel → Modifier).
- [ ] **Team tests** in the real app, each person with their own account ("Tests before opening" sheet).
- [ ] **Clean start** once, the day before real money: removes the test data, keeps the setup
      (`docs/RUNBOOK.md`).

### 2. For the launch (small cost, paid by the client)
- [ ] **Domain** (.com, about 10–11 $ a year, Cloudflare or Porkbun). App on `app.<domain>`,
      public website on the root.
- [ ] **Paid hosting**: Render Starter (about 7 $ a month) so the server never sleeps; move the app
      off Vercel's free plan (non-commercial use only). Then the cron-job.org ping can stop.
- [ ] **Google Business Profile** for "Complexe Fusion Fitness", verified, with photos and hours.
- [ ] A one-page **public website** on the domain (hours, prices, map, WhatsApp button).

### 3. Small improvements (quick for us)
- [ ] Count wrong PINs per phone rather than per connection (behind Vercel all phones may look like one).
- [ ] Add the Relances page to the reception guide.
- [ ] Update `CLAUDE.md` for the C logo and the cron-job.org ping; retire the old
      `docs/handoff/NEXT_STEPS_EMMANUEL.md` (written before the redesign).

### 4. After launch (from real use)
- [ ] Member photo shown at the door when the pass is scanned (stops pass sharing).
- [ ] On the owner's dashboard: members who renewed after a follow-up.
- [ ] A member page or app with a pass that changes every few seconds (phase 2).
- [ ] The three other gyms: the data model is already ready for several locations.
- [ ] Later, if needed: automatic WhatsApp reminders (Meta's paid API), mobile-money integration,
      cafeteria items and stock.

## Decisions taken with the client (December 2026)

- Owner is read-only; prices and plans are set by the main manager.
- Laundry was a mistake: the service is **car wash (Lavage auto)**.
- Single sessions sold at the door, no registration fee.
- Registration fee 5 000 FCFA, once per member.
- Cancelling a subscription payment takes back what it bought.
- Coach accounts set aside.
- One clean start before real money (the only exception to "never delete").
- Hosting: Render + Neon in Frankfurt; backups to Google Drive, nightly, encrypted.
