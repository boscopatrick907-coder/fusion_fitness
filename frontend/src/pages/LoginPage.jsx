import { useMutation } from "@tanstack/react-query";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { loginApi, wakeServerApi } from "../api/auth.js";
import { ApiError } from "../api/client.js";
import { getSafeRedirectTarget, isStaffUser } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import {
  Button,
  Card,
  Input,
  OfflineBanner,
  ToastContainer,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import { formatDateTimeDouala } from "../utils/format.js";
import BrandMark from "../components/BrandMark.jsx";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import styles from "./LoginPage.module.css";

const PIN_PATTERN = /^\d{4,6}$/;
const ORG_ID_PATTERN = /^\d+$/;

export default function LoginPage() {
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [organization, setOrganization] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [showOrganization, setShowOrganization] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");

  const orgInputRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  const setSession = useSessionStore((state) => state.setSession);
  const addToast = useToastStore((state) => state.addToast);

  useEffect(() => {
    if (showOrganization) {
      orgInputRef.current?.focus();
    }
  }, [showOrganization]);

  const loginMutation = useMutation({
    mutationFn: loginApi,
    onSuccess: (data) => {
      if (!isStaffUser(data.user)) {
        setPin("");
        setFormError(translateErrorCode("forbidden_role"));
        return;
      }

      setFormError("");
      setFieldErrors({});
      setSession(data.token, data.user, data.expires_at ?? null);
      wakeServerApi();
      const userName = data.user?.name?.trim();
      addToast({
        title: userName ? t("auth.welcome", { name: userName }) : t("auth.loginTitle"),
        variant: "success",
      });
      navigate(getSafeRedirectTarget(location, data.user), { replace: true });
    },
    onError: (err) => {
      if (!(err instanceof ApiError)) {
        setFormError(t("auth.offlineLoginError"));
        return;
      }

      if (err.code === "account_locked") {
        const lockedUntil = err.details?.locked_until;
        if (lockedUntil) {
          setFormError(
            t("auth.lockedUntil", { time: formatDateTimeDouala(lockedUntil) })
          );
        } else {
          setFormError(translateErrorCode(err.code, err.message));
        }
        return;
      }

      if (err.code === "organization_required") {
        setShowOrganization(true);
        setFormError(translateErrorCode(err.code, err.message));
        return;
      }

      if (err.code === "invalid_credentials") {
        setPin("");
      }

      setFormError(translateErrorCode(err.code, err.message));
    },
  });

  function validateFields() {
    const nextErrors = {};

    if (!phone.trim()) {
      nextErrors.phone = t("auth.phoneRequired");
    }

    if (!PIN_PATTERN.test(pin)) {
      nextErrors.pin = t("auth.pinValidationError");
    }

    if (showOrganization && !ORG_ID_PATTERN.test(organization.trim())) {
      nextErrors.organization = t("auth.organizationRequired");
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleSubmit(event) {
    event.preventDefault();
    setFormError("");

    if (!validateFields()) {
      return;
    }

    loginMutation.mutate({
      phone,
      pin,
      organization: showOrganization ? organization : undefined,
    });
  }

  return (
    <div className={styles.page}>
      <div className={styles.bannerSticky}>
        <OfflineBanner />
      </div>

      <div className={styles.languageRow}>
        <ThemeSwitch />
        <LanguageSwitch />
      </div>

      <main className={styles.main}>
        <Card padding="lg" className={styles.card}>
          <header className={styles.header}>
            <div className={styles.brandRow}>
              <BrandMark size={52} tile title={t("common.appName")} />
              <span className={styles.brandName}>{t("common.appName")}</span>
            </div>
            <h1 className={styles.title}>{t("auth.loginTitle")}</h1>
            <p className={styles.subtitle}>{t("auth.loginSubtitle")}</p>
          </header>

          {formError ? (
            <div className={styles.alert} role="alert">
              <AlertCircle
                size={18}
                className={styles.alertIcon}
                aria-hidden="true"
              />
              <span>{formError}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className={styles.form}>
            <Input
              label={t("auth.phoneLabel")}
              placeholder={t("auth.phonePlaceholder")}
              helper={t("auth.phoneHelper")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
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

            <Input
              label={t("auth.pinLabel")}
              helper={t("auth.pinHelper")}
              type={showPin ? "text" : "password"}
              inputMode="numeric"
              maxLength={6}
              autoComplete="current-password"
              required
              value={pin}
              error={fieldErrors.pin}
              onChange={(event) => {
                setPin(event.target.value);
                if (fieldErrors.pin) {
                  setFieldErrors((prev) => ({ ...prev, pin: undefined }));
                }
              }}
              suffix={
                <button
                  type="button"
                  className={styles.pinToggle}
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? t("auth.hidePin") : t("auth.showPin")}
                  aria-pressed={showPin}
                >
                  {showPin ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              }
            />

            {showOrganization ? (
              <Input
                ref={orgInputRef}
                label={t("auth.organizationLabel")}
                helper={t("auth.organizationHelper")}
                type="text"
                inputMode="numeric"
                required
                value={organization}
                error={fieldErrors.organization}
                onChange={(event) => {
                  setOrganization(event.target.value);
                  if (fieldErrors.organization) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      organization: undefined,
                    }));
                  }
                }}
              />
            ) : null}

            <div className={styles.submitWrap}>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={loginMutation.isPending}
              >
                {loginMutation.isPending
                  ? t("auth.signingIn")
                  : t("auth.submit")}
              </Button>
            </div>
          </form>
        </Card>
      </main>

      <ToastContainer />
    </div>
  );
}
