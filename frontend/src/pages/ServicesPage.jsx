import {
  AlertCircle,
  Building2,
  Dumbbell,
  Pencil,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { useId, useMemo, useState } from "react";

import {
  useCreatePlan,
  useCreateService,
  usePlans,
  useServices,
  useUpdatePlan,
  useUpdateService,
} from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import { canManageCatalog } from "../auth/roles.js";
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
import { t, translateErrorCode } from "../i18n/index.js";
import { formatFCFA } from "../utils/format.js";
import styles from "./ServicesPage.module.css";

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function ServiceFormModal({ open, onClose, service = null, gyms = [], onSuccess, statusAction = null }) {
  const isEdit = Boolean(service);
  const defaultGym = gyms[0]?.id !== undefined ? String(gyms[0].id) : "";
  const showGymSelect = !isEdit && gyms.length > 1;

  const [name, setName] = useState(service?.name || "");
  const [type, setType] = useState(service?.type || "subscription");
  const [gym, setGym] = useState(defaultGym);
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const createMutation = useCreateService();
  const updateMutation = useUpdateService();
  const isPending = createMutation.isPending || updateMutation.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    if (!name.trim()) {
      setFieldErrors({ name: t("catalog.serviceNameRequired") });
      return;
    }

    if (isPending) return;

    try {
      if (isEdit) {
        await updateMutation.mutateAsync({
          id: service.id,
          payload: { name: name.trim() },
        });
        onSuccess?.(t("catalog.serviceUpdatedToast"));
      } else {
        const payload = {
          name: name.trim(),
          type,
        };
        if (showGymSelect && gym) {
          payload.gym = Number(gym);
        }
        await createMutation.mutateAsync(payload);
        onSuccess?.(t("catalog.serviceCreatedToast"));
      }
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, ["name", "type", "gym"]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? t("catalog.editServiceTitle") : t("catalog.createServiceTitle")}
      footer={
        <div className={styles.modalFooter}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} variant="primary" size="md" loading={isPending}>
            {isEdit ? t("catalog.saveServiceSubmit") : t("catalog.createServiceSubmit")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("catalog.serviceNameLabel")}
          placeholder={t("catalog.serviceNamePlaceholder")}
          required
          value={name}
          error={fieldErrors.name}
          onChange={(event) => {
            setName(event.target.value);
            if (fieldErrors.name) setFieldErrors({});
          }}
        />

        {!isEdit ? (
          <Select
            label={t("catalog.serviceTypeLabel")}
            required
            value={type}
            error={fieldErrors.type}
            options={[
              { value: "subscription", label: t("catalog.typeSubscription") },
              { value: "daily_sales", label: t("catalog.typeDailySales") },
              { value: "rental", label: t("catalog.typeRental") },
            ]}
            onChange={(event) => setType(event.target.value)}
          />
        ) : (
          <p className={styles.mutedNote}>{t("catalog.serviceTypeLockedHint")}</p>
        )}

        {showGymSelect ? (
          <Select
            label={t("catalog.serviceGymLabel")}
            required
            value={gym}
            error={fieldErrors.gym}
            options={gyms.map((g) => ({ value: String(g.id), label: g.name }))}
            onChange={(event) => setGym(event.target.value)}
          />
        ) : null}
      </form>
      {/* Deactivating is rare and reversible: it lives here, not on every row. */}
      {statusAction ? <div className={styles.statusAction}>{statusAction}</div> : null}
    </Modal>
  );
}

