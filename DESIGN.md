---
colors:
  bg: "#FFFAFB"
  surface: "#FFFFFF"
  surfaceTinted: "#FFF3F7"
  border: "#F2DCE4"
  borderStrong: "#DFBAC9"
  text: "#2A1030"
  textSubtle: "#5B4362"
  textMuted: "#735E7A"
  nightBg: "#1C0B21"
  nightSurface: "#2A1030"
  onNight: "#FFF4F8"
  onNightMuted: "#E9C9D6"
  primary: "#D81B60"
  primaryHover: "#BF1654"
  primaryPressed: "#A41247"
  primarySoft: "#FCE4EC"
  primaryInk: "#9C1245"
  gold: "#E8B04A"
  goldSoft: "#FEF5E4"
  goldInk: "#6B4707"
  statusActive: "#15803D"
  statusExpiring: "#B45309"
  statusExpired: "#C81E3A"
  statusFrozen: "#3B4990"
typography:
  display: "Big Shoulders Display, Arial Narrow, Roboto Condensed, sans-serif"
  sans: "Schibsted Grotesk, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
  xs: "12px"
  sm: "14px"
  base: "16px"
  lg: "18px"
  xl: "22px"
  "2xl": "26px"
  "3xl": "32px"
rounded:
  xs: "8px"
  sm: "10px"
  input: "12px"
  card: "20px"
  pill: "999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
components:
  heroCard:
    backgroundColor: "{colors.nightBg}"
    textColor: "{colors.onNight}"
    typography: "{typography.3xl}"
    rounded: "{rounded.card}"
    padding: "24px"
  ledgerCard:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.base}"
    rounded: "{rounded.card}"
    padding: "16px"
  primaryButton:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    typography: "{typography.base}"
    rounded: "{rounded.pill}"
    height: "44px"
  statusChip:
    backgroundColor: "{colors.primarySoft}"
    textColor: "{colors.primaryInk}"
    typography: "{typography.xs}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
---

# Fusion Fitness — Design System (`DESIGN.md`)

## Overview

Fusion Fitness uses the **Boutique Editorial Ledger** aesthetic: high-contrast Night-Plum (`#1C0B21`) hero anchors paired with bright Paper (`#FFFAFB` / `#FFFFFF`) operational ledgers and disciplined Raspberry (`#D81B60`) interactive accents. The system aligns the mobile-first staff PWA (`frontend/`) with the marketing site typography (`Big Shoulders Display` + `Schibsted Grotesk`).

## Colors

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg` | `#FFFAFB` | App shell and scroll canvas |
| Card Surface | `--surface` | `#FFFFFF` | Primary cards, grouped ledgers, modals |
| Subtle Tint | `--surface-tinted` | `#FFF3F7` | Hover states, method pills, totals |
| Hairline Border | `--border` | `#F2DCE4` | Card outlines and ledger row dividers |
| Strong Border | `--border-strong` | `#DFBAC9` | Inputs and scrollbar thumbs |
| Primary Ink | `--text` | `#2A1030` | Headings, names, primary numeric totals |
| Subtle Ink | `--text-subtle` | `#5B4362` | Secondary labels and timestamps |
| Muted Ink | `--text-muted` | `#735E7A` | Cancelled amounts and tertiary hints (WCAG AA) |
| Night-Plum Hero | `--night-bg` | `#1C0B21` | `LoginPage` masthead and Dashboard Today's Revenue |
| On-Night Ink | `--on-night` | `#FFF4F8` | Primary text on Night-Plum hero surfaces |
| On-Night Muted | `--on-night-muted` | `#E9C9D6` | Secondary labels on Night-Plum hero surfaces |
| Raspberry Action | `--primary` | `#D81B60` | Primary buttons, focus rings, `caret-color`, `accent-color` |
| Operational Gold | `--gold` | `#E8B04A` | Expiring and warning highlights (with `--gold-ink: #6B4707`) |

Browser chrome tokens in `base.css`: `::selection` uses `--primary-soft` / `--text`; links use `text-underline-offset: 3px` and `text-decoration-thickness: 1px`; paragraphs use `text-wrap: pretty`.

## Typography

- **Display (`--font-display`)**: `"Big Shoulders Display"` (`latin-700`, `latin-800` self-hosted via `@fontsource/big-shoulders-display`), uppercase condensed headings, `LoginPage` masthead, and hero KPI/receipt/detail totals only.
- **Body & Tabular Data (`--font-sans`)**: `"Schibsted Grotesk"` (`latin-400`, `latin-600`, `latin-700` self-hosted via `@fontsource/schibsted-grotesk`) for all UI copy, form controls, inline list amounts, subscription pricing, and table/ledger metadata with `font-variant-numeric: tabular-nums`.

## Layout

- Single centered mobile column capped at `--shell-max-width: 540px`.
- Consistent `4px` spacing ramp (`--space-1` through `--space-6`).
- All touch controls enforce `--touch-min: 44px` height/width; form inputs stay `>= 16px` (`--text-base`) to prevent viewport zoom on iOS/Android.

## Elevation & Depth

- Elevation is declared once via `1px solid var(--border)` at rest (`--shadow-card: none`).
- Floating/sticky overlays and hover states on fine-pointer desktops may apply `--shadow-nav` or `--shadow-elevated` cleanly without stacking shadows on static list items.

## Shapes

- `--radius-card: 20px` on top-level cards, grouped ledger `<ul>` containers, and modals.
- `--radius-input: 12px` on form fields; `--radius-sm: 10px` on alerts and inline callouts; `--radius-pill: 999px` on buttons, badges, filter chips, and avatars.
- Zero `border-left` / `border-top` accent stripes on rounded containers; warnings and totals use full uniform `1px` borders.

## Components

- **`Card`**: Polymorphic container (`padding`: `none` | `sm` | `md` | `lg`) with `1px` hairline border. Use `padding="none"` for multi-zone cards such as the Night-Plum `LoginPage` masthead + white form body.
- **Hairline Ledgers (`MembersPage`, `PaymentsPage`, `StaffPage`, `MorePage`)**: Wrap `<li>` items inside a single bordered `<ul>` container (`overflow: hidden`) separated by `1px solid var(--border)` dividers rather than individual bordered cards per row.
- **Inline Section Lists (`DashboardPage`, `MemberProfilePage`, `ServicesPage`, `DailySalesPage`)**: Inside a parent `Card`, render row collections flush with bottom hairline dividers instead of nested tinted boxes.
- **Motion**: Fast `120ms`–`150ms` cubic-bezier (`cubic-bezier(0.22, 1, 0.36, 1)`) press and hover feedback; `prefers-reduced-motion: reduce` disables animations and scroll motion while keeping color/border/opacity transitions intact.

## Do's and Don'ts

- **Do** use Night-Plum (`#1C0B21`) selectively for primary hero moments (`LoginPage` masthead, Dashboard Today's Revenue KPI).
- **Do** use `Schibsted Grotesk` (`font-weight: 700`, `tabular-nums`) for inline list/row FCFA amounts.
- **Don't** place eyebrow/kicker pills or icons above `<h1>` headings.
- **Don't** nest bordered/tinted boxes inside `Card` containers or add `border-left` / `border-top` accent bars to rounded rectangles.
- **Don't** regress `--text-muted` lighter than `#735E7A` on paper surfaces.
