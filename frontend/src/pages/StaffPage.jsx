import {
  AlertCircle,
  AlertTriangle,
  KeyRound,
  LockOpen,
  Pencil,
  Phone,
  UserCog,
  UserPlus,
} from "lucide-react";
import { useId, useMemo, useState } from "react";

import { useServices } from "../api/catalog.js";
import { resolveApiFormError } from "../api/client.js";
import { useCreateStaff, useStaff, useUpdateStaff } from "../api/staff.js";
import {
  ROLES,
  canManageStaffMember,
  getCreatableStaffRole,
  getCreatableStaffRoles,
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
import { t, translateErrorCode } from "../i18n/index.js";
import { getInitials } from "../utils/format.js";
import styles from "./StaffPage.module.css";

const PIN_PATTERN = /^\d{4,6}$/;

function extractList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function getRoleLabel(role) {
  switch (role) {
    case ROLES.OWNER:
      return t("staff.roleOwner");
    case ROLES.MAIN_MANAGER:
      return t("staff.roleMainManager");
    case ROLES.SERVICE_MANAGER:
      return t("staff.roleServiceManager");
    case ROLES.COACH:
      return t("staff.roleCoach");
    default:
      return role;
  }
}

// Service managers and coaches have assigned services (a coach: their disciplines).
function hasServices(role) {
  return role === ROLES.SERVICE_MANAGER || role === ROLES.COACH;
}

function toggleNumericId(currentIds, targetId) {
  return currentIds.includes(targetId)
    ? currentIds.filter((id) => id !== targetId)
    : [...currentIds, targetId];
}

function StaffFormModal({
  open,
  onClose,
  target = null,
  creatableRole,
  creatableRoles = [],
  actorGyms = [],
  availableServices = [],
  onSuccess,
}) {
  const isEdit = Boolean(target);
  // A main manager adds either a service manager or a coach, and can switch an
  // existing account between the two (e.g. a coach created with the wrong type).
  const [chosenRole, setChosenRole] = useState(isEdit ? target.role : creatableRole);
  // An existing coach account can still be turned into a service manager.
  const roleChoices =
    isEdit && target.role === ROLES.COACH && creatableRoles.includes(ROLES.SERVICE_MANAGER)
      ? [ROLES.SERVICE_MANAGER, ROLES.COACH]
      : creatableRoles;
  const canSwitchRole =
    roleChoices.length > 1 && (!isEdit || roleChoices.includes(target.role));
  const roleForForm = canSwitchRole ? chosenRole : isEdit ? target.role : chosenRole;
  const roleChanged = isEdit && roleForForm !== target.role;
  const isCoachForm = roleForForm === ROLES.COACH;
  const showServicesPicker = roleForForm === ROLES.SERVICE_MANAGER || isCoachForm;

  const [name, setName] = useState(target?.name || "");
  const [phone, setPhone] = useState(target?.phone || "");
  const [pin, setPin] = useState("");
  const [selectedGyms, setSelectedGyms] = useState(() =>
    isEdit && Array.isArray(target?.gyms) && target.gyms.length > 0
      ? target.gyms.map((g) => g.id)
      : actorGyms[0]?.id !== undefined
      ? [actorGyms[0].id]
      : []
  );
  const [selectedServices, setSelectedServices] = useState(() =>
    isEdit && Array.isArray(target?.services)
      ? target.services.map((s) => s.id)
      : []
  );
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const createMutation = useCreateStaff();
  const updateMutation = useUpdateStaff();
  const isPending = createMutation.isPending || updateMutation.isPending;

  const filteredServices = useMemo(() => {
    if (!showServicesPicker) return [];
    // A coach teaches a discipline: only services with members (not cafeteria, car wash, hall).
    const pool = isCoachForm ? availableServices.filter((svc) => svc.type === "subscription") : availableServices;
    if (selectedGyms.length === 0) return pool;
    return pool.filter((svc) => svc.gym === undefined || selectedGyms.includes(svc.gym));
  }, [availableServices, selectedGyms, showServicesPicker, isCoachForm]);

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    const nextErrors = {};
    if (!name.trim()) nextErrors.name = t("staff.nameRequired");
    if (!phone.trim()) nextErrors.phone = t("staff.phoneRequired");
    if (!isEdit && !PIN_PATTERN.test(pin)) {
      nextErrors.pin = t("staff.pinRequired");
    }
    if (selectedGyms.length === 0) {
      nextErrors.gyms = t("staff.gymsRequired");
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (isPending) return;

    try {
      if (isEdit) {
        const payload = {
          name: name.trim(),
          phone: phone.trim(),
          gyms: selectedGyms,
        };
        if (roleChanged) {
          payload.role = roleForForm;
        }
        if (showServicesPicker) {
          payload.services = selectedServices;
        }
        await updateMutation.mutateAsync({ id: target.id, payload });
        onSuccess?.(t("staff.staffUpdatedToast"));
      } else {
        const payload = {
          name: name.trim(),
          phone: phone.trim(),
          pin,
          role: roleForForm,
          gyms: selectedGyms,
        };
        if (showServicesPicker) {
          payload.services = selectedServices;
        }
        await createMutation.mutateAsync(payload);
        onSuccess?.(t("staff.staffCreatedToast"));
      }
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, [
        "name",
        "phone",
        "pin",
        "gyms",
        "services",
      ]);
      setFieldErrors(parsed.fieldErrors);
      setBannerError(parsed.bannerError);
    }
  }

  const title = isEdit
    ? t("staff.editTitle")
    : t("staff.createTitle", { role: getRoleLabel(roleForForm) });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className={styles.modalFooter}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form={formId} variant="primary" size="md" loading={isPending}>
            {isEdit ? t("staff.saveSubmit") : t("staff.createSubmit")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        {canSwitchRole ? (
          <div className={styles.roleSwitch} role="group" aria-label={t("staff.roleLabel")}>
            {roleChoices.map((role) => (
              <button
                key={role}
                type="button"
                aria-pressed={chosenRole === role}
                className={`${styles.roleOption} ${chosenRole === role ? styles.roleOptionOn : ""}`.trim()}
                onClick={() => {
                  setChosenRole(role);
                  // A coach only keeps disciplines (no cafeteria, car wash, hall).
                  setSelectedServices((ids) =>
                    role === ROLES.COACH
                      ? ids.filter((id) => availableServices.some((s) => s.id === id && s.type === "subscription"))
                      : ids
                  );
                }}
              >
                {getRoleLabel(role)}
              </button>
            ))}
          </div>
        ) : null}
        {roleForForm === ROLES.COACH || roleForForm === ROLES.SERVICE_MANAGER ? (
          <p className={styles.mutedNote}>
            {t(isCoachForm ? "staff.coachHint" : "staff.serviceManagerHint")}
            {roleChanged ? ` ${t("staff.roleChangeNote")}` : ""}
          </p>
        ) : null}
        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("staff.nameLabel")}
          placeholder={t("staff.namePlaceholder")}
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

        <Input
          label={t("staff.phoneLabel")}
          placeholder={t("staff.phonePlaceholder")}
          type="tel"
          inputMode="tel"
          required
          value={phone}
          error={fieldErrors.phone}
          onChange={(event) => {
            setPhone(event.target.value);
            if (fieldErrors.phone) {
              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
            }
          }}
        />

        {!isEdit ? (
          <Input
            label={t("staff.pinLabel")}
            helper={t("staff.pinHelper")}
            type="password"
            inputMode="numeric"
            maxLength={6}
            required
            value={pin}
            error={fieldErrors.pin}
            onChange={(event) => {
              setPin(event.target.value);
              if (fieldErrors.pin) {
                setFieldErrors((prev) => ({ ...prev, pin: undefined }));
              }
            }}
          />
        ) : null}

        {actorGyms.length > 1 ? (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t("staff.gymsLabel")}</legend>
            <div className={styles.checkboxList}>
              {actorGyms.map((gym) => (
                <label key={gym.id} className={styles.checkboxItem}>
                  <input
                    type="checkbox"
                    className={styles.checkboxInput}
                    checked={selectedGyms.includes(gym.id)}
                    onChange={() => {
                      setSelectedGyms((prev) => toggleNumericId(prev, gym.id));
                      if (fieldErrors.gyms) {
                        setFieldErrors((prev) => ({ ...prev, gyms: undefined }));
                      }
                    }}
                  />
                  <span>{gym.name}</span>
                </label>
              ))}
            </div>
            {fieldErrors.gyms ? (
              <p className={styles.fieldError} role="alert">
                {fieldErrors.gyms}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {showServicesPicker ? (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t("staff.servicesLabel")}</legend>
            {filteredServices.length === 0 ? (
              <p className={styles.mutedNote}>{t("staff.noServicesAssigned")}</p>
            ) : (
              <div className={styles.checkboxList}>
                {filteredServices.map((svc) => (
                  <label key={svc.id} className={styles.checkboxItem}>
                    <input
                      type="checkbox"
                      className={styles.checkboxInput}
                      checked={selectedServices.includes(svc.id)}
                      onChange={() => {
                        setSelectedServices((prev) => toggleNumericId(prev, svc.id));
                        if (fieldErrors.services) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            services: undefined,
                          }));
                        }
                      }}
                    />
                    <span>{svc.name}</span>
                  </label>
                ))}
              </div>
            )}
            {fieldErrors.services ? (
              <p className={styles.fieldError} role="alert">
                {fieldErrors.services}
              </p>
            ) : null}
          </fieldset>
        ) : null}
      </form>
    </Modal>
  );
}

