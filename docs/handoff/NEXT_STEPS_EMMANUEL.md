# Emmanuel: next steps (December 2026)

The backend is finished and main has everything: steps 1 to 8, hall rental, and the new payment-cancel rule.
The app is about to go online on Render (`docs/DEPLOYMENT.md`), so the focus now is **finishing and testing on real phones**.
Do the tasks in this order. One branch each, pull request, Patrick reviews.

## 1. Finish `frontend/redesign-v2` (branch `frontend/redesign-v2`)
Your redesign is good: tests pass, the bundle is much smaller, and most of the design advice is in. Before it can merge:

1. **Rebase it on main.** Main moved: hall rental, the cancel rule, deploy files.
   ```bash
   git fetch origin
   git switch frontend/redesign-v2
   git rebase origin/main
   ```
   Then run `npm test` and `npm run build`.
2. **Contrast on selected chips.** These four rules put white text on the rose `--primary` (about 3.4:1; the minimum is 4.5:1):
   - `QuickSubscribePage.module.css` `.choicePillActive`
   - `ServicesPage.module.css` `.filterPillActive`
   - `CheckInPage.module.css` `.modeButtonActive`
   - `MemberProfilePage.module.css` `.methodPillActive`
   Use `color: var(--primary-contrast);` like `Button.module.css` already does (about 5.3:1).
3. **Palette: decided, keep raspberry** (Patrick, Dec 2026). The app must match the brief (CLAUDE.md section 13) and the public website. In `src/styles/tokens.css` put back:
   - `--primary: #D81B60` (raspberry), `--gold: #E8B04A`, text `#2A1030`, muted `#8A7390`, background `#FFFAFB`, soft rose `#FCE4EC`
   - remove the olive accent, and set the PWA `theme_color` back to match.
   Keep all your layout and UX work and the Big Shoulders font. Then check contrast again: white text on `#D81B60` is about 4.9:1, which passes, so buttons can use white or plum text.
4. Small leftovers from the review:
   - Daily sales: money fields start **empty**, not prefilled.
   - The "Welcome back" toast must not cover the page title (shorter, or under the header).

## 2. Payment cancel warning + hall rental screens
Everything the API sends and expects is in [rentals-and-payment-cancel.md](rentals-and-payment-cancel.md). In short:
- **Cancel dialog:** before confirming, say what will happen to the subscription ("This also cancels Awa's Weight Room subscription" or "Awa's end date goes back to 2 Jan"). After cancelling, refresh: member, subscriptions, the door's active-members cache, dashboard.
- **Services page:** add type **Rental** (French: Location). No "Add plan" for rental services; leave them out of the check-in door list.
- **Record rental:** a short form on Payments (service, customer name, phone, event date, amount, method, note). The amount starts empty.
- **Payments list:** rental payments have no member; show `customer_name` and `event_date`.
- **Dashboard:** rental services have money, but no check-in counts.
Write tests for the form (required fields, amount > 0) and for the cancel warning text.

## 3. "The server is waking up"
On the free plan the API sleeps after 15 minutes without use and takes **about a minute** to wake. Today a screen just spins for that minute.
- In `src/api/client.js`: if a request takes longer than ~8 seconds, show a calm message such as "Starting the server, this can take up to a minute…" instead of an error. Give up after ~90 seconds with a clear "Server not reachable, try again" message.
- `GET /api/v1/health/live` answers instantly once the server is up and never touches the database. You can call it right after login to wake the server early.
- **Check-in must not wait for this:** it already decides offline from the cache. Keep it that way.
Add a test with a fake slow response.

## 4. Test on a real Android phone (once Patrick has deployed)
The app will be at `https://fusion-fitness-app.onrender.com` (or the name Render gives). Go through `frontend/LAUNCH_CHECKLIST.md` section 3 on a real phone, with mobile data, not Wi-Fi:
- install the PWA, subscribe and pay in under 1 minute, QR scan in bright and dim light
- airplane mode: 5 check-ins, force-close the app, reopen, turn the network on, everything syncs
- the very first request of the morning (sleeping server): what does staff see?
Write what you find as issues or in a short `docs/qa/android-YYYY-MM-DD.md`, with screenshots.

## 5. Later (not now)
- French translation (`src/i18n/`): once the screens are final.
- The client still has to decide plan names and prices, owner edit rights, and the gym's name and logo. Do not hard-code any of them.

## Reminders
- Never push to `main`; one branch per task, Patrick reviews.
- Money comes from the server. The app never computes a price or decides a permission on its own; it only shows what the API returns.
- Don't hard-code `onrender.com` anywhere: the API address comes from `VITE_API_URL`.
