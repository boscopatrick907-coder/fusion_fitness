import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

import { usePlans } from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import { PAYMENT_METHODS, useSellSession } from "../api/payments.js";
import { t } from "../i18n/index.js";
import { formatAmount, formatFCFA } from "../utils/format.js";
import Button from "./Button.jsx";
import styles from "./DoorSales.module.css";
import Input from "./Input.jsx";
import Modal from "./Modal.jsx";
import { useToastStore } from "./toastStore.js";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

/** The payment method as a three-way switch: one tap, no dropdown. */
export function MethodSwitch({ value, onChange, label }) {
  return (
    <div className={styles.methodField}>
      <span className={styles.fieldLabel} id="method-label">
        {label}
      </span>
      <div className={styles.methodSwitch} role="group" aria-labelledby="method-label">
        {PAYMENT_METHODS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={value === m}
            className={`${styles.methodOption} ${value === m ? styles.methodOptionOn : ""}`.trim()}
            onClick={() => onChange(m)}
          >
            {t(`payments.methodsShort.${m}`)}
          </button>
        ))}
      </div>
    </div>
  );
}

function SellSessionModal({ plan, serviceName, onClose }) {
  const [method, setMethod] = useState("cash");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const formId = useId();
  const sell = useSellSession();
  const addToast = useToastStore((state) => state.addToast);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sell.isPending) return;
    setError("");
    try {
      await sell.mutateAsync({ plan: plan.id, method, customer_name: name });
      addToast({
        title: t("door.sessionRecorded", { amount: formatFCFA(plan.price) }),
        variant: "success",
      });
      onClose();
    } catch (err) {
      setError(resolveApiFormError(err, []).bannerError);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t("door.sessionTitle", { service: serviceName })}
      description={t("door.sessionDescription")}
      footer={
        <div className={styles.footer}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={sell.isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} variant="primary" size="md" loading={sell.isPending}>
            {t("door.sessionConfirm", { amount: formatFCFA(plan.price) })}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className={styles.form} noValidate>
        <p className={styles.bigPrice}>
          {formatAmount(plan.price)} <span className={styles.unit}>FCFA</span>
        </p>
        <MethodSwitch value={method} onChange={setMethod} label={t("door.methodLabel")} />
        <Input
          label={t("door.nameOptional")}
          placeholder={t("door.namePlaceholder")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
        />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

/**
 * Selling at the door, under the check-in: single sessions at the price list's
 * prices for this door, and a new member (who pays the registration fee with
 * their first subscription). Shown only to staff who sell (not coaches or owners).
 */
export default function DoorSales({ service }) {
  const plansQuery = usePlans({ service: service?.id ?? "", active: true });
  const sessionPlans = extractList(plansQuery.data).filter(
    (p) => p.kind === "session" && p.service === service?.id
  );
  const [selling, setSelling] = useState(null);

  if (!service) return null;

  return (
    <section className={styles.section} aria-labelledby="door-sales-title">
      <div className={styles.head}>
        <h2 id="door-sales-title" className={styles.title}>
          {t("door.sessionsTitle")}
        </h2>
        <span className={styles.hint}>{t("door.nameOptionalShort")}</span>
      </div>
      {sessionPlans.length ? (
        <div className={styles.tiles}>
          {sessionPlans.map((plan) => (
            <button
              key={plan.id}
              type="button"
              className={styles.tile}
              aria-label={`${plan.name}, ${formatFCFA(plan.price)}`}
              onClick={() => setSelling(plan)}
            >
              <span className={styles.tileName}>{plan.name}</span>
              <span className={styles.tilePrice}>{formatAmount(plan.price)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.hint}>{t("door.noSessionPrice", { service: service.name })}</p>
      )}
      <Link to="/payments/new?new=1" className={styles.newMember}>
        <span>{t("door.newMember")}</span>
        <span className={styles.newMemberHint}>
          {t("door.newMemberHint")}
          <ChevronRight size={18} aria-hidden="true" />
        </span>
      </Link>
      {selling ? (
        <SellSessionModal plan={selling} serviceName={service.name} onClose={() => setSelling(null)} />
      ) : null}
    </section>
  );
}
