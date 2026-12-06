import { AlertCircle, ArrowDown, ArrowUp, ChevronRight, Phone } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { useDashboard, useRevenue } from "../api/reports.js";
import { useSessionStore } from "../auth/sessionStore.js";
import { Button, DayStepper, EmptyState, Select } from "../components/index.js";
import ShareDonut, { buildSlices, colorKeys, OTHERS_COLOR } from "../components/ShareDonut.jsx";
import { getIntlLocale, t, translateErrorCode } from "../i18n/index.js";
import { formatAmount, formatDateDouala, formatFCFA, getTodayIsoDouala } from "../utils/format.js";
import { PERIOD_PRESETS, daysInRange, presetRange } from "../utils/periods.js";
import styles from "./DashboardPage.module.css";

const METHODS = ["cash", "mtn_momo", "orange_money"];

/** t() with a singular form: key "One" variant when count is 1. */
function tc(key, count, vars = {}) {
  return count === 1 ? t(`${key}One`, vars) : t(key, { count, ...vars });
}

function greetingKey() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Douala", hour: "2-digit", hour12: false }).format(new Date())
  );
  if (hour < 12) return "dashboard.greetingMorning";
  if (hour < 18) return "dashboard.greetingAfternoon";
  return "dashboard.greetingEvening";
}

/** "1 Dec – 5 Dec 2026", or one date when the period is a single day. */
function rangeLabel(from, to) {
  if (from === to) return formatDateDouala(from);
  return `${formatDateDouala(from)} – ${formatDateDouala(to)}`;
}

