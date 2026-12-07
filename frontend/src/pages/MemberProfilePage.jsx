import {
  ChevronDown,
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Dumbbell,
  Pencil,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useId, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { usePlans } from "../api/catalog.js";
import { useMember, useRegenerateMemberQr } from "../api/members.js";
import { PAYMENT_METHODS, usePayments } from "../api/payments.js";
import {
  useRenewSubscription,
  useSubscriptions,
} from "../api/subscriptions.js";
import { canWriteMembers, canWriteSubscriptions, isCoach } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import MemberFormModal from "../components/MemberFormModal.jsx";
import SharePassButton from "../components/SharePassButton.jsx";
import {
  Button,
  Card,
  EmptyState,
  Modal,
  RingProgress,
  Select,
  StatusChip,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import {
  formatDateDouala,
  formatDateTimeDouala,
  formatFCFA,
  getInitials,
  previewRenewalEndDate,
} from "../utils/format.js";
import styles from "./MemberProfilePage.module.css";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function RenewSubscriptionModal({
  open,
  onClose,
  subscription,
  plans = [],
  onSuccess,
}) {
  const servicePlans = useMemo(
    () => plans.filter((p) => p.service === subscription.service && p.active),
    [plans, subscription.service]
  );
  const [planId, setPlanId] = useState(
    String(servicePlans[0]?.id || subscription.plan)
  );
  const [method, setMethod] = useState("cash");
  const [errorMsg, setErrorMsg] = useState("");

  const formId = useId();
  const renewMutation = useRenewSubscription();

  const chosenPlan =
    servicePlans.find((p) => String(p.id) === String(planId)) || servicePlans[0];
  const previewEnd = chosenPlan
    ? previewRenewalEndDate(subscription.end_date, chosenPlan.duration_days)
    : "";

  async function handleSubmit(event) {
    event.preventDefault();
    if (renewMutation.isPending) return;
    setErrorMsg("");

    try {
      await renewMutation.mutateAsync({
        id: subscription.id,
        payload: {
          plan: chosenPlan ? chosenPlan.id : Number(planId),
          method,
        },
      });
      onSuccess?.();
      onClose?.();
    } catch (err) {
      setErrorMsg(translateErrorCode(err?.code, err?.message));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("subscriptions.renewModalTitle", {
        service: subscription.service_name,
      })}
      description={
        chosenPlan
          ? `${chosenPlan.name} · ${formatFCFA(chosenPlan.price)}`
          : undefined
      }
      footer={
        <div className={styles.modalFooter}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={renewMutation.isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={renewMutation.isPending}
          >
            {t("subscriptions.renewConfirm")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        noValidate
        className={styles.renewForm}
      >
        {errorMsg ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {servicePlans.length > 0 ? (
          <Select
            label={t("subscriptions.renewSelectPlan")}
            value={String(chosenPlan?.id || planId)}
            options={servicePlans.map((p) => ({
              value: String(p.id),
              label: `${p.name} — ${formatFCFA(p.price)}`,
            }))}
            onChange={(event) => setPlanId(event.target.value)}
          />
        ) : null}

        <div className={styles.methodsGroup}>
          <span className={styles.methodsLabel}>
            {t("subscriptions.renewSelectMethod")}
          </span>
          <div className={styles.pillsRow}>
            {PAYMENT_METHODS.map((methodKey) => (
              <button
                key={methodKey}
                type="button"
                className={[
                  styles.methodPill,
                  method === methodKey ? styles.methodPillActive : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={method === methodKey}
                onClick={() => setMethod(methodKey)}
              >
                {t(`payments.methods.${methodKey}`)}
              </button>
            ))}
          </div>
        </div>

        {previewEnd ? (
          <div className={styles.previewBanner}>
            {t("subscriptions.renewPreview", {
              date: formatDateDouala(previewEnd),
            })}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

export default function MemberProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useSessionStore((state) => state.user);
  const canWrite = canWriteMembers(user);
  const canSellOrRenew = canWriteSubscriptions(user);
  const addToast = useToastStore((state) => state.addToast);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isRegenerateOpen, setIsRegenerateOpen] = useState(false);
  const [renewTarget, setRenewTarget] = useState(null);

  const { data: member, isLoading, isError, error, refetch } = useMember(id);
  const regenerateQrMutation = useRegenerateMemberQr(id);
  const subscriptionsQuery = useSubscriptions(
    { member: id },
    { enabled: Boolean(member) }
  );
  // Coaches never see money: no payment history for them (the server refuses it too).
  const showPayments = !isCoach(user);
  const paymentsQuery = usePayments(
    { member: id },
    { enabled: Boolean(member) && showPayments }
  );
  const plansQuery = usePlans({ active: true });

  const subscriptions = extractList(subscriptionsQuery.data);
  const memberPayments = extractList(paymentsQuery.data);
  const plans = extractList(plansQuery.data);

  const gymName =
    Array.isArray(user?.gyms) && member
      ? user.gyms.find((item) => item.id === member.gym)?.name
      : "";

  async function handleConfirmRegenerate() {
    if (regenerateQrMutation.isPending) {
      return;
    }

    try {
      await regenerateQrMutation.mutateAsync();
      setIsRegenerateOpen(false);
      addToast({
        title: t("members.qrRegeneratedToast"),
        variant: "success",
      });
    } catch (err) {
      addToast({
        title: translateErrorCode(err?.code, err?.message),
        variant: "error",
      });
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.backRow}>
        <Link to="/members" className={styles.backLink}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{t("members.backToMembers")}</span>
        </Link>
      </div>

      {isLoading ? (
        <div aria-busy="true" aria-label={t("members.profileLoading")}>
          <div className={styles.skeletonCard} />
        </div>
      ) : isError ? (
        error?.status === 404 ? (
          <EmptyState
            icon={<AlertCircle size={24} aria-hidden="true" />}
            title={t("members.notFoundTitle")}
            description={t("members.notFoundDescription")}
            action={
              <Link to="/members" className={styles.backLink}>
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t("members.backToMembers")}</span>
              </Link>
            }
          />
        ) : (
          <EmptyState
            icon={<AlertCircle size={24} aria-hidden="true" />}
            title={t("members.profileError")}
            description={translateErrorCode(error?.code, error?.message)}
            action={
              <Button variant="primary" size="md" onClick={() => refetch()}>
                {t("common.retry")}
              </Button>
            }
          />
        )
      ) : member ? (
        <>
          <Card padding="md" className={styles.identityCard}>
            <div className={styles.identityTop}>
              <div className={styles.avatar} aria-hidden="true">
                {member.photo ? (
                  <img
                    src={member.photo}
                    alt=""
                    className={styles.avatarImage}
                  />
                ) : (
                  getInitials(member.name)
                )}
              </div>

              <div className={styles.identityDetails}>
                <h1 className={styles.name}>{member.name}</h1>

                <a
                  href={`tel:${member.phone}`}
                  className={styles.phoneLink}
                  aria-label={t("members.callMember", { phone: member.phone })}
                >
                  <Phone size={16} aria-hidden="true" />
                  <span>{member.phone}</span>
                </a>

                <div className={styles.metaRow}>
                  {gymName ? (
                    <span className={styles.gymBadge}>{gymName}</span>
                  ) : null}
                  <span>
                    {t("members.joinedOn", {
                      date: formatDateDouala(member.created_at),
                    })}
                  </span>
                </div>
              </div>
            </div>

            {canWrite ? (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                icon={<Pencil size={18} aria-hidden="true" />}
                onClick={() => setIsEditOpen(true)}
              >
                {t("members.editMember")}
              </Button>
            ) : null}
          </Card>

          <Card padding="md" className={styles.placeholderCard}>
            <div className={styles.sectionTopRow}>
              <div className={styles.placeholderHeader}>
                <Dumbbell size={18} aria-hidden="true" />
                <h2 className={styles.sectionTitle}>
                  {t("subscriptions.subscriptionsTitle")}
                </h2>
              </div>

              {canSellOrRenew ? (
                <Button
                  variant="secondary"
                  size="md"
                  icon={<Plus size={16} aria-hidden="true" />}
                  onClick={() => navigate(`/payments/new?member=${member.id}`)}
                >
                  {t("subscriptions.sellFirstSubscription")}
                </Button>
              ) : null}
            </div>

            {subscriptions.length === 0 ? (
              <p className={styles.placeholderText}>
                {t("subscriptions.noSubscriptions")}
              </p>
            ) : (
              <ul className={styles.subList}>
                {subscriptions.map((sub) => {
                  const daysLeft = Number(sub.days_left ?? 0);
                  const matchedPlan = plans.find((p) => p.id === sub.plan);
                  const maxDays = matchedPlan?.duration_days || 30;
                  const ringTone =
                    sub.state === "expired"
                      ? "expired"
                      : sub.state === "expiring_soon"
                      ? "expiring"
                      : "active";

                  return (
                    <li key={sub.id} className={styles.subRow}>
                      <RingProgress
                        size={64}
                        strokeWidth={6}
                        value={Math.max(0, daysLeft)}
                        max={maxDays}
                        tone={ringTone}
                        label={daysLeft >= 0 ? `${daysLeft}d` : "0d"}
                      />

                      <div className={styles.subInfo}>
                        <p className={styles.subTitle}>
                          {sub.service_name} · {sub.plan_name}
                        </p>
                        <div className={styles.metaRow}>
                          <StatusChip size="sm" status={sub.state || "active"} />
                          <span className={styles.subMeta}>
                            {t("subscriptions.validUntil", {
                              date: formatDateDouala(sub.end_date),
                            })}
                          </span>
                        </div>
                      </div>

                      {canSellOrRenew && sub.status !== "cancelled" ? (
                        <div className={styles.subActions}>
                          <Button
                            variant="primary"
                            size="md"
                            onClick={() => setRenewTarget(sub)}
                          >
                            {t("subscriptions.renewAction")}
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {showPayments ? (
          <Card padding="md" className={styles.placeholderCard}>
            <div className={styles.placeholderHeader}>
              <CreditCard size={18} aria-hidden="true" />
              <h2 className={styles.sectionTitle}>
                {t("subscriptions.memberPaymentsTitle")}
              </h2>
            </div>

            {memberPayments.length === 0 ? (
              <p className={styles.placeholderText}>
                {t("subscriptions.noMemberPayments")}
              </p>
            ) : (
              <ul className={styles.paymentList}>
                {memberPayments.map((payment) => {
                  const isCancelled = payment.status === "cancelled";
                  return (
                    <li key={payment.id} className={styles.paymentRow}>
                      <div className={styles.subInfo}>
                        <p className={styles.subTitle}>
                          {payment.kind === "registration"
                            ? t("payments.kinds.registration")
                            : payment.kind === "session"
                              ? `${payment.service_name} · ${t("payments.kinds.session")}`
                              : payment.service_name || "—"}{" "}
                          ·{" "}
                          {t(`payments.methods.${payment.method}`)}
                        </p>
                        <div className={styles.metaRow}>
                          <StatusChip
                            size="sm"
                            status={isCancelled ? "cancelled" : "active"}
                            label={
                              isCancelled
                                ? t("payments.statuses.cancelled")
                                : t("payments.statuses.valid")
                            }
                          />
                          <span className={styles.subMeta}>
                            {formatDateTimeDouala(payment.created_at)}
                          </span>
                        </div>
                        {isCancelled && payment.cancel_reason ? (
                          <p className={styles.cancelReason}>
                            {t("payments.cancelledByNote", {
                              reason: payment.cancel_reason,
                            })}
                          </p>
                        ) : null}
                      </div>

                      <span
                        className={[
                          styles.paymentAmount,
                          isCancelled ? styles.paymentAmountCancelled : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {formatFCFA(payment.amount)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          ) : null}

          {/* The QR pass is shown on demand: staff open a profile to renew or
              check payments far more often than to show the code. */}
          <Card padding="md" className={styles.qrCard}>
            <details className={styles.qrDetails}>
              <summary className={styles.qrSummary}>
                <QrCode size={18} aria-hidden="true" />
                <span className={styles.sectionTitle}>
                  {t("members.qrSectionTitle")}
                </span>
                <ChevronDown size={18} className={styles.qrChevron} aria-hidden="true" />
              </summary>

              <div className={styles.qrBody}>
                <div className={styles.qrFrame}>
                  <QRCodeSVG
                    value={member.qr_token}
                    size={192}
                    bgColor="#FFFFFF"
                    fgColor="#2A1030"
                    level="M"
                    title={t("members.qrAlt", { name: member.name })}
                  />
                </div>

                <p className={styles.qrHint}>{t("members.qrHint")}</p>

                <SharePassButton member={member} gymName={user?.gyms?.[0]?.name || ""} />

                {canWrite ? (
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<RefreshCw size={18} aria-hidden="true" />}
                    onClick={() => setIsRegenerateOpen(true)}
                  >
                    {t("members.regenerateQr")}
                  </Button>
                ) : null}
              </div>
            </details>
          </Card>

          {canWrite ? (
            <>
              <MemberFormModal
                open={isEditOpen}
                onClose={() => setIsEditOpen(false)}
                mode="edit"
                member={member}
                onSuccess={() => {
                  addToast({
                    title: t("members.updatedToast"),
                    variant: "success",
                  });
                }}
              />

              <Modal
                open={isRegenerateOpen}
                onClose={() => setIsRegenerateOpen(false)}
                title={t("members.regenerateConfirmTitle")}
                footer={
                  <div className={styles.modalFooter}>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => setIsRegenerateOpen(false)}
                      disabled={regenerateQrMutation.isPending}
                    >
                      {t("common.cancel")}
                    </Button>
                    <Button
                      variant="danger"
                      size="md"
                      loading={regenerateQrMutation.isPending}
                      onClick={handleConfirmRegenerate}
                    >
                      {t("members.regenerateConfirmAction")}
                    </Button>
                  </div>
                }
              >
                <p className={styles.modalBody}>
                  {t("members.regenerateConfirmDescription")}
                </p>
              </Modal>
            </>
          ) : null}

          {canSellOrRenew && renewTarget ? (
            <RenewSubscriptionModal
              key={`renew-${renewTarget.id}`}
              open
              onClose={() => setRenewTarget(null)}
              subscription={renewTarget}
              plans={plans}
              onSuccess={() =>
                addToast({
                  title: t("subscriptions.renewedToast"),
                  variant: "success",
                })
              }
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
