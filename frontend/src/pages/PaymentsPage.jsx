import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Building2,
  ChevronRight,
  CreditCard,
  Plus,
} from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useServices } from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import {
  MAX_RENTAL_AMOUNT,
  PAYMENT_METHODS,
  useCancelPayment,
  usePayment,
  usePayments,
  useRecordRentalPayment,
} from "../api/payments.js";
import {
  canCancelPayments,
  canRecordRentals,
  canWriteSubscriptions,
} from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusChip,
  useToastStore,
} from "../components/index.js";
import { t } from "../i18n/index.js";
import {
  dayHeading,
  formatDateDouala,
  formatDateTimeDouala,
  formatFCFA,
  formatTimeDouala,
  groupByDoualaDay,
} from "../utils/format.js";
import styles from "./PaymentsPage.module.css";

/** What the payment was for: "Musculation", "Musculation · single session", "Registration". */
function paymentWhat(payment) {
  if (payment.kind === "registration") return t("payments.kinds.registration");
  if (payment.kind === "session") return `${payment.service_name || ""} · ${t("payments.kinds.session")}`;
  return payment.service_name || "—";
}

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

/**
 * Words the server's `cancel_effect` (GET /payments/<id>) for staff.
 * The app never guesses: the server computes the effect with the same code
 * that applies it, so what staff read here is what will happen.
 */
export function describeCancelEffect(payment, effect) {
  if (!effect || effect.action === "none") return "";
  const vars = {
    member: payment?.member_name || `#${payment?.member || ""}`,
    service: payment?.service_name || "",
    before: formatDateDouala(effect.end_date_before),
    after: effect.end_date_after ? formatDateDouala(effect.end_date_after) : "",
  };
  if (effect.action === "cancel_subscription") {
    return t("payments.cancelWarningCancelSub", vars);
  }
  if (effect.action === "restore_end_date") {
    return t("payments.cancelWarningRestoreDate", vars);
  }
  return t("payments.cancelWarningRemoveDays", vars);
}

function CancelPaymentModal({ open, onClose, payment, onSuccess }) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const cancelMutation = useCancelPayment();

  // Only subscription payments can change a subscription; rentals need no check.
  const needsEffect = Boolean(open && payment?.subscription);
  const effectQuery = usePayment(payment?.id, { enabled: needsEffect });
  const checkingEffect = needsEffect && effectQuery.isPending;
  let subscriptionWarning = "";
  if (needsEffect && effectQuery.isError) {
    // The cancel still works (the server decides); staff just can't preview it.
    subscriptionWarning = t("payments.cancelWarningUnknown", {
      member: payment.member_name || "",
      service: payment.service_name || "",
    });
  } else if (needsEffect && effectQuery.data) {
    subscriptionWarning = describeCancelEffect(payment, effectQuery.data.cancel_effect);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setReasonError(t("payments.cancelReasonRequired"));
      return;
    }

    if (cancelMutation.isPending || checkingEffect) return;

    try {
      await cancelMutation.mutateAsync({ id: payment.id, reason: trimmed });
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, ["reason"]);
      setReasonError(parsed.fieldErrors.reason || "");
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("payments.cancelTitle")}
      description={`${payment?.member_name || payment?.customer_name || ""} · ${formatFCFA(payment?.amount)}`}
      footer={
        <div className={styles.modalFooter}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={cancelMutation.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="danger"
            size="md"
            loading={cancelMutation.isPending}
            disabled={checkingEffect}
          >
            {t("payments.cancelConfirm")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {checkingEffect ? (
          <p className={styles.mutedNote} role="status" data-testid="cancel-effect-checking">
            {t("payments.cancelWarningChecking")}
          </p>
        ) : null}

        {subscriptionWarning ? (
          <div
            className={styles.cancelWarning}
            role="note"
            data-testid="cancel-subscription-warning"
          >
            <AlertTriangle size={18} className={styles.warnIcon} aria-hidden="true" />
            <span>{subscriptionWarning}</span>
          </div>
        ) : null}

        <p className={styles.mutedNote}>{t("payments.cancelDescription")}</p>

        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("payments.cancelReasonLabel")}
          placeholder={t("payments.cancelReasonPlaceholder")}
          required
          value={reason}
          error={reasonError}
          onChange={(event) => {
            setReason(event.target.value);
            if (reasonError) setReasonError("");
          }}
        />
      </form>
    </Modal>
  );
}

