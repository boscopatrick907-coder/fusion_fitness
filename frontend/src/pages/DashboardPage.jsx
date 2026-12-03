import { AlertCircle, Phone, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { PAYMENT_METHODS } from "../api/payments.js";
import { useDashboard } from "../api/reports.js";
import { useSessionStore } from "../auth/sessionStore.js";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  StatusChip,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import {
  formatDateDouala,
  formatDateTimeDouala,
  formatFCFA,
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
  const services = Array.isArray(data?.services) ? data.services : [];
  const expiringMembers = Array.isArray(data?.expiring?.members)
    ? data.expiring.members
    : [];
  const expiringCount = Number(data?.expiring?.count ?? expiringMembers.length);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("dashboard.title")}</h1>
          <p className={styles.subtitle}>
            {formatDateDouala(data?.date || selectedDate)}
            {dashboardQuery.dataUpdatedAt
              ? ` · ${t("dashboard.lastUpdated", {
                  time: formatDateTimeDouala(
                    new Date(dashboardQuery.dataUpdatedAt)
                  ),
                })}`
              : ""}
          </p>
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

        <Input
          label={t("dashboard.dateLabel")}
          type="date"
          max={todayIso}
          value={selectedDate}
          onChange={(event) => setSelectedDate(event.target.value)}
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
          <div className={styles.kpiGrid}>
            <Card tinted padding="md" className={styles.kpiCard}>
              <p className={styles.kpiLabel}>{t("dashboard.todayRevenue")}</p>
              <p className={`${styles.kpiValue} ${styles.kpiValuePrimary}`}>
                {formatFCFA(totalsToday.total)}
              </p>
            </Card>

            <Card padding="md" className={styles.kpiCard}>
              <p className={styles.kpiLabel}>{t("dashboard.monthRevenue")}</p>
              <p className={styles.kpiValue}>{formatFCFA(totalsMonth.total)}</p>
            </Card>
          </div>

          {Number(data.cancelled_today?.count || 0) > 0 ? (
            <span className={styles.cancelledPill}>
              {t("dashboard.cancelledToday", {
                count: data.cancelled_today.count,
                amount: formatFCFA(data.cancelled_today.amount),
              })}
            </span>
          ) : null}

          <Card padding="md" className={styles.sectionCard}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>
                {t("dashboard.expiringTitle")}
              </h2>
              <span className={styles.expiringBadge}>
                {t("dashboard.expiringCount", { count: expiringCount })}
              </span>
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

          <Card padding="md" className={styles.sectionCard}>
            <h2 className={styles.sectionTitle}>
              {t("dashboard.checkinsTodayTitle")}
            </h2>
            <div className={styles.checkinsRow}>
              <div className={styles.checkinBox}>
                <span className={styles.kpiLabel}>
                  {t("dashboard.acceptedLabel")}
                </span>
                <span className={styles.checkinCount}>
                  {data.checkins_today?.accepted ?? 0}
                </span>
              </div>
              <div className={styles.checkinBox}>
                <span className={styles.kpiLabel}>
                  {t("dashboard.rejectedLabel")}
                </span>
                <span className={styles.checkinCount}>
                  {data.checkins_today?.rejected ?? 0}
                </span>
              </div>
            </div>
          </Card>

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
          </Card>

          <Card padding="md" className={styles.sectionCard}>
            <h2 className={styles.sectionTitle}>
              {t("dashboard.servicesTitle")}
            </h2>

            {services.length === 0 ? (
              <p className={styles.mutedNote}>{t("dashboard.noServices")}</p>
            ) : (
              <ul className={styles.serviceList}>
                {services.map((svc) => {
                  const isDaily = svc.type === "daily_sales";
                  const isRental = svc.type === "rental";
                  const till = svc.daily_sale_today;
                  const checkins = svc.checkins_today;

                  return (
                    <li key={svc.id} className={styles.serviceRow}>
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>{svc.name}</p>
                        {isDaily ? (
                          <p className={styles.rowMeta}>
                            {till
                              ? till.status === "closed"
                                ? t("dashboard.tillClosed")
                                : t("dashboard.tillOpen")
                              : t("dashboard.tillNotEntered")}
                          </p>
                        ) : isRental ? (
                          <p className={styles.rowMeta}>
                            {t("catalog.typeRental")}
                          </p>
                        ) : (
                          <p className={styles.rowMeta}>
                            {t("dashboard.acceptedLabel")}:{" "}
                            {checkins?.accepted ?? 0} ·{" "}
                            {t("dashboard.rejectedLabel")}:{" "}
                            {checkins?.rejected ?? 0}
                          </p>
                        )}
                      </div>

                      <div className={styles.rowRight}>
                        <span className={styles.moneyValue}>
                          {formatFCFA(svc.today?.total)}
                        </span>
                        <span className={styles.rowMeta}>
                          {t("dashboard.monthRevenue")}:{" "}
                          {formatFCFA(svc.month?.total)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
