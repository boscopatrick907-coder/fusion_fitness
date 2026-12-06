# Runbook: what to do when…

For whoever looks after Gym Manager. Setup is in [DEPLOYMENT.md](DEPLOYMENT.md).
Golden rules: **never edit money data directly in the database** (cancel in the app, with a reason), and **never restore over the live database** (restore next to it, check, then switch).

| Where to look | What it tells you |
|---|---|
| `https://<api>/api/v1/health` | `200 ok` = API and database fine. `503` = database problem. |
| Render dashboard → service → **Logs** | One JSON line per event. Search for `"level": "ERROR"`. |
| Render → service → **Events** | Deploys, failures, restarts. |
| Neon dashboard → **Monitoring / Usage** | Database awake? Compute hours left this month? |
| GitHub → **Actions** | CI results and nightly backups (green = done). |
| Sentry (if set up) | Crashes with the line of code. |

---

## Backups

### How it works
Every night at 02:17 (Yaoundé) GitHub Actions runs `ops/backup/backup.sh` (workflow `.github/workflows/backup.yml`):
1. `pg_dump` of the whole database.
2. Checks every critical table is in it (members, subscriptions, payments, check-ins, sales, audit log, users).
3. **Restores it into an empty scratch database and compares row counts.** A backup that cannot be restored fails here.
4. Encrypts it with AES-256 (the file holds phone numbers and PIN hashes).
5. Uploads to Google Drive `FusionFitnessBackups/daily/`, checks the size, deletes daily copies older than 30 days. The backup of the 1st of each month is also copied to `monthly/` and kept forever.

If any step fails the run is red and GitHub emails the repository owner.

### One-time setup (about 20 minutes)
Use the **gym's Google account** if possible, so the gym owns its backups.

1. **Install rclone** on your computer: rclone.org/downloads.
2. **Connect it to Google Drive:**
   ```bash
   rclone config
   ```
   - `n` (new remote), name: **`gdrive`** (exactly this, the workflow uses it)
   - Storage: **Google Drive** (`drive`)
   - `client_id` and `client_secret`: leave empty
   - scope: **`drive.file`**: rclone can only see and delete the files it created itself, never the rest of the Drive
   - `root_folder_id`, `service_account_file`: leave empty; advanced config: `n`
   - auto config: `y`, a browser opens: log in with the gym's Google account and allow
   - shared drive: `n`, then `y` to keep the remote
   Test it: `rclone mkdir gdrive:FusionFitnessBackups` then `rclone lsd gdrive:` shows the folder.
3. **Make a passphrase:**
   ```bash
   openssl rand -base64 32
   ```
   **Without it, no backup can ever be opened.** Save it in two places that are not this computer, for example a password manager and a printed copy kept by the owner.
4. **Add three GitHub secrets.** In the repository, go to Settings → Secrets and variables → Actions → New repository secret:
   - `BACKUP_DATABASE_URL`: the Neon **direct** connection string (no `-pooler`)
   - `BACKUP_PASSPHRASE`: the passphrase
   - `RCLONE_CONFIG`: the whole content of your rclone config file (`rclone config file` prints where it is)
5. **Run it once now:** Actions → Nightly backup → Run workflow. Wait for green, check the file in Drive.
6. **Restore it as a drill** (next section). A backup you have never restored is a hope, not a backup.

### Restore a backup
Restore into a **new, empty** database, check it, then switch the API to it. `restore.sh` refuses a database that already has tables.

1. Neon dashboard → **Databases → New database**, e.g. `restore_2026_12_02` (or a new branch). Copy its **direct** connection string.
2. On your computer (rclone configured, PostgreSQL client tools installed, same major version as Neon or newer):
   ```bash
   rclone lsf gdrive:FusionFitnessBackups/daily
   ```
   ```bash
   TARGET_DATABASE_URL='postgresql://...new database...' BACKUP_PASSPHRASE='...' ops/backup/restore.sh gdrive:FusionFitnessBackups/daily/fusion-fitness_2026-12-02_0217.dump.gpg
   ```
   It prints the time of the latest payment in the backup.
3. Check it: log in with a test copy of the app, or count members and payments with `psql`.
4. To go live with it: Render → `fusion-fitness-api` → Environment → `DATABASE_URL` = the new database's **pooled** string → Save (Render redeploys). Update `BACKUP_DATABASE_URL` on GitHub too.
5. Anything recorded after the backup time is not in it. Ask the staff to re-enter that day's payments from their notes, and let the door phones sync: queued check-ins are sent again and the server skips duplicates.

For a mistake made in the last few hours, Neon's own **Restore** (dashboard → Restore / branches) may be quicker than a nightly backup. Check how far back your plan allows.

### Things that will make backups fail
- **Google access revoked** (password change, "remove access" in the Google account): run `rclone config reconnect gdrive:` on your computer and paste the new config into the `RCLONE_CONFIG` secret.
- **The repository has no activity for 60 days:** GitHub pauses scheduled workflows on public repositories and emails you. Actions → Nightly backup → **Enable workflow**.
- **Neon upgraded to a newer Postgres:** `pg_dump` must be at least as new. Change `18` in `backup.yml` to the new version.

---

## Demo data for testing (before launch only)

