import { AlertCircle, Ban, ChevronRight, CreditCard, Plus } from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useServices } from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import {
  PAYMENT_METHODS,
  useCancelPayment,
  usePayments,
} from "../api/payments.js";
import { canCancelPayments, canWriteSubscriptions } from "../auth/roles.js";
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
import { formatDateTimeDouala, formatFCFA } from "../utils/format.js";
import styles from "./PaymentsPage.module.css";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function CancelPaymentModal({ open, onClose, payment, onSuccess }) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const cancelMutation = useCancelPayment();

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setReasonError(t("payments.cancelReasonRequired"));
      return;
    }

    if (cancelMutation.isPending) return;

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
      description={`${payment?.member_name || ""} · ${formatFCFA(payment?.amount)}`}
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
          >
            {t("payments.cancelConfirm")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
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
      description={payment.member_name || `#${payment.member || ""}`}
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
          <span className={styles.detailValue}>{payment.service_name || "—"}</span>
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
  const canCancel = canCancelPayments(user);
  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);

  const [serviceFilter, setServiceFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [detailTarget, setDetailTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const servicesQuery = useServices({ type: "subscription" });
  const paymentsQuery = usePayments({
    service: serviceFilter,
    method: methodFilter,
    status: statusFilter,
  });

  const services = extractList(servicesQuery.data);
  const payments = extractList(paymentsQuery.data);
  const totalCount =
    typeof paymentsQuery.data?.count === "number"
      ? paymentsQuery.data.count
      : payments.length;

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
          {payments.map((payment) => {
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
                      <span className={styles.memberLink}>—</span>
                    )}
                    <p className={styles.serviceMeta}>
                      {payment.service_name || "—"} ·{" "}
                      {formatDateTimeDouala(payment.created_at)}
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
    </div>
  );
}
