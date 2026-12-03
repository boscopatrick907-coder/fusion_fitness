<!-- impeccable:product-schema 1 -->
# Fusion Fitness — Staff Operations & Door Control PWA

## Platform

- Mobile-first React + Vite Progressive Web App (`frontend/`) backed by a Django REST API (`backend/`).
- Designed for portrait touch devices up to `--shell-max-width: 540px`, with Service Worker precaching for offline shell, font assets (`.woff2`), and low-connectivity resilience in Douala/Yaoundé.

## Users

- **Gym Manager / Owner**: Reviews daily and monthly FCFA revenue, oversees expiring subscriptions, records or cancels payments, manages service plans and rental services, inspects daily closed sales logs, and administers staff accounts across assigned gyms.
- **Receptionist / Desk Staff**: Verifies member access, searches the member directory, runs quick subscription checkouts, records rental payments, and follows up with expiring members via one-tap `tel:` links.
- **Service Manager**: Enters and closes daily sales entries for assigned daily services.

## Product Purpose

- Run day-to-day reception, door access, subscription renewals, rental/event payments, and daily cash reconciliation cleanly from a phone on the gym floor.
- Keep financial records auditable (valid vs. cancelled FCFA amounts, payment methods, cancellation warnings for linked subscriptions, and open/closed daily sales tallies).

## Positioning

- **Boutique Editorial Ledger**: High-contrast Night-Plum (`#1C0B21`) hero anchors paired with clean Raspberry & Paper (`#FFFAFB` / `#FFFFFF`) hairline ledgers.
- Prioritizes legibility in bright reception lighting, rapid scanning of FCFA tabular amounts, and calm visual restraint over decorative cards or flashy gradients.

## Operating Context

- **Locale & Currency**: Cameroon gym operations formatted in FCFA (`tabular-nums`) with Douala timezone date/time formatting and bilingual-ready `i18n` copy (French default).
- **Network Conditions**: Must handle cold backend wake-up delays and intermittent mobile data cleanly via explicit loading/error states, retry actions, and cached offline shell assets.
- **Role Scoping**: Actions such as canceling payments, creating staff, editing closed sales, or managing services adapt dynamically to the authenticated user's role and assigned gyms/services.

## Capabilities and Constraints

- **Touch Ergonomics**: Minimum `44px` (`--touch-min`) tap targets on icon buttons, filter chips, pagination controls, and phone links; `16px` (`--text-base`) minimum input font size to prevent mobile browser zoom.
- **Accessibility**: Minimum `4.5:1` AA contrast for body and muted ink (`#735E7A` on `#FFFAFB` / `#FFFFFF`), visible focus rings (`3px` Raspberry `#D81B60`), and non-destructive `prefers-reduced-motion` behavior that retains state feedback without sweeping keyframe motion.
- **Performance Budget**: Initial JS bundle kept compact (`< 150 KB` gzipped) with `@fontsource/big-shoulders-display` and `@fontsource/schibsted-grotesk` `.woff2` files precached in `dist/sw.js`.

## Brand Commitments

- **Intentional Hierarchy**: Display typography (`Big Shoulders Display`) is reserved for screen titles, mastheads, and hero KPI totals; inline row amounts, metadata, and body text use `Schibsted Grotesk` with `tabular-nums`.
- **Single-Layer Ledgers**: Lists render as unified bordered containers separated by `1px` hairlines (`#F2DCE4`) rather than nested cards inside cards.
- **No Decorative Clutter**: Zero eyebrow kicker pills above `<h1>` headings, zero one-sided accent stripes (`border-left` / `border-top` bars), and unified surface elevation declared once via hairline borders.