function PlanFormModal({ open, onClose, serviceId, plan = null, priceOnly = false, onSuccess, statusAction = null }) {
  const isEdit = Boolean(plan);

  const [name, setName] = useState(plan?.name || "");
  // A plan is either a period subscription (30 days…) or a single session at the door.
  const [kind, setKind] = useState(plan?.kind || "period");
  const isSession = kind === "session";
  const [durationDays, setDurationDays] = useState(
    plan?.duration_days !== undefined ? String(plan.duration_days) : "30"
  );
  const [price, setPrice] = useState(
    plan?.price !== undefined ? String(plan.price) : ""
  );
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const createMutation = useCreatePlan();
  const updateMutation = useUpdatePlan();
  const isPending = createMutation.isPending || updateMutation.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const nextErrors = {};
    const numericPrice = Number(price);
    const numericDuration = Number(durationDays);

    if (!priceOnly && !name.trim()) {
      nextErrors.name = t("catalog.planNameRequired");
    }
    if (!priceOnly && !isSession && (!Number.isInteger(numericDuration) || numericDuration < 1)) {
      nextErrors.duration_days = t("catalog.planDurationRequired");
    }
    if (!Number.isInteger(numericPrice) || numericPrice < 1) {
      nextErrors.price = t("catalog.planPriceRequired");
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (isPending) return;

    try {
      if (priceOnly && plan) {
        // Owners may only send `price` so `forbidden_field` never triggers.
        await updateMutation.mutateAsync({
          id: plan.id,
          payload: { price: numericPrice },
        });
        onSuccess?.(t("catalog.priceUpdatedToast"));
      } else if (isEdit) {
        await updateMutation.mutateAsync({
          id: plan.id,
          payload: {
            name: name.trim(),
            duration_days: numericDuration,
            price: numericPrice,
          },
        });
        onSuccess?.(t("catalog.planUpdatedToast"));
      } else {
        await createMutation.mutateAsync({
          service: serviceId,
          name: name.trim(),
          kind,
          // A session is today only: the server sets 1 day.
          ...(isSession ? {} : { duration_days: numericDuration }),
          price: numericPrice,
        });
        onSuccess?.(t("catalog.planCreatedToast"));
      }
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, ["name", "duration_days", "price", "service"]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  const title = priceOnly
    ? t("catalog.editPriceTitle")
    : isEdit
    ? t("catalog.editPlanTitle")
    : t("catalog.createPlanTitle");

  const submitLabel = priceOnly
    ? t("catalog.savePriceSubmit")
    : isEdit
    ? t("catalog.savePlanSubmit")
    : t("catalog.createPlanSubmit");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={priceOnly && plan ? `${plan.name} · ${t("catalog.durationDays", { days: plan.duration_days })}` : undefined}
      footer={
        <div className={styles.modalFooter}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} variant="primary" size="md" loading={isPending}>
            {submitLabel}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        {!priceOnly ? (
          <>
            {!isEdit ? (
              <div className={styles.kindSwitch} role="group" aria-label={t("catalog.planKindLabel")}>
                {["period", "session"].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={kind === value}
                    className={`${styles.kindOption} ${kind === value ? styles.kindOptionOn : ""}`.trim()}
                    onClick={() => {
                      setKind(value);
                      if (value === "session" && !name.trim()) setName(t("catalog.sessionDefaultName"));
                    }}
                  >
                    {t(value === "session" ? "catalog.kindSession" : "catalog.kindPeriod")}
                  </button>
                ))}
              </div>
            ) : null}

            <Input
              label={t("catalog.planNameLabel")}
              placeholder={t("catalog.planNamePlaceholder")}
              required
              value={name}
              error={fieldErrors.name}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
            />

            {!isSession ? (
              <Input
                label={t("catalog.planDurationLabel")}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                required
                value={durationDays}
                error={fieldErrors.duration_days}
                onChange={(event) => {
                  setDurationDays(event.target.value);
                  if (fieldErrors.duration_days) {
                    setFieldErrors((prev) => ({ ...prev, duration_days: undefined }));
                  }
                }}
              />
            ) : null}
          </>
        ) : null}

        <Input
          label={t("catalog.planPriceLabel")}
          helper={t("catalog.planPriceHelper")}
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          required
          value={price}
          error={fieldErrors.price}
          onChange={(event) => {
            setPrice(event.target.value);
            if (fieldErrors.price) {
              setFieldErrors((prev) => ({ ...prev, price: undefined }));
            }
          }}
        />
      </form>
      {/* Deactivating is rare and reversible: it lives here, not on every row. */}
      {statusAction ? <div className={styles.statusAction}>{statusAction}</div> : null}
    </Modal>
  );
}

