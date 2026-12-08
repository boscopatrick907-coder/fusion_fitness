import { AlertCircle, Banknote, Lock, Pencil, Smartphone } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { useServices } from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import {
  useCloseDailySale,
  useCreateDailySale,
  useDailySales,
  useUpdateDailySale,
} from "../api/sales.js";
import { canEditClosedDailySale, canEnterDailySales } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import {
  Button,
  EmptyState,
  DayStepper,
  Input,
  Modal,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import {
  formatAmount,
  formatDateDouala,
  formatFCFA,
  getTodayIsoDouala,
} from "../utils/format.js";
import styles from "./DailySalesPage.module.css";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function parseNonNegInt(raw) {
  if (raw === "" || raw === null || raw === undefined) return 0;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 0 ? num : null;
}

function formatDifference(diff) {
  if (diff === 0) return t("sales.balancedLabel");
  return diff > 0 ? `+${formatFCFA(diff)}` : formatFCFA(diff);
}

function CloseDayModal({ open, onClose, sale, onSuccess }) {
  const [countedInput, setCountedInput] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const closeMutation = useCloseDailySale();

  const hasCountedValue = countedInput.trim() !== "";
  const parsedCounted = hasCountedValue ? parseNonNegInt(countedInput) : null;
  const liveDifference =
    parsedCounted !== null ? parsedCounted - Number(sale.amount_cash || 0) : null;

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    if (!hasCountedValue || parsedCounted === null) {
      setFieldError(t("sales.amountError"));
      return;
    }

    if (closeMutation.isPending) return;

    try {
      await closeMutation.mutateAsync({
        id: sale.id,
        countedCash: parsedCounted,
      });
      onSuccess?.(t("sales.closedToast"));
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, ["counted_cash"]);
      setFieldError(parsed.fieldErrors.counted_cash || "");
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("sales.closeModalTitle")}
      description={t("sales.closeModalDescription")}
      footer={
        <div className={styles.modalFooter}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={closeMutation.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={closeMutation.isPending}
          >
            {t("sales.closeConfirmAction")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("sales.countedCashLabel")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          required
          value={countedInput}
          error={fieldError}
          onChange={(event) => {
            setCountedInput(event.target.value);
            if (fieldError) setFieldError("");
          }}
        />

        {liveDifference !== null ? (
          <div
            className={
              liveDifference === 0 ? styles.diffBalanced : styles.diffMismatch
            }
            data-testid="live-cash-difference"
          >
            {t("sales.differenceLabel")}: {formatDifference(liveDifference)}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

function EditClosedSaleModal({ open, onClose, sale, onSuccess }) {
  const [cash, setCash] = useState(String(sale.amount_cash ?? 0));
  const [momo, setMomo] = useState(String(sale.amount_momo ?? 0));
  const [orange, setOrange] = useState(String(sale.amount_orange ?? 0));
  const [counted, setCounted] = useState(String(sale.counted_cash ?? 0));
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const updateMutation = useUpdateDailySale();

  const numCash = parseNonNegInt(cash);
  const numCounted = parseNonNegInt(counted);
  const liveDiff =
    numCash !== null && numCounted !== null ? numCounted - numCash : null;

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const nextErrors = {};
    const numMomo = parseNonNegInt(momo);
    const numOrange = parseNonNegInt(orange);

    if (numCash === null) nextErrors.amount_cash = t("sales.amountError");
    if (numMomo === null) nextErrors.amount_momo = t("sales.amountError");
    if (numOrange === null) nextErrors.amount_orange = t("sales.amountError");
    if (numCounted === null) nextErrors.counted_cash = t("sales.amountError");
    if (!reason.trim()) nextErrors.reason = t("sales.reasonRequired");

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (updateMutation.isPending) return;

    try {
      await updateMutation.mutateAsync({
        id: sale.id,
        payload: {
          amount_cash: numCash,
          amount_momo: numMomo,
          amount_orange: numOrange,
          counted_cash: numCounted,
          reason: reason.trim(),
        },
      });
      onSuccess?.(t("sales.correctedToast"));
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, [
        "amount_cash",
        "amount_momo",
        "amount_orange",
        "counted_cash",
        "reason",
      ]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("sales.editClosedModalTitle")}
      description={`${sale.service_name} · ${formatDateDouala(sale.date)}`}
      footer={
        <div className={styles.modalFooter}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={updateMutation.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={updateMutation.isPending}
          >
            {t("sales.saveClosedAction")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("sales.cashLabel")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={cash}
          error={fieldErrors.amount_cash}
          onChange={(event) => {
            setCash(event.target.value);
            if (fieldErrors.amount_cash) {
              setFieldErrors((prev) => ({ ...prev, amount_cash: undefined }));
            }
          }}
        />

        <Input
          label={t("sales.momoLabel")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={momo}
          error={fieldErrors.amount_momo}
          onChange={(event) => {
            setMomo(event.target.value);
            if (fieldErrors.amount_momo) {
              setFieldErrors((prev) => ({ ...prev, amount_momo: undefined }));
            }
          }}
        />

        <Input
          label={t("sales.orangeLabel")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={orange}
          error={fieldErrors.amount_orange}
          onChange={(event) => {
            setOrange(event.target.value);
            if (fieldErrors.amount_orange) {
              setFieldErrors((prev) => ({ ...prev, amount_orange: undefined }));
            }
          }}
        />

        <Input
          label={t("sales.countedCashLabel")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={counted}
          error={fieldErrors.counted_cash}
          onChange={(event) => {
            setCounted(event.target.value);
            if (fieldErrors.counted_cash) {
              setFieldErrors((prev) => ({ ...prev, counted_cash: undefined }));
            }
          }}
        />

        {liveDiff !== null ? (
          <div
            className={liveDiff === 0 ? styles.diffBalanced : styles.diffMismatch}
          >
            {t("sales.differenceLabel")}: {formatDifference(liveDiff)}
          </div>
        ) : null}

        <Input
          label={t("sales.reasonLabel")}
          placeholder={t("sales.reasonPlaceholder")}
          required
          value={reason}
          error={fieldErrors.reason}
          onChange={(event) => {
            setReason(event.target.value);
            if (fieldErrors.reason) {
              setFieldErrors((prev) => ({ ...prev, reason: undefined }));
            }
          }}
        />
      </form>
    </Modal>
  );
}

function DailySaleEditor({
  service,
  selectedDate,
  entry,
  canEnter,
  canEditClosed,
  onOpenCloseModal,
  onOpenEditClosedModal,
  onToastSuccess,
}) {
  const isClosed = entry?.status === "closed";

  const [cash, setCash] = useState(
    entry?.amount_cash !== undefined ? String(entry.amount_cash) : ""
  );
  const [momo, setMomo] = useState(
    entry?.amount_momo !== undefined ? String(entry.amount_momo) : ""
  );
  const [orange, setOrange] = useState(
    entry?.amount_orange !== undefined ? String(entry.amount_orange) : ""
  );
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const createMutation = useCreateDailySale();
  const updateMutation = useUpdateDailySale();
  const isPending = createMutation.isPending || updateMutation.isPending;

  const numCash = parseNonNegInt(cash) ?? 0;
  const numMomo = parseNonNegInt(momo) ?? 0;
  const numOrange = parseNonNegInt(orange) ?? 0;
  const liveTotal = numCash + numMomo + numOrange;

  async function handleSaveOpen(event) {
    event.preventDefault();
    setBannerError("");

    const c = parseNonNegInt(cash);
    const m = parseNonNegInt(momo);
    const o = parseNonNegInt(orange);
    const nextErrors = {};
    if (c === null) nextErrors.amount_cash = t("sales.amountError");
    if (m === null) nextErrors.amount_momo = t("sales.amountError");
    if (o === null) nextErrors.amount_orange = t("sales.amountError");

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (isPending) return;

    try {
      if (entry) {
        await updateMutation.mutateAsync({
          id: entry.id,
          payload: {
            amount_cash: c,
            amount_momo: m,
            amount_orange: o,
          },
        });
      } else {
        await createMutation.mutateAsync({
          service: service.id,
          date: selectedDate,
          amount_cash: c,
          amount_momo: m,
          amount_orange: o,
        });
      }
      onToastSuccess?.(t("sales.savedToast"));
    } catch (err) {
      const parsed = resolveApiFormError(err, [
        "amount_cash",
        "amount_momo",
        "amount_orange",
      ]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  // What the hero shows: the saved amounts once closed, the typed ones while open.
  const shown = isClosed || !canEnter
    ? { cash: entry?.amount_cash || 0, momo: entry?.amount_momo || 0, orange: entry?.amount_orange || 0 }
    : { cash: numCash, momo: numMomo, orange: numOrange };
  const shownTotal = shown.cash + shown.momo + shown.orange;
  const methods = [
    { key: "cash", label: t("sales.methodCash"), value: shown.cash, icon: <Banknote size={18} aria-hidden="true" /> },
    { key: "momo", label: "MTN MoMo", value: shown.momo, icon: <Smartphone size={18} aria-hidden="true" /> },
    { key: "orange", label: "Orange Money", value: shown.orange, icon: <Smartphone size={18} aria-hidden="true" /> },
  ];
  const statusText = isClosed ? t("sales.statusClosed") : entry ? t("sales.statusOpen") : t("sales.statusEmpty");

  // One amount field per payment method: a large row with its icon.
  const amountRow = (key, label, icon, value, setValue, errorKey) => (
    <label className={styles.methodInput} key={key}>
      <span className={`${styles.methodIcon} ${styles[`icon_${key}`]}`}>{icon}</span>
      <span className={styles.methodName}>{label}</span>
      <input
        className={styles.amountField}
        type="number"
        inputMode="numeric"
        min="0"
        step="1"
        placeholder="0"
        aria-label={label}
        aria-invalid={fieldErrors[errorKey] ? "true" : undefined}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (fieldErrors[errorKey]) setFieldErrors((prev) => ({ ...prev, [errorKey]: undefined }));
        }}
      />
      <span className={styles.amountUnit}>FCFA</span>
      {fieldErrors[errorKey] ? <span className={styles.fieldError}>{fieldErrors[errorKey]}</span> : null}
    </label>
  );

  return (
    <>
      {/* The day's takings: the total in the serif on the app's glow. */}
      <section className={styles.hero} aria-label={t("sales.totalLabel")}>
        <div className={styles.heroTop}>
          <p className={styles.heroLabel}>
            {service.name} · {formatDateDouala(selectedDate)}
          </p>
          <span className={`${styles.heroStatus} ${isClosed ? styles.heroStatusClosed : ""}`.trim()}>
            {isClosed ? <Lock size={13} aria-hidden="true" /> : null}
            {statusText}
          </span>
        </div>
        <p className={styles.heroAmount}>
          {formatAmount(shownTotal)}
          <span className={styles.heroUnit}> FCFA</span>
        </p>
        <ul className={styles.split}>
          {methods.map((m) => (
            <li key={m.key} className={styles.splitRow}>
              <div className={styles.splitLine}>
                <span>{m.label}</span>
                <span className={styles.splitAmount}>{formatFCFA(m.value)}</span>
              </div>
              <div className={styles.splitTrack}>
                <div
                  className={`${styles.splitFill} ${styles[`fill_${m.key}`]}`}
                  style={{ width: `${shownTotal ? Math.round((m.value / shownTotal) * 100) : 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        {isClosed ? (
          <div className={styles.heroFooter}>
            <div>
              <span className={styles.heroFootLabel}>{t("sales.countedShort")}</span>
              <span className={styles.heroFootValue}>{formatFCFA(entry.counted_cash)}</span>
            </div>
            <div>
              <span className={styles.heroFootLabel}>{t("sales.differenceLabel")}</span>
              <span className={`${styles.heroFootValue} ${Number(entry.difference) === 0 ? "" : styles.heroWarn}`.trim()}>
                {formatDifference(Number(entry.difference || 0))}
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {isClosed ? (
        <section className={styles.section}>
          <p className={styles.mutedNote}>{t("sales.lockedNotice")}</p>
          {canEditClosed ? (
            <Button
              variant="secondary"
              size="md"
              fullWidth
              icon={<Pencil size={16} aria-hidden="true" />}
              onClick={onOpenEditClosedModal}
            >
              {t("sales.editClosedAction")}
            </Button>
          ) : null}
        </section>
      ) : !canEnter ? (
        entry ? null : <p className={styles.mutedNote}>{t("sales.noEntryForDate")}</p>
      ) : (
        <form onSubmit={handleSaveOpen} noValidate className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("sales.enterTitle")}</h2>
          {bannerError ? (
            <div className={styles.alert} role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{bannerError}</span>
            </div>
          ) : null}
          <div className={styles.methodList}>
            {amountRow("cash", t("sales.methodCash"), <Banknote size={18} aria-hidden="true" />, cash, setCash, "amount_cash")}
            {amountRow("momo", "MTN MoMo", <Smartphone size={18} aria-hidden="true" />, momo, setMomo, "amount_momo")}
            {amountRow("orange", "Orange Money", <Smartphone size={18} aria-hidden="true" />, orange, setOrange, "amount_orange")}
          </div>
          <div className={styles.actionsRow}>
            {/* Save during the day (ink); close once at the end (the screen's raspberry action). */}
            <Button type="submit" variant={entry ? "secondary" : "ink"} size="lg" fullWidth loading={isPending}>
              {entry ? t("sales.updateOpenAction") : t("sales.saveOpenAction")}
            </Button>
            {entry ? (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                icon={<Lock size={16} aria-hidden="true" />}
                onClick={onOpenCloseModal}
              >
                {t("sales.closeDayAction")}
              </Button>
            ) : null}
          </div>
          <p className={styles.mutedNote}>{t("sales.howItWorks")}</p>
        </form>
      )}
    </>
  );
}

export default function DailySalesPage() {
  const user = useSessionStore((state) => state.user);
  const canEnter = canEnterDailySales(user);
  const canEditClosed = canEditClosedDailySale(user);
  const addToast = useToastStore((state) => state.addToast);

  const todayIso = getTodayIsoDouala();
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [isEditClosedModalOpen, setIsEditClosedModalOpen] = useState(false);

  const servicesQuery = useServices({ type: "daily_sales", active: true });
  const dailyServices = useMemo(() => {
    const apiServices = extractList(servicesQuery.data);
    if (apiServices.length > 0) return apiServices;
    const userServices = Array.isArray(user?.services) ? user.services : [];
    return userServices.filter((svc) => svc.type === "daily_sales");
  }, [servicesQuery.data, user]);

  const activeService = useMemo(() => {
    if (selectedServiceId) {
      const match = dailyServices.find(
        (s) => String(s.id) === String(selectedServiceId)
      );
      if (match) return match;
    }
    return dailyServices[0] || null;
  }, [dailyServices, selectedServiceId]);

  const entryQuery = useDailySales(
    { service: activeService?.id || "", date: selectedDate },
    { enabled: Boolean(activeService?.id) }
  );
  const historyQuery = useDailySales(
    { service: activeService?.id || "" },
    { enabled: Boolean(activeService?.id) }
  );

  const entriesForDate = extractList(entryQuery.data);
  const currentEntry = entriesForDate[0] || null;
  const recentEntries = extractList(historyQuery.data).slice(0, 7);
  // The last 7 days as bars (oldest left), and their total.
  const week = [...recentEntries].reverse();
  const weekMax = Math.max(1, ...week.map((e) => Number(e.total) || 0));
  const weekTotal = week.reduce((sum, e) => sum + (Number(e.total) || 0), 0);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t("sales.title")}</h1>
        <p className={styles.subtitle}>{t("sales.subtitle")}</p>
      </header>

      {dailyServices.length === 0 && !servicesQuery.isLoading ? (
        <EmptyState
          title={t("sales.noDailyServices")}
          description={t("sales.subtitle")}
        />
      ) : (
        <>
          <div className={styles.controlsGrid}>
            {dailyServices.length > 1 ? (
              <div className={styles.serviceTabs} role="group" aria-label={t("sales.serviceLabel")}>
                {dailyServices.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    aria-pressed={svc.id === activeService?.id}
                    className={`${styles.serviceTab} ${svc.id === activeService?.id ? styles.serviceTabOn : ""}`.trim()}
                    onClick={() => setSelectedServiceId(String(svc.id))}
                  >
                    {svc.name}
                  </button>
                ))}
              </div>
            ) : null}

            <DayStepper
              label={t("sales.dateLabel")}
              value={selectedDate}
              max={todayIso}
              onChange={setSelectedDate}
            />
          </div>

          {entryQuery.isError ? (
            <EmptyState
              icon={<AlertCircle size={24} aria-hidden="true" />}
              title={t("sales.loadError")}
              description={translateErrorCode(
                entryQuery.error?.code,
                entryQuery.error?.message
              )}
              action={
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => entryQuery.refetch()}
                >
                  {t("common.retry")}
                </Button>
              }
            />
          ) : activeService && !entryQuery.isLoading ? (
            <DailySaleEditor
              key={`${activeService.id}-${selectedDate}-${currentEntry?.id ?? "new"}-${currentEntry?.updated_at ?? ""}-${currentEntry?.status ?? ""}`}
              service={activeService}
              selectedDate={selectedDate}
              entry={currentEntry}
              canEnter={canEnter}
              canEditClosed={canEditClosed}
              onOpenCloseModal={() => setIsCloseModalOpen(true)}
              onOpenEditClosedModal={() => setIsEditClosedModalOpen(true)}
              onToastSuccess={(msg) =>
                addToast({ title: msg, variant: "success" })
              }
            />
          ) : null}

          {recentEntries.length > 0 ? (
            <section className={styles.section} aria-label={t("sales.recentHistoryTitle")}>
              <div className={styles.sectionHead}>
                <h2 className={styles.sectionTitle}>{t("sales.recentHistoryTitle")}</h2>
                <span className={styles.sectionMeta}>{formatFCFA(weekTotal)}</span>
              </div>
              <div className={styles.weekBars} aria-hidden="true">
                {week.map((e) => (
                  <div key={e.id} className={styles.weekCol}>
                    <div
                      className={`${styles.weekBar} ${e.date === selectedDate ? styles.weekBarOn : ""}`.trim()}
                      style={{ height: `${Math.max(4, Math.round(((Number(e.total) || 0) / weekMax) * 100))}%` }}
                    />
                    <span className={styles.weekLabel}>{e.date.slice(8, 10)}</span>
                  </div>
                ))}
              </div>
              <ul className={styles.historyList}>
                {recentEntries.map((item) => (
                  <li key={item.id}>
                    <button type="button" className={styles.historyItem} onClick={() => setSelectedDate(item.date)}>
                      <div className={styles.historyMain}>
                        <span className={styles.historyDate}>{formatDateDouala(item.date)}</span>
                        <span className={styles.historyMeta}>
                          {item.status === "closed"
                            ? Number(item.difference || 0) === 0
                              ? `${t("sales.statusClosed")} · ${t("sales.balancedShort")}`
                              : `${t("sales.statusClosed")} · ${t("sales.differenceShort")} ${formatDifference(Number(item.difference))}`
                            : t("sales.statusOpen")}
                        </span>
                      </div>
                      <span className={styles.historyAmount}>{formatFCFA(item.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {currentEntry && isCloseModalOpen ? (
            <CloseDayModal
              key={`close-${currentEntry.id}`}
              open
              onClose={() => setIsCloseModalOpen(false)}
              sale={currentEntry}
              onSuccess={(msg) => addToast({ title: msg, variant: "success" })}
            />
          ) : null}

          {currentEntry && canEditClosed && isEditClosedModalOpen ? (
            <EditClosedSaleModal
              key={`edit-closed-${currentEntry.id}`}
              open
              onClose={() => setIsEditClosedModalOpen(false)}
              sale={currentEntry}
              onSuccess={(msg) => addToast({ title: msg, variant: "success" })}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
