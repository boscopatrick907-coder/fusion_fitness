---
name: Custom_AI
description: >-
  Unified UI and design-engineering router bundling 5 tools: 21st MCP component library
  (12,000+ components via `@21st-dev/cli`), Taste Skill (art direction & real-browser finish),
  Stageshow (interactive UI demos & cursor animations), Impeccable (anti-slop audits & UI polish),
  and Dimensional-Drawing (+ motion blueprint films). Activate whenever building, reviewing,
  showcasing, or redlining UI screens or components.
---

# Custom_AI — Design & UI Toolset Router

All five design-engineering tools are bundled in this plugin (`skills/` + global `21st` MCP). Read the relevant sibling skill `SKILL.md` before executing its workflow.

## 1. Included Capabilities & When to Use Each

| Need | Tool / Skill | Sibling Path |
|---|---|---|
| Pull pre-built React/UI/motion components (12k+ library) | **21st MCP** (`@21st-dev/cli`) | Global MCP server `"21st"` (`mcp_config.json`) |
| Full-page art direction, real typography/palettes, & browser gate | **Taste Skill** (`design-taste-frontend`) | `../taste-skill/SKILL.md` |
| Interactive product UI previews, cursor stories & motion showcases | **Stageshow** | `../stageshow/SKILL.md` |
| Anti-slop UI audit, polish, critique, & UX copy refinement | **Impeccable** | `../impeccable/SKILL.md` |
| Apple-style monochrome component spec sheets (+ ~10s pen-draw film) | **Dimensional-Drawing** (+ Motion) | `../dimensional-drawing/SKILL.md` & `../dimensional-drawing-motion/SKILL.md` |

## 2. Quick Setup for 21st MCP (Machine-Local Secret)

`@21st-dev/cli` is installed globally (`21st.cmd` on Windows) and the `"21st"` server is wired in `~/.gemini/config/mcp_config.json` without hard-coded secrets:

- **Option A (Env Var):** Create an API key at `https://21st.dev/settings/api-keys` and set `TWENTYFIRST_API_KEY` in your user environment variables.
- **Option B (CLI Sign-In):** Run `21st.cmd login` in PowerShell.

## 3. Impeccable Anti-Slop Audit Checklist

Before shipping UI work, read `../impeccable/reference/audit.md` and `../impeccable/reference/craft-floor.md` and eliminate all 9 classic AI-slop tells:

1. **Side-Tab Cards** — gratuitous vertical accent stripes along card edges used to simulate visual hierarchy.
2. **Cardocalypse** — nesting cards inside cards or wrapping every list row in bordered rounded boxes when dividers/whitespace suffice.
3. **Copy-Paste Layouts** — identical 3-column icon-card SaaS grids repeated across every section.
4. **Inter Everywhere** — default system/Inter stacks on expressive headings without deliberate typographic voice.
5. **Massive Icons** — oversized pastel circular/squircle icon boxes overpowering scannable labels.
6. **Bad Contrast Choices** — light gray body text or white labels on medium rose/pastel fills below 4.5:1 WCAG AA.
7. **Redundant UX Writing** — robotic subtitles restating the heading (`"Manage your dashboard settings below"`).
8. **Modal Abuse** — forcing simple confirmations, inline filters, or single-field edits into blocking dialogs.
9. **Model-Specific Visual Clichés** — purple-indigo aurora gradients, glassmorphic blur cards on dark voids, and meaningless sparklines.
