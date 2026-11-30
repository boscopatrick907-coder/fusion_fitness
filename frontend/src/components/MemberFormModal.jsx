import { AlertCircle } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { ApiError } from "../api/client.js";
import { useRegisterMember, useUpdateMember } from "../api/members.js";
import { useSessionStore } from "../auth/sessionStore.js";
import { t, translateErrorCode } from "../i18n/index.js";
import Button from "./Button.jsx";
import Input from "./Input.jsx";
import styles from "./MemberFormModal.module.css";
import Modal from "./Modal.jsx";
import Select from "./Select.jsx";

function extractFirstError(value) {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : "";
  }
  if (typeof value === "string") {
    return value;
  }
  return "";
}

/**
 * Bottom-sheet dialog for duplicate-safe member registration (`create`) or editing (`edit`).
 * Preserves typed inputs when validation or 409 cross-gym conflicts occur.
 */
export default function MemberFormModal({
  open = false,
  onClose,
  mode = "create",
  member = null,
  onSuccess,
}) {
  const user = useSessionStore((state) => state.user);
  const gyms = Array.isArray(user?.gyms) ? user.gyms : [];
  const showGymSelector = mode === "create" && gyms.length > 1;
  const defaultGymId = gyms[0]?.id !== undefined ? String(gyms[0].id) : "";

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [gym, setGym] = useState(defaultGymId);
  const [fieldErrors, setFieldErrors] = useState({});
  const [bannerError, setBannerError] = useState("");

  const formId = useId();
  const registerMutation = useRegisterMember();
  const updateMutation = useUpdateMember(member?.id);
  const isPending = registerMutation.isPending || updateMutation.isPending;

  useEffect(() => {
    if (!open) {
      return;
    }

    if (mode === "edit" && member) {
      setName(member.name || "");
      setPhone(member.phone || "");
      setGym(member.gym !== undefined && member.gym !== null ? String(member.gym) : defaultGymId);
    } else {
      setName("");
      setPhone("");
      setGym(defaultGymId);
    }
    setFieldErrors({});
    setBannerError("");
  }, [open, mode, member, defaultGymId]);

  function clearFieldError(field) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  function validateForm() {
    const nextErrors = {};

    if (!name.trim()) {
      nextErrors.name = t("members.nameRequired");
    }
    if (!phone.trim()) {
      nextErrors.phone = t("members.phoneRequired");
    }
    if (showGymSelector && !gym) {
      nextErrors.gym = t("members.gymRequired");
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleMutationError(err) {
    if (!(err instanceof ApiError)) {
      setBannerError(t("errors.request_failed"));
      return;
    }

    if (err.code === "member_exists_in_other_gym") {
      setBannerError(t("errors.member_exists_in_other_gym"));
      return;
    }

    if (err.code === "validation_error") {
      const details = err.details && typeof err.details === "object" ? err.details : {};
      const nextFieldErrors = {};

      for (const field of ["name", "phone", "gym"]) {
        const message = extractFirstError(details[field]);
        if (message) {
          nextFieldErrors[field] = message;
        }
      }

      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors(nextFieldErrors);
        const nonField = extractFirstError(details.non_field_errors);
        if (nonField) {
          setBannerError(nonField);
        }
      } else {
        setBannerError(translateErrorCode(err.code, err.message));
      }
      return;
    }

    setBannerError(translateErrorCode(err.code, err.message));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBannerError("");

    if (!validateForm() || isPending) {
      return;
    }

    try {
      if (mode === "edit" && member) {
        const updated = await updateMutation.mutateAsync({
          name: name.trim(),
          phone: phone.trim(),
        });
        onSuccess?.({ member: updated, created: false });
        onClose?.();
      } else {
        const payload = {
          name: name.trim(),
          phone: phone.trim(),
        };
        if (showGymSelector && gym) {
          payload.gym = Number(gym);
        }
        const result = await registerMutation.mutateAsync(payload);
        onSuccess?.(result);
        onClose?.();
      }
    } catch (err) {
      handleMutationError(err);
    }
  }

  const title = mode === "edit" ? t("members.editTitle") : t("members.createTitle");
  const description =
    mode === "edit" ? t("members.editDescription") : t("members.createDescription");
  const submitLabel =
    mode === "edit" ? t("members.submitEdit") : t("members.submitCreate");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <div className={styles.footerRow}>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={isPending}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            loading={isPending}
          >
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

        <Input
          label={t("members.nameLabel")}
          placeholder={t("members.namePlaceholder")}
          type="text"
          autoComplete="name"
          required
          value={name}
          error={fieldErrors.name}
          onChange={(event) => {
            setName(event.target.value);
            clearFieldError("name");
          }}
        />

        <Input
          label={t("members.phoneLabel")}
          placeholder={t("members.phonePlaceholder")}
          helper={t("members.phoneHelper")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          value={phone}
          error={fieldErrors.phone}
          onChange={(event) => {
            setPhone(event.target.value);
            clearFieldError("phone");
          }}
        />

        {showGymSelector ? (
          <Select
            label={t("members.gymLabel")}
            placeholder={t("members.gymPlaceholder")}
            required
            value={gym}
            error={fieldErrors.gym}
            options={gyms.map((item) => ({
              value: String(item.id),
              label: item.name,
            }))}
            onChange={(event) => {
              setGym(event.target.value);
              clearFieldError("gym");
            }}
          />
        ) : null}
      </form>
    </Modal>
  );
}