function ResetPinModal({ open, onClose, target, onSuccess }) {
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const updateMutation = useUpdateStaff();

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    if (!PIN_PATTERN.test(pin)) {
      setPinError(t("staff.pinRequired"));
      return;
    }

    if (updateMutation.isPending) return;

    try {
      await updateMutation.mutateAsync({
        id: target.id,
        payload: { pin },
      });
      onSuccess?.(t("staff.pinResetToast"));
      onClose?.();
    } catch (err) {
      const parsed = resolveApiFormError(err, ["pin"]);
      setPinError(parsed.fieldErrors.pin || "");
      setBannerError(parsed.bannerError);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("staff.resetPinTitle")}
      description={target?.name}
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
            variant="danger"
            size="md"
            loading={updateMutation.isPending}
          >
            {t("staff.resetPinSubmit")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className={styles.form}>
        <div className={styles.warningBox} role="note">
          <AlertTriangle size={18} className={styles.alertIcon} aria-hidden="true" />
          <span>{t("staff.resetPinWarning")}</span>
        </div>

        {bannerError ? (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        ) : null}

        <Input
          label={t("staff.newPinLabel")}
          helper={t("staff.pinHelper")}
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          value={pin}
          error={pinError}
          onChange={(event) => {
            setPin(event.target.value);
            if (pinError) setPinError("");
          }}
        />
      </form>
    </Modal>
  );
}

