# Frontend design review: advice for Emmanuel

Reviewed on 30 Nov 2026, after step 7 (branches F1 to F8). The app was run in a
phone-sized browser (390 × 844) against the **real Django backend** (PostgreSQL,
sample data), logged in as owner, main manager, boxing manager and cafeteria manager.

Short version: **the app works, and it works well.** Every flow passed end to end,
including check-in with the network switched off. What follows is about making it
look and feel as good as it works. The list is ordered by how much it helps the
people at the gym, most important first.

![The door: online, then offline, then synced](checkin-offline-flow.png)

---

## What is already very good (keep it)

- **The check-in screen is the best screen in the app.** Big green "ACCESS GRANTED" /
  red "REFUSED — SUBSCRIPTION EXPIRED", the member's name and date, an offline banner
  with the number of items waiting, a pending badge on the tab. Someone at the door
  understands it in one second. This is exactly what section 11 of the brief asked for.
- **One queue for online and offline check-ins.** Simple, and it means there is only
  one path to test. Queued items are never thrown away.
- **Quick subscribe & pay** really fits in under a minute: member → service & plan →
  method, with the total to collect in big type and "valid until 30 Dec 2026" shown
  *before* paying. Good copy.
- **Role guards** with a clear "Access restricted" screen, and each role landing on its
  own home page (cafeteria manager on Sales, boxing manager on Check-in).
- **Design tokens** in `src/styles/tokens.css`, shared components, 44px tap targets,
  `inputMode="numeric"` on money fields, empty states that say what to do next.
- **Tests with fake API responses (MSW)** for every page. Keep doing this.

---

## What I already fixed in your code (branch `frontend/review-fixes`)

So you know what changed and why. Each one is a small, separate change.

1. **Main manager menu:** Payments and Services were missing from the bottom bar, so
   the person who manages plans and cancels payments had to type the address.
   The bar keeps your 5-item rule: *Dashboard, Check-in, Members, Payments, More*,
   and **More** opens a page with Sales, Services and Staff
   (`src/pages/MorePage.jsx`, `getMoreItemsForUser` in `src/auth/roles.js`).
   "More" stays highlighted while you are on one of its pages.
2. **"Needs attention" only when the door and the server disagree:** before, a member
   the door had *already refused* (expired) also landed in "Needs attention" after
   sync. Now only two cases are flagged: the server could not process the item, or
   the door let the person in but the server refused (`needsAttention()` in
   `src/offline/syncEngine.js`, with tests).
3. **Online vs offline check-ins:** every check-in was saved as "offline" on the
   server, because everything goes through the queue. The queue now remembers whether
   the phone was online at the scan, and the backend stores it.
4. **Smaller first load:** pages load when first opened (`React.lazy`), except Login
   and Check-in, which must work at once. The main file went from ~690 KB to 495 KB.
   The service worker still stores every page, so offline still works after the
   first visit.

All 105 tests pass, the build works, and the full browser run was repeated after the fixes.

---

## Design advice, most important first

![Screens reviewed](screens-reviewed.png)

### 1. Make dangerous actions look dangerous (Payments page)
Every payment row has a big pink **Cancel payment** button, the same pink as
"Quick subscribe & pay". Cancelling money is rare and serious; right now it is the
most visible thing on the screen, repeated on every row.

- Move "Cancel payment" into the payment's detail (tap the row → detail sheet), or a
  small "⋯" menu on the row.
- Give destructive actions their own style: outlined or text button in the
  **expired red** (`--status-expired`), never the primary pink.
- Keep the reason dialog you already have. It is good.

### 2. Let pink mean "act", not "everything"
Pink is used for buttons, chips, selected tabs, money amounts, totals, headers and
destructive actions. When everything is pink, nothing stands out.

- **Pink (`--primary`)** = the one main action on the screen, and the selected state.
- **Plum (`--text`)** = money amounts and totals. Big numbers in plum read as
  facts; pink numbers read as buttons.
- **Status colours** only for status (green active, amber expiring, red expired).

### 3. Put "Expiring this week" near the top of the dashboard
It is the most *useful* block for the owner (people to call before they leave), and
right now it is the last thing on the page. Suggested order: today's revenue → expiring
this week (with a **Call** button on each member, `tel:` link) → check-ins today →
payment methods → per-service list.

### 4. Big numbers on one line
"71 000 FCFA" breaks onto two lines in the revenue cards, with "FCFA" alone on the
second line. Set the unit smaller on the same line (`71 000` big, `FCFA` at ~40% size),
or let the two cards stack full width on phones so the number has room.

### 5. Fix the text colour contrast
`--text-muted: #8A7390` on the pink background is about **4.1 : 1**; the minimum for
normal text is 4.5 : 1 (we had the same problem on the website). Use `--text-subtle`
(`#6E5874`, which you already have) for any text people need to read: dates, hints,
"Joined 30 Nov 2026", field help. Keep `--text-muted` for decoration only, or darken it.

### 6. Load the title font for real
`--font-display` asks for **"Roboto Condensed"**, but the font is never loaded
(no `@font-face`, no link). So each phone shows a different fallback: Android uses its
condensed system font, an iPhone falls back to Arial Narrow or Helvetica. Titles will
look different on every device.

- Self-host the font files in `public/fonts/` with `@font-face` (the app must work
  offline, so do not rely on Google Fonts at runtime), and let the service worker cache them.
- Consider the same family as the public website (**Big Shoulders Display**), so the
  site and the app feel like one brand.

### 7. Toasts must not cover the main button
Toasts sit 80px above the bottom bar, right where the main action button is (on the
Sales page the toast covers **Close day**). Options: show toasts at the top under the
header, or make them shorter-lived (3 s) and dismiss when the user scrolls.

### 8. Bottom bar labels are cut off
"Dashb…" and "Payme…" are truncated at 390px. Use shorter labels that fit
("Home", "Pay"), or slightly smaller label text. Truncated words look unfinished.

### 9. A one-item bottom bar is not navigation
The cafeteria manager sees a bottom bar with a single "Sales" tab. With only one
destination, hide the bar; the Sales page is their whole app.

### 10. Small things that add up
- **Money fields start at "0"**: the user has to delete the 0 before typing. Leave them
  empty with a placeholder ("0") instead.
- **Date fields show 11/30/2026** (US order), while the rest of the app writes
  "30 Nov 2026". Show the formatted date next to the picker, or use a day-first format.
- **Payments filters** take three full-width dropdowns before the first payment.
  Use a row of filter chips, or put the filters behind a "Filter" button.
- **Quick subscribe search** is squeezed to "Search m…" by the New member button.
  Put the button under the search field on phones.
- **Sign out** is a big button on every screen header. It is used once a day; move it
  to the More page (or a profile page) and give the header to the page title.
- **Door feedback:** a short vibration (`navigator.vibrate(80)`) on green and a double
  one on red would help at a noisy door, where nobody looks at the screen for long.

### 11. French (next, not now)
The brief says English first, French later, and your strings are already all in
`src/i18n/en.js`, so adding `fr.js` and a language switch is mostly translation work.
Many members and staff will prefer French; plan it soon after version 1. The website's
French texts can be reused for the shared words.

---

## How to check your own screens next time

The Impeccable plugin is installed in the project (`.claude/settings.json`). Per screen:

1. `/impeccable critique` on the page file (it also runs an automatic detector:
   contrast, tap sizes, layout problems)
2. fix, then `/ui-design-review:polish`
3. open it at **360px** wide too (small Android phones are common in Yaoundé), and once
   with the network off in the browser's dev tools

![Roles and pages](roles-and-pages.png)
