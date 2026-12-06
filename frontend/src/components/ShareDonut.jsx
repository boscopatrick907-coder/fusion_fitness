import { t } from "../i18n/index.js";
import { formatAmount, formatFCFA } from "../utils/format.js";
import styles from "./ShareDonut.module.css";

/*
 * Service colours, checked with the dataviz validator (scripts/validate_palette.js,
 * light mode on white): colour-blind separation >= 12.9, all inside the lightness
 * band. Yellow is light, so every slice is also named with its amount and share
 * in the legend: colour is never the only cue.
 */
// Colours live in tokens.css (--chart-1..5, --chart-others) so the chart
// follows light and dark mode. Both sets pass the data-viz palette checks.
export const SLICE_COLORS = [1, 2, 3, 4, 5].map((n) => `var(--chart-${n})`);
export const OTHERS_COLOR = "var(--chart-others)";

/**
 * Stable colour per service: it follows the service, not its rank this period,
 * so changing the period never repaints the chart. Disciplines with members come
 * first (in creation order), then registration fees, then the other services.
 */
export function colorKeys(byService, hasRegistration) {
  const ordered = [
    ...byService.filter((s) => s.type === "subscription").sort((a, b) => a.id - b.id).map((s) => `s${s.id}`),
    ...(hasRegistration ? ["registration"] : []),
    ...byService.filter((s) => s.type !== "subscription").sort((a, b) => a.id - b.id).map((s) => `s${s.id}`),
  ];
  return new Map(ordered.map((key, index) => [key, SLICE_COLORS[index] || null]));
}

/**
 * Slices for the period: every service that made money, plus registration fees.
 * Services without a colour slot are grouped as "Others".
 */
export function buildSlices(byService, registration) {
  const colors = colorKeys(byService, Boolean(registration));
  const entries = byService.map((s) => ({ key: `s${s.id}`, name: s.name, total: s.total }));
  if (registration) entries.push({ key: "registration", name: t("dashboard.registrationFees"), total: registration.total });
  const slices = [];
  let others = 0;
  for (const e of entries) {
    if (!e.total) continue;
    const color = colors.get(e.key);
    if (color) slices.push({ ...e, color });
    else others += e.total;
  }
  slices.sort((a, b) => b.total - a.total);
  if (others) slices.push({ key: "others", name: t("dashboard.shareOthers"), total: others, color: OTHERS_COLOR });
  return slices;
}

const R = 46;
const C = 2 * Math.PI * R;
const GAP = 2; // a thin paper-coloured gap between slices

export default function ShareDonut({ slices }) {
  const total = slices.reduce((sum, s) => sum + s.total, 0);
  if (!total) return <p className={styles.empty}>{t("dashboard.shareEmpty")}</p>;

  let offset = 0;
  const arcs = slices.map((s) => {
    const length = (s.total / total) * C;
    const arc = { ...s, length, offset, pct: Math.round((s.total * 1000) / total) / 10 };
    offset += length;
    return arc;
  });
  const summary = arcs.map((a) => `${a.name} ${a.pct}%`).join(", ");

  return (
    <div className={styles.wrap}>
      <svg viewBox="0 0 120 120" className={styles.donut} role="img" aria-label={`${t("dashboard.shareTitle")}: ${summary}`}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--surface-tinted)" strokeWidth="16" />
        {arcs.map((a) => (
          <circle
            key={a.key}
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke={a.color}
            strokeWidth="16"
            strokeDasharray={`${Math.max(0, a.length - (arcs.length > 1 ? GAP : 0))} ${C}`}
            strokeDashoffset={-a.offset}
            transform="rotate(-90 60 60)"
          >
            <title>{`${a.name}: ${formatFCFA(a.total)} (${a.pct}%)`}</title>
          </circle>
        ))}
        <text x="60" y="58" textAnchor="middle" className={styles.centerAmount}>
          {formatAmount(total)}
        </text>
        <text x="60" y="74" textAnchor="middle" className={styles.centerUnit}>
          FCFA
        </text>
      </svg>
      <ul className={styles.legend}>
        {arcs.map((a) => (
          <li key={a.key} className={styles.legendRow}>
            <span className={styles.swatch} style={{ background: a.color }} aria-hidden="true" />
            <span className={styles.legendName}>{a.name}</span>
            <span className={styles.legendPct}>{a.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