/** "5 Dec": a short date for tight spots (the year is in the period line). */
function shortDate(iso) {
  return new Intl.DateTimeFormat(getIntlLocale(), { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T12:00:00Z`)
  );
}

/** Short bar label: the day number, a week's first day ("6 Sep"), or the month ("Sep"). */
function barLabel(bucket, granularity) {
  const start = new Date(`${bucket.start}T12:00:00Z`);
  if (granularity === "day") return String(start.getUTCDate());
  if (granularity === "month") {
    return new Intl.DateTimeFormat(getIntlLocale(), { month: "short", timeZone: "UTC" }).format(start);
  }
  return shortDate(bucket.start);
}

function ChangePill({ previous, days }) {
  if (!previous) return null;
  const pct = previous.change_pct;
  if (pct === null || pct === undefined) {
    return <span className={styles.changePill}>{t("dashboard.noEarlierData")}</span>;
  }
  const up = pct >= 0;
  return (
    <span className={styles.changePill}>
      {up ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
      {tc("dashboard.changeVsPrevious", days, { pct: `${up ? "+" : ""}${pct}%`, days })}
    </span>
  );
}

function RevenueChart({ series, granularity }) {
  const max = Math.max(1, ...series.map((b) => b.total));
  // At most ~7 labels fit under the bars on a phone: label every n-th bar and the last.
  const step = Math.ceil(series.length / 7);
  // Counted back from the last bar, so the latest one is always labelled and none collide.
  const labelled = (index) => (series.length - 1 - index) % step === 0;
  return (
    <div className={styles.chart}>
      <div className={styles.bars} aria-hidden="true">
        {series.map((bucket, index) => (
          <div key={bucket.start} className={styles.barCol}>
            <div
              className={`${styles.bar} ${index === series.length - 1 ? styles.barLast : ""}`.trim()}
              style={{ height: `${Math.max(bucket.total ? 6 : 2, Math.round((bucket.total / max) * 100))}%` }}
            />
            <span className={styles.barLabel}>{labelled(index) ? barLabel(bucket, granularity) : "\u00a0"}</span>
          </div>
        ))}
      </div>
      {/* The same numbers for screen readers. */}
      <table className={styles.srOnly}>
        <caption>{t("dashboard.chartCaption")}</caption>
        <tbody>
          {series.map((bucket) => (
            <tr key={bucket.start}>
              <th scope="row">{rangeLabel(bucket.start, bucket.end)}</th>
              <td>{formatFCFA(bucket.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// "Bonjour, Paul" for "Paul Mbarga", but the whole name when it starts with a
// small word: "Bonjour, Le Papa de Lovely", never "Bonjour, Le".
const NAME_PARTICLES = new Set(["le", "la", "les", "l'", "de", "du", "des", "mr", "mme", "dr", "papa", "maman"]);
export function greetingName(name = "") {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  return NAME_PARTICLES.has(words[0].toLowerCase()) ? words.join(" ") : words[0];
}

export default function DashboardPage() {
  const user = useSessionStore((state) => state.user);
  const gyms = Array.isArray(user?.gyms) ? user.gyms : [];
  const todayIso = getTodayIsoDouala();
  const periodId = useId();

  const [selectedGym, setSelectedGym] = useState(gyms[0]?.id !== undefined ? String(gyms[0].id) : "");
  const [preset, setPreset] = useState("today");
  const [custom, setCustom] = useState({ from: presetRange("last7", todayIso).from, to: todayIso });

  const range = useMemo(
    () => (preset === "custom" ? custom : presetRange(preset, todayIso)),
    [preset, custom, todayIso]
  );
  const gymParam = gyms.length > 1 ? selectedGym : "";
  const revenueQuery = useRevenue({ from: range.from, to: range.to, gym: gymParam });
  const todayQuery = useDashboard({ gym: gymParam, date: "" });

  const data = revenueQuery.data;
  const sliceColors = useMemo(
    () => (data ? colorKeys(data.by_service, Boolean(data.registration)) : new Map()),
    [data]
  );
  const expiring = todayQuery.data?.expiring;
  const unclosedTills = (todayQuery.data?.services || []).filter(
    (s) => s.type === "daily_sales" && (!s.daily_sale_today || s.daily_sale_today.status !== "closed")
  );
  const firstName = greetingName(user?.name);

  return (
    <div className={styles.page}>
      <header className={styles.greeting}>
        <p className={styles.greetingDate}>{formatDateDouala(todayIso)}</p>
        <h1 className={styles.greetingTitle}>
          {t(greetingKey())}
          {firstName ? (
            <>
              , <em>{firstName}</em>
            </>
          ) : null}
        </h1>
      </header>

      <section className={styles.periodBar} aria-label={t("dashboard.periodLabel")}>
        {gyms.length > 1 ? (
          <Select
            label={t("dashboard.gymLabel")}
            value={selectedGym}
            options={gyms.map((g) => ({ value: String(g.id), label: g.name }))}
            onChange={(event) => setSelectedGym(event.target.value)}
          />
        ) : null}
        <div className={styles.periodField}>
          <label htmlFor={periodId} className={styles.periodLabel}>
            {t("dashboard.periodLabel")}
          </label>
          <select
            id={periodId}
            className={styles.periodSelect}
            value={preset}
            onChange={(event) => setPreset(event.target.value)}
          >
            {PERIOD_PRESETS.map((p) => (
              <option key={p} value={p}>
                {t(`dashboard.periods.${p}`)}
              </option>
            ))}
          </select>
        </div>
        {preset === "custom" ? (
          <div className={styles.customRange}>
            <DayStepper
              label={t("dashboard.fromLabel")}
              value={custom.from}
              max={custom.to}
              onChange={(from) => setCustom((c) => ({ ...c, from }))}
            />
            <DayStepper
              label={t("dashboard.toLabel")}
              value={custom.to}
              min={custom.from}
              max={todayIso}
              onChange={(to) => setCustom((c) => ({ ...c, to }))}
            />
          </div>
        ) : null}
        <p className={styles.rangeNote}>
          {rangeLabel(range.from, range.to)} · {tc("dashboard.daysCount", daysInRange(range.from, range.to))}
        </p>
      </section>

      {revenueQuery.isLoading ? (
        <div className={styles.heroSkeleton} aria-busy="true" />
      ) : revenueQuery.isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("dashboard.loadError")}
          description={translateErrorCode(revenueQuery.error?.code, revenueQuery.error?.message)}
          action={
            <Button variant="ink" size="md" onClick={() => revenueQuery.refetch()}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : data ? (
        <>
          <section className={styles.hero} aria-labelledby="money-title">
            <div className={styles.heroTop}>
              <h2 id="money-title" className={styles.heroLabel}>
                {t(`dashboard.moneyLabel.${preset === "today" ? "today" : "period"}`)}
              </h2>
              <ChangePill previous={data.previous} days={data.days} />
            </div>
            <p className={styles.heroAmount}>
              {formatAmount(data.totals.total)} <span className={styles.heroUnit}>FCFA</span>
            </p>
            {data.series.length > 1 ? <RevenueChart series={data.series} granularity={data.granularity} /> : null}
            {data.days > 1 ? (
            <div className={styles.heroFooter}>
              <div>
                <span className={styles.heroFootLabel}>{t("dashboard.averagePerDay")}</span>
                <span className={styles.heroFootValue}>{formatFCFA(data.average_per_day)}</span>
              </div>
              <div>
                <span className={styles.heroFootLabel}>{t("dashboard.bestDay")}</span>
                <span className={styles.heroFootValue}>
                  {data.best_day ? `${shortDate(data.best_day.date)} · ${formatAmount(data.best_day.total)}` : "—"}
                </span>
              </div>
            </div>
            ) : null}
          </section>

          <section className={styles.stats} aria-label={t("dashboard.activityLabel")}>
            <div className={styles.stat}>
              <span className={styles.statValue}>{data.counts.checkins_accepted}</span>
              <span className={styles.statLabel}>{t("dashboard.statCheckins")}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{data.counts.sessions_sold}</span>
              <span className={styles.statLabel}>{t("dashboard.statSessions")}</span>
            </div>
            <div className={styles.stat}>
              <span className={`${styles.statValue} ${styles.statAccent}`}>{data.counts.new_members ?? data.counts.new_subscriptions}</span>
              <span className={styles.statLabel}>{t("dashboard.statNewMembers")}</span>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="methods-title">
            <h2 id="methods-title" className={styles.sectionTitle}>
              {t("dashboard.paymentSplitTitle")}
            </h2>
            <ul className={styles.methodList}>
              {METHODS.map((m) => {
                const value = Number(data.totals[m] || 0);
                const pct = data.totals.total ? Math.round((value * 100) / data.totals.total) : 0;
                return (
                  <li key={m} className={styles.methodRow}>
                    <div className={styles.rowLine}>
                      <span>{t(`payments.methods.${m}`)}</span>
                      <span className={styles.amount}>
                        {formatFCFA(value)} <span className={styles.pct}>{pct}%</span>
                      </span>
                    </div>
                    <div className={styles.track} aria-hidden="true">
                      <div className={styles.fill} style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.section} aria-labelledby="services-title">
            <div className={styles.sectionHead}>
              <h2 id="services-title" className={styles.sectionTitle}>
                {t("dashboard.servicesTitle")}
              </h2>
              <span className={styles.unit}>FCFA</span>
            </div>
            <ShareDonut slices={buildSlices(data.by_service, data.registration)} />
            <ul className={styles.serviceList}>
              {data.by_service.map((svc) => {
                const meta = [];
                if (svc.new_subscriptions) meta.push(tc("dashboard.metaNew", svc.new_subscriptions));
                if (svc.renewals) meta.push(tc("dashboard.metaRenewals", svc.renewals));
                if (svc.sessions_sold) meta.push(tc("dashboard.metaSessions", svc.sessions_sold));
                if (svc.checkins?.accepted) meta.push(tc("dashboard.metaCheckins", svc.checkins.accepted));
                if (svc.type === "daily_sales") meta.push(t("dashboard.metaTill"));
                if (svc.type === "rental") meta.push(t("catalog.typeRental"));
                return (
                  <li
                    key={svc.id}
                    className={`${styles.serviceRow} ${svc.total ? "" : styles.serviceIdle}`.trim()}
                  >
                    <div className={styles.rowLine}>
                      <span className={styles.serviceName}>
                        <span
                          className={styles.dot}
                          style={{ background: svc.total ? sliceColors.get(`s${svc.id}`) || OTHERS_COLOR : "var(--border-strong)" }}
                          aria-hidden="true"
                        />
                        {svc.name}
                      </span>
                      <span className={styles.amount}>{formatAmount(svc.total)}</span>
                    </div>
                    <span className={styles.meta}>
                      {meta.length ? meta.join(" · ") : t("dashboard.nothingYet")}
                      {svc.total ? ` · ${svc.share_pct}%` : ""}
                    </span>
                  </li>
                );
              })}
              {data.registration ? (
                <li className={`${styles.serviceRow} ${data.registration.total ? "" : styles.serviceIdle}`.trim()}>
                  <div className={styles.rowLine}>
                    <span className={styles.serviceName}>
                      <span
                        className={styles.dot}
                        style={{ background: data.registration.total ? sliceColors.get("registration") || OTHERS_COLOR : "var(--border-strong)" }}
                        aria-hidden="true"
                      />
                      {t("dashboard.registrationFees")}
                    </span>
                    <span className={styles.amount}>{formatAmount(data.registration.total)}</span>
                  </div>
                  <span className={styles.meta}>
                    {tc("dashboard.registrationCount", data.registration.count)}
                  </span>
                </li>
              ) : null}
            </ul>
            {data.counts.cancelled_payments.count ? (
              <p className={styles.cancelledNote}>
                {t("dashboard.cancelledInPeriod", {
                  count: data.counts.cancelled_payments.count,
                  amount: formatFCFA(data.counts.cancelled_payments.amount),
                })}
              </p>
            ) : null}
          </section>
        </>
      ) : null}

      <section className={styles.section} aria-labelledby="needs-title">
        <h2 id="needs-title" className={styles.sectionTitle}>
          {t("dashboard.needsYouTitle")}
        </h2>
        {expiring?.count ? (
          <ul className={styles.expiringList}>
            {expiring.members.slice(0, 5).map((item) => (
              <li key={item.subscription} className={styles.expiringRow}>
                <Link to={`/members/${item.member}`} className={styles.expiringInfo}>
                  <span className={styles.serviceName}>{item.member_name}</span>
                  <span className={styles.meta}>
                    {item.service_name} ·{" "}
                    {item.days_left === 0
                      ? t("dashboard.expiresToday")
                      : t("dashboard.daysLeftLong", { days: item.days_left })}
                  </span>
                </Link>
                <a
                  href={`tel:${item.phone}`}
                  className={styles.callButton}
                  aria-label={t("dashboard.callMember", { name: item.member_name })}
                >
                  <Phone size={18} aria-hidden="true" />
                </a>
              </li>
            ))}
            {expiring.count > 5 ? (
              <li>
                <Link to="/members" className={styles.moreLink}>
                  {t("dashboard.moreExpiring", { count: expiring.count - 5 })}
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ) : null}
          </ul>
        ) : null}
        {unclosedTills.length ? (
          <Link to="/sales" className={styles.alertRow}>
            <span>{t("dashboard.tillsOpen", { names: unclosedTills.map((s) => s.name).join(", ") })}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        ) : null}
        {!expiring?.count && !unclosedTills.length && todayQuery.isSuccess ? (
          <p className={styles.meta}>{t("dashboard.allGood")}</p>
        ) : null}
      </section>
    </div>
  );
}