function RecordRentalModal({ open, onClose, rentalServices, onSuccess }) {
  const [serviceId, setServiceId] = useState(
    rentalServices[0]?.id !== undefined ? String(rentalServices[0].id) : ""
  );
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const recordMutation = useRecordRentalPayment();

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const nextErrors = {};
    if (!serviceId) {
      nextErrors.service = t("payments.validationServiceRequired");
    }
    if (customerName.trim().length < 2) {
      nextErrors.customer_name = t("payments.validationCustomerRequired");
    }
    const trimmedAmount = amount.trim();
    const numericAmount = Number(trimmedAmount);
    if (
      !trimmedAmount ||
      !/^\d+$/.test(trimmedAmount) ||
      !Number.isInteger(numericAmount) ||
      numericAmount < 1 ||
      numericAmount > MAX_RENTAL_AMOUNT
    ) {
      nextErrors.amount = t("payments.validationAmountRequired");
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (recordMutation.isPending) return;

    try {
      await recordMutation.mutateAsync({
        service: serviceId,
        amount: numericAmount,
        method,
        customer_name: customerName,
        customer_phone: customerPhone,
        event_date: eventDate,
        note,
      });
      onSuccess?.();
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, [
        "service",
        "customer_name",
        "customer_phone",
        "event_date",
        "amount",
        "method",
        "note",
      ]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("payments.rentalModalTitle")}
      description={t("payments.rentalModalSubtitle")}
      footer={
        <div className={styles.modalFooter}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={recordMutation.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={recordMutation.isPending}
          >
            {t("payments.rentalSubmitAction")}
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

        <Select
          label={t("payments.rentalServiceLabel")}
          required
          value={serviceId}
          error={fieldErrors.service}
          options={rentalServices.map((svc) => ({
            value: String(svc.id),
            label: svc.name,
          }))}
          onChange={(event) => {
            setServiceId(event.target.value);
            if (fieldErrors.service) {
              setFieldErrors((prev) => ({ ...prev, service: undefined }));
            }
          }}
        />

        <Input
          label={t("payments.rentalCustomerNameLabel")}
          placeholder={t("payments.rentalCustomerNamePlaceholder")}
          required
          value={customerName}
          error={fieldErrors.customer_name}
          onChange={(event) => {
            setCustomerName(event.target.value);
            if (fieldErrors.customer_name) {
              setFieldErrors((prev) => ({ ...prev, customer_name: undefined }));
            }
          }}
        />

        <Input
          label={t("payments.rentalCustomerPhoneLabel")}
          placeholder={t("payments.rentalCustomerPhonePlaceholder")}
          type="tel"
          inputMode="tel"
          value={customerPhone}
          error={fieldErrors.customer_phone}
          onChange={(event) => setCustomerPhone(event.target.value)}
        />

        <Input
          label={t("payments.rentalEventDateLabel")}
          type="date"
          value={eventDate}
          error={fieldErrors.event_date}
          onChange={(event) => setEventDate(event.target.value)}
        />

        <Input
          label={t("payments.rentalAmountLabel")}
          placeholder={t("payments.rentalAmountPlaceholder")}
          type="number"
          inputMode="numeric"
          min="1"
          max={String(MAX_RENTAL_AMOUNT)}
          step="1"
          required
          value={amount}
          error={fieldErrors.amount}
          onChange={(event) => {
            setAmount(event.target.value);
            if (fieldErrors.amount) {
              setFieldErrors((prev) => ({ ...prev, amount: undefined }));
            }
          }}
        />

        <div className={styles.methodField}>
          <span className={styles.detailLabel}>{t("payments.methodLabel")}</span>
          <div
            className={styles.methodPillsGroup}
            role="group"
            aria-label={t("payments.methodLabel")}
          >
            {PAYMENT_METHODS.map((key) => {
              const active = method === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  className={[
                    styles.choicePill,
                    active ? styles.choicePillActive : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setMethod(key)}
                >
                  {t(`payments.methods.${key}`)}
                </button>
              );
            })}
          </div>
        </div>

        <Input
          label={t("payments.rentalNoteLabel")}
          placeholder={t("payments.rentalNotePlaceholder")}
          value={note}
          error={fieldErrors.note}
          onChange={(event) => setNote(event.target.value)}
        />
      </form>
    </Modal>
  );
}

function PaymentDetailModal({
  open,
  onClose,
  payment,
  canCancel,
  onRequestCancel,
}) {
  if (!payment) return null;
  const isCancelled = payment.status === "cancelled";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("payments.detailTitle")}
      description={
        payment.member_name ||
        payment.customer_name ||
        (payment.member ? `#${payment.member}` : "")
      }
      footer={
        <div className={styles.modalFooter}>
          <Button variant="secondary" size="md" onClick={onClose}>
            {t("common.close")}
          </Button>
          {!isCancelled && canCancel ? (
            <Button
              variant="dangerOutline"
              size="md"
              icon={<Ban size={16} aria-hidden="true" />}
              onClick={onRequestCancel}
            >
              {t("payments.cancelAction")}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className={styles.detailGrid}>
        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>{t("payments.amountLabel")}</span>
          <span
            className={[
              styles.detailAmount,
              isCancelled ? styles.amountCancelled : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {formatFCFA(payment.amount)}
          </span>
        </div>

        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>{t("payments.statusLabel")}</span>
          <StatusChip
            size="sm"
            status={isCancelled ? "cancelled" : "active"}
            label={
              isCancelled
                ? t("payments.statuses.cancelled")
                : t("payments.statuses.valid")
            }
          />
        </div>

        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>{t("payments.serviceLabel")}</span>
          <span className={styles.detailValue}>{paymentWhat(payment)}</span>
        </div>

        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>{t("payments.methodLabel")}</span>
          <span className={styles.detailValue}>
            {t(`payments.methods.${payment.method}`)}
          </span>
        </div>

        <div className={styles.detailRow}>
          <span className={styles.detailLabel}>{t("payments.dateLabel")}</span>
          <span className={styles.detailValue}>
            {formatDateTimeDouala(payment.created_at)}
          </span>
        </div>

        {payment.event_date ? (
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>
              {t("payments.eventDateLabel")}
            </span>
            <span className={styles.detailValue}>
              {formatDateDouala(payment.event_date)}
            </span>
          </div>
        ) : null}

        {payment.customer_phone ? (
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>
              {t("payments.customerPhoneLabel")}
            </span>
            <span className={styles.detailValue}>{payment.customer_phone}</span>
          </div>
        ) : null}

        {payment.note ? (
          <div className={styles.detailRow}>
            <span className={styles.detailLabel}>{t("payments.noteLabel")}</span>
            <span className={styles.detailValue}>{payment.note}</span>
          </div>
        ) : null}

        {isCancelled && payment.cancel_reason ? (
          <p className={styles.cancelNote}>
            {t("payments.cancelledByNote", {
              reason: payment.cancel_reason,
            })}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export default function PaymentsPage() {
  const user = useSessionStore((state) => state.user);
  const canSell = canWriteSubscriptions(user);
  const canRent = canRecordRentals(user);
  const canCancel = canCancelPayments(user);
  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);

  const [serviceFilter, setServiceFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [detailTarget, setDetailTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [isRentalOpen, setIsRentalOpen] = useState(false);

  const servicesQuery = useServices({ active: true });
  const paymentsQuery = usePayments({
    service: serviceFilter,
    method: methodFilter,
    status: statusFilter,
  });

  const allServices = extractList(servicesQuery.data);
  const services = allServices.filter((svc) => svc.type !== "daily_sales");
  const rentalServices = allServices.filter((svc) => svc.type === "rental" && svc.active);
  const payments = extractList(paymentsQuery.data);
  const totalCount =
    typeof paymentsQuery.data?.count === "number"
      ? paymentsQuery.data.count
      : payments.length;

  const dayLabels = { today: t("dashboard.periods.today"), yesterday: t("dashboard.periods.yesterday") };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("payments.title")}</h1>
          {!paymentsQuery.isLoading && !paymentsQuery.isError ? (
            <p className={styles.subtitle}>
              {t("payments.subtitle", { count: totalCount })}
            </p>
          ) : null}
        </div>

        {canSell || (canRent && rentalServices.length > 0) ? (
          <div className={styles.headerActions}>
            {canRent && rentalServices.length > 0 ? (
              <Button
                variant="secondary"
                size="md"
                icon={<Building2 size={18} aria-hidden="true" />}
                onClick={() => setIsRentalOpen(true)}
              >
                {t("payments.recordRentalAction")}
              </Button>
            ) : null}

            {canSell ? (
              <Button
                variant="primary"
                size="md"
                icon={<Plus size={18} aria-hidden="true" />}
                onClick={() => navigate("/payments/new")}
              >
                {t("payments.quickSubscribe")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className={styles.filtersBar}>
        <div
          className={styles.filterChipsRow}
          role="group"
          aria-label={t("payments.filterStatus")}
        >
          {[
            { value: "", label: t("payments.allStatuses") },
            { value: "valid", label: t("payments.statuses.valid") },
            { value: "cancelled", label: t("payments.statuses.cancelled") },
          ].map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value || "all-status"}
                type="button"
                aria-pressed={active}
                className={[
                  styles.filterChip,
                  active ? styles.filterChipActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => setStatusFilter(opt.value)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className={styles.filterChipsRow}
          role="group"
          aria-label={t("payments.filterMethod")}
        >
          {[
            { value: "", label: t("payments.filterMethod") },
            ...PAYMENT_METHODS.map((key) => ({
              value: key,
              label: t(`payments.methods.${key}`),
            })),
          ].map((opt) => {
            const active = methodFilter === opt.value;
            return (
              <button
                key={opt.value || "all-method"}
                type="button"
                aria-pressed={active}
                className={[
                  styles.filterChip,
                  active ? styles.filterChipActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => setMethodFilter(opt.value)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <Select
          aria-label={t("payments.filterService")}
          value={serviceFilter}
          options={[
            { value: "", label: t("payments.filterService") },
            ...services.map((svc) => ({
              value: String(svc.id),
              label: svc.name,
            })),
          ]}
          onChange={(event) => setServiceFilter(event.target.value)}
        />
      </div>

      {paymentsQuery.isLoading ? (
        <div className={styles.skeletonList} aria-busy="true">
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : paymentsQuery.isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("payments.loadError")}
          description={t("errors.request_failed")}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => paymentsQuery.refetch()}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : payments.length === 0 ? (
        <EmptyState
          icon={<CreditCard size={24} aria-hidden="true" />}
          title={t("payments.emptyTitle")}
          description={t("payments.emptyDescription")}
          action={
            canSell ? (
              <Button
                variant="primary"
                size="md"
                icon={<Plus size={18} aria-hidden="true" />}
                onClick={() => navigate("/payments/new")}
              >
                {t("payments.quickSubscribe")}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className={styles.list}>
          {/* Newest first, one heading per day with its count and total. */}
          {groupByDoualaDay(payments).map((group) => (
          <section key={group.day} className={styles.dayGroup} aria-label={dayHeading(group.day, new Date(), dayLabels)}>
            <header className={styles.dayHeader}>
              <h2 className={styles.dayTitle}>{dayHeading(group.day, new Date(), dayLabels)}</h2>
              <span className={styles.dayMeta}>
                {t(group.items.length === 1 ? "payments.dayCountOne" : "payments.dayCount", { count: group.items.length })}
                {" · "}
                <strong>{formatFCFA(group.total)}</strong>
              </span>
            </header>
          {group.items.map((payment) => {
            const isCancelled = payment.status === "cancelled";

            return (
              <Card
                key={payment.id}
                padding="md"
                className={styles.paymentCard}
                data-testid={`payment-card-${payment.id}`}
              >
                <div className={styles.cardTop}>
                  <div className={styles.memberInfo}>
                    {payment.member ? (
                      <Link
                        to={`/members/${payment.member}`}
                        className={styles.memberLink}
                      >
                        {payment.member_name || `#${payment.member}`}
                      </Link>
                    ) : (
                      <span className={styles.customerName}>
                        {payment.customer_name || t("payments.visitor")}
                      </span>
                    )}
                    <p className={styles.serviceMeta}>
                      {paymentWhat(payment)}
                      {payment.event_date
                        ? ` · ${formatDateDouala(payment.event_date)}`
                        : ""}
                      {" · "}
                      {formatTimeDouala(payment.created_at)}
                    </p>
                  </div>

                  <span
                    className={[
                      styles.amount,
                      isCancelled ? styles.amountCancelled : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {formatFCFA(payment.amount)}
                  </span>
                </div>

                <div className={styles.cardBottomRow}>
                  <div className={styles.badgesRow}>
                    <span className={styles.methodPill}>
                      {t(`payments.methods.${payment.method}`)}
                    </span>
                    <StatusChip
                      size="sm"
                      status={isCancelled ? "cancelled" : "active"}
                      label={
                        isCancelled
                          ? t("payments.statuses.cancelled")
                          : t("payments.statuses.valid")
                      }
                    />
                  </div>

                  <button
                    type="button"
                    className={styles.detailsBtn}
                    onClick={() => setDetailTarget(payment)}
                  >
                    <span>{t("payments.detailsAction")}</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </div>

                {isCancelled && payment.cancel_reason ? (
                  <p className={styles.cancelNote}>
                    {t("payments.cancelledByNote", {
                      reason: payment.cancel_reason,
                    })}
                  </p>
                ) : null}
              </Card>
            );
          })}
          </section>
          ))}
        </div>
      )}

      {detailTarget ? (
        <PaymentDetailModal
          key={`detail-${detailTarget.id}-${detailTarget.status}`}
          open
          onClose={() => setDetailTarget(null)}
          payment={detailTarget}
          canCancel={canCancel}
          onRequestCancel={() => {
            const target = detailTarget;
            setDetailTarget(null);
            setCancelTarget(target);
          }}
        />
      ) : null}

      {cancelTarget ? (
        <CancelPaymentModal
          key={`cancel-${cancelTarget.id}`}
          open
          onClose={() => setCancelTarget(null)}
          payment={cancelTarget}
          onSuccess={() =>
            addToast({ title: t("payments.cancelledToast"), variant: "success" })
          }
        />
      ) : null}

      {isRentalOpen && rentalServices.length > 0 ? (
        <RecordRentalModal
          key="record-rental-modal"
          open
          onClose={() => setIsRentalOpen(false)}
          rentalServices={rentalServices}
          onSuccess={() =>
            addToast({ title: t("payments.rentalRecordedToast"), variant: "success" })
          }
        />
      ) : null}
    </div>
  );
}