export default function ServicesPage() {
  const user = useSessionStore((state) => state.user);
  const canManage = canManageCatalog(user);
  const gyms = Array.isArray(user?.gyms) ? user.gyms : [];
  const addToast = useToastStore((state) => state.addToast);

  const [statusFilter, setStatusFilter] = useState("all");
  const [serviceModal, setServiceModal] = useState(null);
  const [planModal, setPlanModal] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  const servicesQuery = useServices();
  const plansQuery = usePlans();
  const updateServiceMutation = useUpdateService();
  const updatePlanMutation = useUpdatePlan();

  const services = extractList(servicesQuery.data);
  const plans = extractList(plansQuery.data);

  const filteredServices = useMemo(() => {
    if (statusFilter === "active") return services.filter((s) => s.active);
    if (statusFilter === "inactive") return services.filter((s) => !s.active);
    return services;
  }, [services, statusFilter]);

  async function handleToggleServiceActive(service, nextActive) {
    try {
      await updateServiceMutation.mutateAsync({
        id: service.id,
        payload: { active: nextActive },
      });
      setDeactivateTarget(null);
      addToast({ title: t("catalog.serviceUpdatedToast"), variant: "success" });
    } catch (err) {
      addToast({
        title: translateErrorCode(err?.code, err?.message),
        variant: "error",
      });
    }
  }

  async function handleTogglePlanActive(plan, nextActive) {
    try {
      await updatePlanMutation.mutateAsync({
        id: plan.id,
        payload: { active: nextActive },
      });
      addToast({ title: t("catalog.planUpdatedToast"), variant: "success" });
    } catch (err) {
      addToast({
        title: translateErrorCode(err?.code, err?.message),
        variant: "error",
      });
    }
  }

  const isLoading = servicesQuery.isLoading || plansQuery.isLoading;
  const isError = servicesQuery.isError || plansQuery.isError;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("catalog.title")}</h1>
          {!isLoading && !isError ? (
            <p className={styles.subtitle}>
              {t("catalog.subtitle", { count: filteredServices.length })}
            </p>
          ) : null}
        </div>

        {canManage ? (
          <Button
            variant="primary"
            size="md"
            icon={<Plus size={18} aria-hidden="true" />}
            onClick={() => setServiceModal({ service: null })}
          >
            {t("catalog.newService")}
          </Button>
        ) : null}
      </header>

      <div className={styles.filterRow} role="group" aria-label={t("catalog.title")}>
        {[
          { key: "all", label: t("catalog.filterAll") },
          { key: "active", label: t("catalog.filterActive") },
          { key: "inactive", label: t("catalog.filterInactive") },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={[
              styles.filterPill,
              statusFilter === tab.key ? styles.filterPillActive : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-pressed={statusFilter === tab.key}
            onClick={() => setStatusFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div
          className={styles.skeletonList}
          aria-busy="true"
          aria-label={t("catalog.loading")}
        >
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("catalog.loadError")}
          description={t("errors.request_failed")}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                servicesQuery.refetch();
                plansQuery.refetch();
              }}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : filteredServices.length === 0 ? (
        <EmptyState
          icon={<Dumbbell size={24} aria-hidden="true" />}
          title={t("catalog.emptyTitle")}
          description={t("catalog.emptyDescription")}
          action={
            canManage ? (
              <Button
                variant="primary"
                size="md"
                icon={<Plus size={18} aria-hidden="true" />}
                onClick={() => setServiceModal({ service: null })}
              >
                {t("catalog.newService")}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className={styles.serviceList}>
          {filteredServices.map((service) => {
            const servicePlans = plans.filter((plan) => plan.service === service.id);
            const isSubscription = service.type === "subscription";
            const isRental = service.type === "rental";

            return (
              <Card key={service.id} padding="md" className={styles.serviceCard}>
                <div className={styles.serviceHeader}>
                  <div className={styles.serviceTitleWrap}>
                    <h2 className={styles.serviceName}>{service.name}</h2>
                    <div className={styles.badgesRow}>
                      <span className={styles.typeBadge}>
                        {isSubscription ? (
                          <Dumbbell size={12} aria-hidden="true" />
                        ) : isRental ? (
                          <Building2 size={12} aria-hidden="true" />
                        ) : (
                          <ShoppingBag size={12} aria-hidden="true" />
                        )}
                        {isSubscription
                          ? t("catalog.typeSubscription")
                          : isRental
                          ? t("catalog.typeRental")
                          : t("catalog.typeDailySales")}
                      </span>
                      <StatusChip
                        size="sm"
                        status={service.active ? "active" : "closed"}
                        label={
                          service.active
                            ? t("catalog.statusActive")
                            : t("catalog.statusInactive")
                        }
                      />
                    </div>
                  </div>

                  {canManage ? (
                    <div className={styles.serviceActions}>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Pencil size={16} aria-hidden="true" />}
                        onClick={() => setServiceModal({ service })}
                      >
                        {t("catalog.editPlanAction")}
                      </Button>
                      {!service.active ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleToggleServiceActive(service, true)}
                        >
                          {t("catalog.reactivateService")}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className={styles.plansSection}>
                  {!isSubscription ? (
                    <p className={styles.mutedNote}>
                      {isRental
                        ? t("catalog.rentalNoPlans")
                        : t("catalog.dailySalesNoPlans")}
                    </p>
                  ) : (
                    <>
                      {servicePlans.length === 0 ? (
                        <p className={styles.mutedNote}>{t("catalog.noPlans")}</p>
                      ) : (
                        <ul className={styles.planList}>
                          {servicePlans.map((plan) => (
                            <li key={plan.id} className={styles.planRow}>
                              <div className={styles.planInfo}>
                                <div className={styles.planNameRow}>
                                  <span className={styles.planName}>{plan.name}</span>
                                  {!plan.active ? (
                                    <StatusChip
                                      size="sm"
                                      status="closed"
                                      label={t("catalog.statusInactive")}
                                    />
                                  ) : null}
                                </div>
                                <div className={styles.planMeta}>
                                  <span>
                                    {t(plan.duration_days === 1 ? "catalog.durationDaysOne" : "catalog.durationDays", {
                                      days: plan.duration_days,
                                    })}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className={styles.planPrice}>
                                    {formatFCFA(plan.price)}
                                  </span>
                                </div>
                              </div>

                              <div className={styles.planActions}>

                                {canManage ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        setPlanModal({
                                          serviceId: service.id,
                                          plan,
                                          priceOnly: false,
                                        })
                                      }
                                    >
                                      {t("catalog.editPlanAction")}
                                    </Button>
                                    {!plan.active ? (
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => handleTogglePlanActive(plan, true)}
                                      >
                                        {t("catalog.reactivatePlan")}
                                      </Button>
                                    ) : null}
                                  </>
                                ) : null}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      {canManage && service.active ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<Plus size={16} aria-hidden="true" />}
                          onClick={() =>
                            setPlanModal({
                              serviceId: service.id,
                              plan: null,
                              priceOnly: false,
                            })
                          }
                        >
                          {t("catalog.newPlan")}
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {serviceModal ? (
        <ServiceFormModal
          key={serviceModal.service ? `edit-svc-${serviceModal.service.id}` : "new-svc"}
          open
          onClose={() => setServiceModal(null)}
          service={serviceModal.service}
          gyms={gyms}
          statusAction={
            canManage && serviceModal.service?.active ? (
              <Button
                variant="dangerOutline"
                size="md"
                fullWidth
                onClick={() => {
                  setDeactivateTarget(serviceModal.service);
                  setServiceModal(null);
                }}
              >
                {t("catalog.deactivateService")}
              </Button>
            ) : null
          }
          onSuccess={(message) =>
            addToast({ title: message, variant: "success" })
          }
        />
      ) : null}

      {planModal ? (
        <PlanFormModal
          key={
            planModal.plan
              ? `edit-plan-${planModal.plan.id}-${planModal.priceOnly}`
              : `new-plan-${planModal.serviceId}`
          }
          open
          onClose={() => setPlanModal(null)}
          serviceId={planModal.serviceId}
          plan={planModal.plan}
          priceOnly={planModal.priceOnly}
          statusAction={
            canManage && !planModal.priceOnly && planModal.plan?.active ? (
              <Button
                variant="dangerOutline"
                size="md"
                fullWidth
                onClick={() => {
                  handleTogglePlanActive(planModal.plan, false);
                  setPlanModal(null);
                }}
              >
                {t("catalog.deactivatePlan")}
              </Button>
            ) : null
          }
          onSuccess={(message) =>
            addToast({ title: message, variant: "success" })
          }
        />
      ) : null}

      {deactivateTarget ? (
        <Modal
          open
          onClose={() => setDeactivateTarget(null)}
          title={t("catalog.deactivateServiceConfirmTitle")}
          footer={
            <div className={styles.modalFooter}>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setDeactivateTarget(null)}
                disabled={updateServiceMutation.isPending}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={updateServiceMutation.isPending}
                onClick={() => handleToggleServiceActive(deactivateTarget, false)}
              >
                {t("catalog.deactivateService")}
              </Button>
            </div>
          }
        >
          <p className={styles.mutedNote}>
            {t("catalog.deactivateServiceConfirmBody")}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