To try every screen before the real launch, `seed_demo` fills the gym with
clearly fake activity over the last 90 days: 24 members named "Test …" with
phones +237 699 00 00xx, subscriptions (active, ending soon, expired), door
sessions, registration fees, 30 days of cafeteria and car-wash tills, two hall
rentals and today's check-ins. Prices come from the real plans.

1. Render → **fusion-fitness-api** → Environment → add `SEED_DEMO_GYM` = `Borne 15` → Save and deploy.
2. Deploy log: `Demo data added to "Borne 15": …`
3. Remove `SEED_DEMO_GYM`.

It runs once, and it **refuses once the gym is live** (after the clean start),
so demo data can never mix with real money. The clean start removes all of it.

## Clean start (once, on launch day)

Staff test the real app with made-up members and payments. Before the first
real customer, one clean start removes that test activity. It is the only time
anything is deleted (decided with the client, Dec 2026).

**Kept:** the gym, services, plans and prices, the owner, main manager and
staff accounts. **Removed:** members, subscriptions, payments, check-ins, daily
sales, and the history entries about them. Every removed row is first copied
into the database schema `clean_start_archive` (tables ending with the date),
so nothing is truly lost. Everyone is signed out.

1. Make sure **no real money** has been recorded yet. Everything in the app is removed.
2. On every staff phone, open Accueil: the "pending sync" indicator must be at
   zero (or tap "Synchroniser").
3. Render → **fusion-fitness-api** → Environment → add `CLEAN_START_GYM` = `Borne 15`
   (exactly the gym name) → Save and deploy.
4. In the deploy log, look for `Clean start for "Borne 15": …` and `Done.`
5. Remove `CLEAN_START_GYM` from the environment (it would do nothing again,
   but keep the settings tidy).
6. Every staff member logs in again. Receptionists tap "Actualiser la liste".

It runs only once per gym: a second attempt says "already done" and changes
nothing. To preview without changing anything, run from a computer with the
Neon connection string in `DATABASE_URL`:
`python manage.py clean_start --gym "Borne 15"` (a dry run).

## The API is down or very slow
1. Open `/api/v1/health`.
   - **No answer for about a minute, then OK:** the free plan was asleep. Normal; nothing to do.
   - **503, database error:** go to *The database is down* below.
   - **No answer at all:** Render → Events. If the last deploy failed or the service crashed, see *A deploy broke something*.
2. Meanwhile the **door keeps working offline**. Tell staff to keep checking in; the phones sync later. Payments and sales need the API: write them on paper with the time and enter them when it is back.

## The database is down (health says 503)
1. Neon dashboard: is there an incident banner? Is the project suspended?
2. **Usage → compute hours used up** (free plan): the database stays off until next month unless you upgrade. Upgrade to Launch (pay as you go), and it starts again within minutes. Then plan the move to paid plans (DEPLOYMENT.md, "what free costs you").
3. Password changed or project moved: update `DATABASE_URL` on Render (pooled string) and `BACKUP_DATABASE_URL` on GitHub (direct string).

## A deploy broke something
1. Render → `fusion-fitness-api` (or `-app`) → **Deploys** → the last good one → **Rollback**. Takes a minute.
2. Then fix it on a branch with a test that catches the problem, and merge.
3. If the broken deploy included a migration, the rollback runs old code on the new tables. That is fine if migrations follow the rule in DEPLOYMENT.md section 7. If not, ask before doing anything else.

## The door phone shows "Pending sync" that never goes away
1. Is the phone online? Tap **Sync now**.
2. Is the API awake? Open `/api/v1/health` on the same phone.
3. Items marked **Needs attention** were synced, but the server disagreed with the phone (for example, the subscription had expired while the phone was offline). The server keeps them as refused check-ins. This is expected, not an error.
4. **Never clear the app's data or uninstall the app** while items are pending: the queue lives on the phone until it is synced.

## A staff member forgot their PIN or is locked out
- Locked after 5 wrong PINs: wait 15 minutes, or reset the PIN.
- Normal case: the main manager opens **Staff → the person → Reset PIN**. The owner can do it for the main manager.
- Nobody who can reset is able to log in (emergency): from your computer, with the Neon **direct** string:
  ```bash
  DATABASE_URL='postgresql://...direct...' python manage.py reset_pin --phone 6XXXXXXXX
  ```
  It asks for the new PIN, unlocks the account, logs out the person's devices and writes the change to the audit log.

## A payment or a sale was entered wrong
Never edit or delete it in the database. In the app:
- **Payment:** main manager → Payments → the payment → **Cancel**, with a reason. If it paid for a subscription, the subscription loses those days (or is cancelled if nothing else paid for it). Then record the correct payment.
- **Closed day of sales:** only the main manager can edit it; the change is logged.
Everything is in the audit log (who, when, before and after).

## A phone was lost or stolen
1. Staff → that person → deactivate, or Reset PIN. Their login then stops working.
2. Make a new account or PIN for the new phone.

## Monthly check (10 minutes)
- [ ] GitHub Actions: every night's backup is green.
- [ ] Restore last night's backup into a scratch database (Restore a backup, steps 1 to 3), then delete the scratch database.
- [ ] Neon usage: storage and compute hours.
- [ ] Render: no failed deploys, no repeated restarts.
- [ ] Sentry: new crashes?
