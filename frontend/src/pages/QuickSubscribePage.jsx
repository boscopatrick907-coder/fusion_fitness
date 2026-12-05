import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Search,
  UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { usePlans, useServices } from "../api/catalog.js";
import { useMember, useMembers } from "../api/members.js";
import { PAYMENT_METHODS } from "../api/payments.js";
import {
  useRenewSubscription,
  useSellSubscription,
  useSubscriptions,
} from "../api/subscriptions.js";
import { useSessionStore } from "../auth/sessionStore.js";
import MemberFormModal from "../components/MemberFormModal.jsx";
import {
  Button,
  Card,
  Input,
  StatusChip,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import {
  formatDateDouala,
  formatFCFA,
  previewRenewalEndDate,
} from "../utils/format.js";
import styles from "./QuickSubscribePage.module.css";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

export default function QuickSubscribePage() {
  const [searchParams] = useSearchParams();
  const preselectedId = searchParams.get("member") || "";
  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);

  const [memberSearch, setMemberSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedMember, setSelectedMember] = useState(null);
  const [selectedServiceId, setSelectedServiceId] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [selectedMethod, setSelectedMethod] = useState("cash");
  // "New member" at Accueil opens straight onto the registration form.
  const [isNewMemberOpen, setIsNewMemberOpen] = useState(searchParams.get("new") === "1");
  const registrationFee = Number(useSessionStore((state) => state.user?.organization?.registration_fee) || 0);
  const [submitError, setSubmitError] = useState("");
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(memberSearch.trim()), 200);
    return () => clearTimeout(timer);
  }, [memberSearch]);

  const preloadedMemberQuery = useMember(preselectedId);
  useEffect(() => {
    if (preloadedMemberQuery.data && !selectedMember && preselectedId) {
      setSelectedMember(preloadedMemberQuery.data);
    }
  }, [preloadedMemberQuery.data, preselectedId, selectedMember]);

  const membersQuery = useMembers({ search: debouncedSearch, page: 1 });
  const servicesQuery = useServices({ type: "subscription", active: true });
  const plansQuery = usePlans({ active: true });
  const memberSubsQuery = useSubscriptions(
    { member: selectedMember?.id },
    { enabled: Boolean(selectedMember?.id) }
  );

  const sellMutation = useSellSubscription();
  const renewMutation = useRenewSubscription();

  const members = extractList(membersQuery.data);
  const services = extractList(servicesQuery.data);
  const allPlans = extractList(plansQuery.data);
  const memberSubs = extractList(memberSubsQuery.data);

  const activeServiceId = useMemo(() => {
    if (selectedServiceId && services.some((s) => s.id === selectedServiceId)) {
      return selectedServiceId;
    }
    return services[0]?.id ?? null;
  }, [services, selectedServiceId]);

  const servicePlans = useMemo(
    // Session prices are sold at Accueil, not as subscriptions.
    () => allPlans.filter((plan) => plan.service === activeServiceId && plan.kind !== "session"),
    [allPlans, activeServiceId]
  );

  const chosenPlan = useMemo(() => {
    if (selectedPlanId) {
      const found = servicePlans.find((p) => p.id === selectedPlanId);
      if (found) return found;
    }
    return servicePlans[0] ?? null;
  }, [servicePlans, selectedPlanId]);

  const existingSubscription = useMemo(() => {
    if (!activeServiceId) return null;
    return (
      memberSubs.find(
        (sub) =>
          sub.service === activeServiceId && sub.status !== "cancelled"
      ) || null
    );
  }, [memberSubs, activeServiceId]);

  const previewEndDate = chosenPlan
    ? previewRenewalEndDate(
        existingSubscription?.end_date,
        chosenPlan.duration_days
      )
    : "";

  const isPending = sellMutation.isPending || renewMutation.isPending;
  // Shown before confirming; the server decides and charges it (once per member, ever).
  const feeDue = Boolean(
    registrationFee && selectedMember && !existingSubscription && !selectedMember.registration_paid_on
  );
  const canConfirm = Boolean(selectedMember && chosenPlan && !isPending);

  async function handleConfirm() {
    if (!selectedMember || !chosenPlan || isPending) return;
    setSubmitError("");

    try {
      let result;
      if (existingSubscription) {
        result = await renewMutation.mutateAsync({
          id: existingSubscription.id,
          payload: {
            plan: chosenPlan.id,
            method: selectedMethod,
          },
        });
      } else {
        result = await sellMutation.mutateAsync({
          member: selectedMember.id,
          plan: chosenPlan.id,
          method: selectedMethod,
        });
      }

      setReceipt({
        member: selectedMember,
        subscription: result.subscription,
        payment: result.payment,
        registration: result.registration_payment || null,
        total: result.total ?? result.payment.amount,
        plan: chosenPlan,
      });
      addToast({
        title: t("subscriptions.receiptTitle"),
        variant: "success",
      });
    } catch (err) {
      setSubmitError(translateErrorCode(err?.code, err?.message));
    }
  }

  function handleResetSale() {
    setReceipt(null);
    setSelectedMember(null);
    setMemberSearch("");
    setSubmitError("");
  }

  return (
    <div className={styles.page}>
      <div className={styles.backRow}>
        <Link to="/payments" className={styles.backLink}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{t("payments.title")}</span>
        </Link>
      </div>

      <header className={styles.header}>
        <h1 className={styles.title}>{t("subscriptions.quickTitle")}</h1>
        <p className={styles.subtitle}>{t("subscriptions.quickSubtitle")}</p>
      </header>

      {receipt ? (
        <Card tinted padding="lg" className={styles.receiptCard}>
          <div className={styles.receiptBadge} aria-hidden="true">
            <CheckCircle2 size={28} strokeWidth={2.4} />
          </div>
          <h2 className={styles.stepTitle}>{t("subscriptions.receiptTitle")}</h2>
          <div className={styles.receiptAmount}>
            {formatFCFA(receipt.total ?? receipt.payment.amount)}
          </div>
          <StatusChip status={receipt.subscription.state || "active"} />
          <p className={styles.receiptMeta}>
            <strong>{receipt.member.name}</strong> ·{" "}
            {receipt.subscription.service_name || receipt.plan.service_name} (
            {receipt.subscription.plan_name || receipt.plan.name}) ·{" "}
            {t(`payments.methods.${receipt.payment.method}`)}
          </p>
          <p className={styles.receiptMeta}>
            {t("subscriptions.validUntil", {
              date: formatDateDouala(receipt.subscription.end_date),
            })}
          </p>

          <div className={styles.receiptActions}>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => navigate(`/members/${receipt.member.id}`)}
            >
              {t("subscriptions.viewMemberProfile")}
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={handleResetSale}
            >
              {t("subscriptions.newSaleAction")}
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <Card padding="md" className={styles.stepCard}>
            <div className={styles.stepHeader}>
              <h2 className={styles.stepTitle}>{t("subscriptions.step1")}</h2>
            </div>

            {selectedMember ? (
              <div className={styles.selectedMemberBox}>
                <div className={styles.selectedMemberInfo}>
                  <span className={styles.memberPickName}>
                    {selectedMember.name}
                  </span>
                  <span className={styles.memberPickPhone}>
                    {selectedMember.phone}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setSelectedMember(null);
                    setSubmitError("");
                  }}
                >
                  {t("subscriptions.changeMember")}
                </Button>
              </div>
            ) : (
              <>
                <div className={styles.memberSearchRow}>
                  <Input
                    aria-label={t("subscriptions.memberSearchPlaceholder")}
                    placeholder={t("subscriptions.memberSearchPlaceholder")}
                    type="search"
                    inputMode="search"
                    value={memberSearch}
                    onChange={(event) => setMemberSearch(event.target.value)}
                    prefix={<Search size={18} aria-hidden="true" />}
                  />
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    icon={<UserPlus size={18} aria-hidden="true" />}
                    onClick={() => setIsNewMemberOpen(true)}
                  >
                    {t("subscriptions.registerInlineAction")}
                  </Button>
                </div>

                {members.length === 0 ? (
                  <p className={styles.mutedNote}>
                    {t("subscriptions.selectMemberHint")}
                  </p>
                ) : (
                  <ul className={styles.memberResults}>
                    {members.slice(0, 5).map((member) => (
                      <li key={member.id}>
                        <button
                          type="button"
                          className={styles.memberPickBtn}
                          onClick={() => {
                            setSelectedMember(member);
                            setSubmitError("");
                          }}
                        >
                          <span className={styles.memberPickName}>
                            {member.name}
                          </span>
                          <span className={styles.memberPickPhone}>
                            {member.phone}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>

          <Card padding="md" className={styles.stepCard}>
            <h2 className={styles.stepTitle}>{t("subscriptions.step2")}</h2>

            {services.length === 0 ? (
              <p className={styles.mutedNote}>
                {t("subscriptions.noSubscriptionServices")}
              </p>
            ) : (
              <>
                <div
                  className={styles.pillsRow}
                  role="group"
                  aria-label={t("subscriptions.step2")}
                >
                  {services.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      className={[
                        styles.choicePill,
                        svc.id === activeServiceId ? styles.choicePillActive : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-pressed={svc.id === activeServiceId}
                      onClick={() => {
                        setSelectedServiceId(svc.id);
                        setSelectedPlanId(null);
                      }}
                    >
                      {svc.name}
                    </button>
                  ))}
                </div>

                {servicePlans.length === 0 ? (
                  <p className={styles.mutedNote}>{t("catalog.noPlans")}</p>
                ) : (
                  <div className={styles.plansGrid}>
                    {servicePlans.map((plan) => {
                      const isSelected = chosenPlan?.id === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          className={[
                            styles.planCardBtn,
                            isSelected ? styles.planCardBtnActive : "",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedPlanId(plan.id)}
                        >
                          <span className={styles.planTitleWrap}>
                            <span className={styles.planName}>{plan.name}</span>
                            <span className={styles.planDuration}>
                              {t("subscriptions.durationDays", {
                                days: plan.duration_days,
                              })}
                            </span>
                          </span>
                          <span className={styles.planPrice}>
                            {formatFCFA(plan.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedMember && chosenPlan && previewEndDate ? (
                  <div className={styles.ruleBanner}>
                    {existingSubscription
                      ? t("subscriptions.renewalNotice", {
                          date: formatDateDouala(previewEndDate),
                        })
                      : t("subscriptions.newSubNotice", {
                          date: formatDateDouala(previewEndDate),
                        })}
                  </div>
                ) : null}
              </>
            )}
          </Card>

          <Card padding="md" className={styles.stepCard}>
            <h2 className={styles.stepTitle}>{t("subscriptions.step3")}</h2>

            <div
              className={styles.pillsRow}
              role="group"
              aria-label={t("subscriptions.step3")}
            >
              {PAYMENT_METHODS.map((methodKey) => (
                <button
                  key={methodKey}
                  type="button"
                  className={[
                    styles.choicePill,
                    selectedMethod === methodKey ? styles.choicePillActive : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={selectedMethod === methodKey}
                  onClick={() => setSelectedMethod(methodKey)}
                >
                  {t(`payments.methods.${methodKey}`)}
                </button>
              ))}
            </div>

            {submitError ? (
              <div className={styles.alert} role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            ) : null}

            {chosenPlan ? (
              <div className={styles.totalBlock}>
                {feeDue ? (
                  <>
                    <div className={styles.totalLine}>
                      <span>{chosenPlan.name}</span>
                      <span>{formatFCFA(chosenPlan.price)}</span>
                    </div>
                    <div className={styles.totalLine} data-testid="registration-fee-line">
                      <span>{t("subscriptions.registrationFeeLine")}</span>
                      <span>{formatFCFA(registrationFee)}</span>
                    </div>
                  </>
                ) : null}
                <div className={styles.totalRow}>
                  <span className={styles.totalLabel}>
                    {t("subscriptions.totalToCollect")}
                  </span>
                  <span className={styles.totalAmount}>
                    {formatFCFA(chosenPlan.price + (feeDue ? registrationFee : 0))}
                  </span>
                </div>
              </div>
            ) : null}

            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={!canConfirm}
              loading={isPending}
              onClick={handleConfirm}
            >
              {existingSubscription
                ? t("subscriptions.confirmRenewal")
                : t("subscriptions.confirmSale")}
            </Button>
          </Card>
        </>
      )}

      <MemberFormModal
        open={isNewMemberOpen}
        onClose={() => setIsNewMemberOpen(false)}
        mode="create"
        onSuccess={({ member, created }) => {
          setSelectedMember(member);
          addToast({
            title: created
              ? t("members.createdToast")
              : t("members.duplicateFoundToast"),
            variant: created ? "success" : "info",
          });
        }}
      />
    </div>
  );
}
