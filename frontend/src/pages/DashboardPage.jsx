import { AlertCircle, Phone, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { PAYMENT_METHODS } from "../api/payments.js";
import { useDashboard } from "../api/reports.js";
import { useSessionStore } from "../auth/sessionStore.js";
import {
  Button,
  Card,
  DayStepper,
  EmptyState,
  Select,
  StatusChip,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import {
  formatDateDouala,
  formatFCFA,
  formatTimeDouala,
  getTodayIsoDouala,
} from "../utils/format.js";
import styles from "./DashboardPage.module.css";

export default function DashboardPage() {
  const user = useSessionStore((state) => state.user);
  const gyms = Array.isArray(user?.gyms) ? user.gyms : [];
  const todayIso = getTodayIsoDouala();

  const [selectedGym, setSelectedGym] = useState(
    gyms[0]?.id !== undefined ? String(gyms[0].id) : ""
  );
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const dashboardQuery = useDashboard({
    gym: gyms.length > 1 ? selectedGym : "",
    date: selectedDate,
  });

  const data = dashboardQuery.data;
  const totalsToday = data?.totals?.today || {
    total: 0,
    cash: 0,
    mtn_momo: 0,
    orange_money: 0,
  };
  const totalsMonth = data?.totals?.month || {
    total: 0,
    cash: 0,
    mtn_momo: 0,
    orange_money: 0,
  };
  // Money first: the services that earned the most this day come first, and
  // services with nothing yet sit at the bottom instead of leading the list.
  const services = (Array.isArray(data?.services) ? data.services : [])
    .slice()
    .sort(
      (a, b) =>
        Number(b.today?.total || 0) - Number(a.today?.total || 0) ||
        Number(b.month?.total || 0) - Number(a.month?.total || 0) ||
        a.name.localeCompare(b.name)
    );
  const expiringMembers = Array.isArray(data?.expiring?.members)
    ? data.expiring.members
    : [];
  const expiringCount = Number(data?.expiring?.count ?? expiringMembers.length);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("dashboard.title")}</h1>
          {dashboardQuery.dataUpdatedAt ? (
            <p className={styles.subtitle}>
              {t("dashboard.lastUpdated", {
                time: formatTimeDouala(new Date(dashboardQuery.dataUpdatedAt)),
              })}
            </p>
          ) : null}
        </div>

        <Button
          variant="secondary"
          size="md"
          loading={dashboardQuery.isFetching}
          icon={<RefreshCw size={16} aria-hidden="true" />}
          onClick={() => dashboardQuery.refetch()}
        >
          {t("dashboard.refreshAction")}
        </Button>
      </header>

      <div className={styles.filtersRow}>
        {gyms.length > 1 ? (
          <Select
            label={t("dashboard.gymLabel")}
            value={selectedGym}
            options={gyms.map((g) => ({
              value: String(g.id),
              label: g.name,
            }))}
            onChange={(event) => setSelectedGym(event.target.value)}
          />
        ) : null}

        <DayStepper
          label={t("dashboard.dateLabel")}
          value={selectedDate}
          max={todayIso}
          onChange={setSelectedDate}
        />
      </div>

      {dashboardQuery.isLoading ? (
        <div className={styles.skeletonList} aria-busy="true">
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : dashboardQuery.isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("dashboard.loadError")}
          description={translateErrorCode(
            dashboardQuery.error?.code,
            dashboardQuery.error?.message
          )}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => dashboardQuery.refetch()}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : data ? (
        <>
          {/* 1. The owner's question: how much came in, and from where. */}
          <Card padding="md" className={styles.revenueCard}>
            <div className={styles.totals}>
              <div className={styles.totalMain}>
                <p className={styles.kpiLabel}>{t("dashboard.todayRevenue")}</p>
                <p className={styles.kpiValue}>{formatFCFA(totalsToday.total)}</p>
              </div>
              <div className={styles.totalSide}>
                <p className={styles.kpiLabel}>{t("dashboard.monthRevenue")}</p>
                <p className={styles.kpiValueSmall}>{formatFCFA(totalsMonth.total)}</p>
              </div>
            </div>

            {Number(data.cancelled_today?.count || 0) > 0 ? (
              <span className={styles.cancelledPill}>
                {t("dashboard.cancelledToday", {
                  count: data.cancelled_today.count,
                  amount: formatFCFA(data.cancelled_today.amount),
                })}
              </span>
            ) : null}

            <h2 className={styles.listTitle}>{t("dashboard.servicesTitle")}</h2>
            {services.length === 0 ? (
              <p className={styles.mutedNote}>{t("dashboard.noServices")}</p>
            ) : (
              <ul className={styles.serviceList}>
                {services.map((svc) => {
                  const isDaily = svc.type === "daily_sales";
                  const isRental = svc.type === "rental";
                  const till = svc.daily_sale_today;
                  const checkins = svc.checkins_today;
                  const todayTotal = Number(svc.today?.total || 0);
                  const rejected = Number(checkins?.rejected || 0);

                  let meta;
                  if (isDaily) {
                    meta = till
                      ? till.status === "closed"
                        ? t("dashboard.tillClosed")
                        : t("dashboard.tillOpen")
                      : t("dashboard.tillNotEntered");
                  } else if (isRental) {
                    meta = t("catalog.typeRental");
                  } else {
                    meta = rejected
                      ? t("dashboard.checkinsWithRejected", {
                          count: checkins?.accepted ?? 0,
                          rejected,
                        })
                      : t("dashboard.checkinsCount", { count: checkins?.accepted ?? 0 });
                  }

                  return (
                    <li
                      key={svc.id}
                      className={`${styles.serviceRow} ${todayTotal ? "" : styles.serviceRowIdle}`}
                    >
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>{svc.name}</p>
                        <p className={styles.rowMeta}>{meta}</p>
                      </div>
                      <div className={styles.rowRight}>
                        <span className={styles.moneyValue}>{formatFCFA(todayTotal)}</span>
                        <span className={styles.rowMeta}>
                          {t("dashboard.monthShort", { amount: formatFCFA(svc.month?.total) })}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* 2. Who to call: memberships ending this week. */}
          <Card padding="md" className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                {t("dashboard.expiringTitle")}
              </h2>
              {expiringCount > 0 ? (
                <span className={styles.expiringBadge}>
                  {t("dashboard.expiringCount", { count: expiringCount })}
                </span>
              ) : null}
            </div>

            {expiringMembers.length === 0 ? (
              <p className={styles.mutedNote}>{t("dashboard.noExpiring")}</p>
            ) : (
              <ul className={styles.expiringList}>
                {expiringMembers.map((item) => (
                  <li key={item.subscription} className={styles.expiringRow}>
                    <div className={styles.rowInfo}>
                      <Link
                        to={`/members/${item.member}`}
                        className={styles.rowTitle}
                      >
                        {item.member_name}
                      </Link>
                      <p className={styles.rowMeta}>
                        {item.service_name} ·{" "}
                        {formatDateDouala(item.end_date)}
                      </p>
                      <StatusChip
                        size="sm"
                        status="expiring_soon"
                        label={
                          item.days_left === 0
                            ? t("dashboard.expiresToday")
                            : t("dashboard.daysLeft", { days: item.days_left })
                        }
                      />
                    </div>

                    <a
                      href={`tel:${item.phone}`}
                      className={styles.callLink}
                      aria-label={t("dashboard.callMember", {
                        name: item.member_name,
                      })}
                    >
                      <Phone size={15} aria-hidden="true" />
                      <span>{item.phone}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* 3. Details: payment methods and the door. */}
          <Card padding="md" className={styles.sectionCard}>
            <h2 className={styles.sectionTitle}>
              {t("dashboard.paymentSplitTitle")}
            </h2>

            <div className={styles.methodList}>
              {PAYMENT_METHODS.map((methodKey) => {
                const value = Number(totalsToday[methodKey] || 0);
                const pct =
                  totalsToday.total > 0
                    ? Math.round((value / totalsToday.total) * 100)
                    : 0;

                return (
                  <div key={methodKey} className={styles.methodRow}>
                    <div className={styles.methodLabelRow}>
                      <span>{t(`payments.methods.${methodKey}`)}</span>
                      <span className={styles.moneyValue}>
                        {formatFCFA(value)}
                      </span>
                    </div>
                    <div className={styles.barTrack} aria-hidden="true">
                      <div
                        className={styles.barFill}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={styles.checkinsLine}>
              <span>{t("dashboard.checkinsTodayTitle")}</span>
              <span className={styles.moneyValue}>
                {t("dashboard.acceptedLabel")} {data.checkins_today?.accepted ?? 0}
                {" · "}
                {t("dashboard.rejectedLabel")} {data.checkins_today?.rejected ?? 0}
              </span>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