export default function StaffPage() {
  const currentUser = useSessionStore((state) => state.user);
  const creatableRole = getCreatableStaffRole(currentUser);
  const actorGyms = Array.isArray(currentUser?.gyms) ? currentUser.gyms : [];
  const addToast = useToastStore((state) => state.addToast);

  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formModal, setFormModal] = useState(null);
  const [resetPinTarget, setResetPinTarget] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  const staffQuery = useStaff({
    role: roleFilter,
    is_active: statusFilter === "" ? undefined : statusFilter,
  });
  const servicesQuery = useServices({ active: true });
  const updateStaffMutation = useUpdateStaff();

  const staffList = extractList(staffQuery.data);
  const activeServices = extractList(servicesQuery.data);

  async function handleUnlock(member) {
    try {
      await updateStaffMutation.mutateAsync({
        id: member.id,
        payload: { unlock: true },
      });
      addToast({ title: t("staff.unlockedToast"), variant: "success" });
    } catch (err) {
      addToast({
        title: translateErrorCode(err?.code, err?.message),
        variant: "error",
      });
    }
  }

  async function handleToggleActive(member, nextActive) {
    try {
      await updateStaffMutation.mutateAsync({
        id: member.id,
        payload: { is_active: nextActive },
      });
      setDeactivateTarget(null);
      addToast({
        title: nextActive
          ? t("staff.reactivatedToast")
          : t("staff.deactivatedToast"),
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
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("staff.title")}</h1>
          {!staffQuery.isLoading && !staffQuery.isError ? (
            <p className={styles.subtitle}>
              {t("staff.subtitle", { count: staffList.length })}
            </p>
          ) : null}
        </div>

        {creatableRole ? (
          <Button
            variant="primary"
            size="md"
            icon={<UserPlus size={18} aria-hidden="true" />}
            onClick={() => setFormModal({ target: null })}
          >
            {t("staff.newStaff")}
          </Button>
        ) : null}
      </header>

      <div className={styles.filtersGrid}>
        <Select
          aria-label={t("staff.filterAllRoles")}
          value={roleFilter}
          options={[
            { value: "", label: t("staff.filterAllRoles") },
            { value: ROLES.OWNER, label: t("staff.roleOwner") },
            { value: ROLES.MAIN_MANAGER, label: t("staff.roleMainManager") },
            {
              value: ROLES.SERVICE_MANAGER,
              label: t("staff.roleServiceManager"),
            },
            // Coach accounts are no longer created; the filter shows only if one exists.
            ...(staffList.some((m) => m.role === ROLES.COACH) || roleFilter === ROLES.COACH
              ? [{ value: ROLES.COACH, label: t("staff.roleCoach") }]
              : []),
          ]}
          onChange={(event) => setRoleFilter(event.target.value)}
        />

        <Select
          aria-label={t("staff.filterAllStatus")}
          value={statusFilter}
          options={[
            { value: "", label: t("staff.filterAllStatus") },
            { value: "true", label: t("staff.filterActive") },
            { value: "false", label: t("staff.filterInactive") },
          ]}
          onChange={(event) => setStatusFilter(event.target.value)}
        />
      </div>

      {staffQuery.isLoading ? (
        <div
          className={styles.skeletonList}
          aria-busy="true"
          aria-label={t("staff.loading")}
        >
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : staffQuery.isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("staff.loadError")}
          description={t("errors.request_failed")}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={() => staffQuery.refetch()}
            >
              {t("common.retry")}
            </Button>
          }
        />
      ) : staffList.length === 0 ? (
        <EmptyState
          icon={<UserCog size={24} aria-hidden="true" />}
          title={t("staff.emptyTitle")}
          description={t("staff.emptyDescription")}
          action={
            creatableRole ? (
              <Button
                variant="primary"
                size="md"
                icon={<UserPlus size={18} aria-hidden="true" />}
                onClick={() => setFormModal({ target: null })}
              >
                {t("staff.newStaff")}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className={styles.list}>
          {staffList.map((member) => {
            const canManage = canManageStaffMember(currentUser, member);
            const memberGyms = Array.isArray(member.gyms) ? member.gyms : [];
            const memberServices = Array.isArray(member.services)
              ? member.services
              : [];

            return (
              <Card
                key={member.id}
                padding="md"
                className={styles.staffCard}
                data-testid={`staff-card-${member.id}`}
              >
                <div className={styles.identityRow}>
                  <div className={styles.avatar} aria-hidden="true">
                    {getInitials(member.name)}
                  </div>

                  <div className={styles.identityInfo}>
                    <h2 className={styles.name}>{member.name}</h2>
                    {/* A superior's number is never sent by the server: show nothing. */}
                    {member.phone ? (
                      <a href={`tel:${member.phone}`} className={styles.phoneLink}>
                        <Phone size={14} aria-hidden="true" />
                        <span>{member.phone}</span>
                      </a>
                    ) : null}
                    <div className={styles.badgesRow}>
                      <span className={styles.roleBadge}>
                        {getRoleLabel(member.role)}
                      </span>
                      <StatusChip
                        size="sm"
                        status={member.is_active ? "active" : "closed"}
                        label={
                          member.is_active
                            ? t("staff.activeBadge")
                            : t("staff.inactiveBadge")
                        }
                      />
                      {member.is_locked ? (
                        <StatusChip
                          size="sm"
                          status="expired"
                          label={t("staff.lockedBadge")}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>

                {(memberGyms.length > 0 || hasServices(member.role)) ? (
                  <div className={styles.assignmentsRow}>
                    {memberGyms.map((gym) => (
                      <span key={`gym-${gym.id}`} className={styles.metaPill}>
                        {gym.name}
                      </span>
                    ))}

                    {hasServices(member.role) ? (
                      memberServices.length > 0 ? (
                        memberServices.map((svc) => (
                          <span key={`svc-${svc.id}`} className={styles.metaPill}>
                            {svc.name}
                          </span>
                        ))
                      ) : (
                        <span>{t("staff.noServicesAssigned")}</span>
                      )
                    ) : null}
                  </div>
                ) : null}

                {canManage ? (
                  <div className={styles.actionsRow}>
                    <Button
                      variant="ghost"
                      size="md"
                      icon={<Pencil size={16} aria-hidden="true" />}
                      onClick={() => setFormModal({ target: member })}
                    >
                      {t("staff.editAction")}
                    </Button>

                    <Button
                      variant="secondary"
                      size="md"
                      icon={<KeyRound size={16} aria-hidden="true" />}
                      onClick={() => setResetPinTarget(member)}
                    >
                      {t("staff.resetPinAction")}
                    </Button>

                    {member.is_locked ? (
                      <Button
                        variant="secondary"
                        size="md"
                        icon={<LockOpen size={16} aria-hidden="true" />}
                        onClick={() => handleUnlock(member)}
                      >
                        {t("staff.unlockAction")}
                      </Button>
                    ) : null}

                    {member.is_active ? (
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => setDeactivateTarget(member)}
                      >
                        {t("staff.deactivateAction")}
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => handleToggleActive(member, true)}
                      >
                        {t("staff.reactivateAction")}
                      </Button>
                    )}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      {formModal ? (
        <StaffFormModal
          key={formModal.target ? `edit-staff-${formModal.target.id}` : "new-staff"}
          open
          onClose={() => setFormModal(null)}
          target={formModal.target}
          creatableRole={creatableRole}
          creatableRoles={getCreatableStaffRoles(currentUser)}
          actorGyms={actorGyms}
          availableServices={activeServices}
          onSuccess={(message) =>
            addToast({ title: message, variant: "success" })
          }
        />
      ) : null}

      {resetPinTarget ? (
        <ResetPinModal
          key={`pin-${resetPinTarget.id}`}
          open
          onClose={() => setResetPinTarget(null)}
          target={resetPinTarget}
          onSuccess={(message) =>
            addToast({ title: message, variant: "success" })
          }
        />
      ) : null}

      {deactivateTarget ? (
        <Modal
          open
          onClose={() => setDeactivateTarget(null)}
          title={t("staff.deactivateConfirmTitle")}
          description={deactivateTarget.name}
          footer={
            <div className={styles.modalFooter}>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setDeactivateTarget(null)}
                disabled={updateStaffMutation.isPending}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={updateStaffMutation.isPending}
                onClick={() => handleToggleActive(deactivateTarget, false)}
              >
                {t("staff.deactivateAction")}
              </Button>
            </div>
          }
        >
          <p className={styles.mutedNote}>{t("staff.deactivateConfirmBody")}</p>
        </Modal>
      ) : null}
    </div>
  );
}
