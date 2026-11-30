import { CheckCircle2, Dumbbell, Plus, QrCode, Sparkles } from "lucide-react";
import { useState } from "react";

import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  OfflineBanner,
  RingProgress,
  Select,
  StatusChip,
  useToastStore,
} from "../components/index.js";
import { t } from "../i18n/index.js";
import { formatDateTimeDouala, formatFCFA } from "../utils/format.js";
import styles from "./DesignSystemPage.module.css";

const SWATCHES = [
  { name: "Primary", color: "var(--primary)" },
  { name: "Primary Soft", color: "var(--primary-soft)" },
  { name: "Text Plum", color: "var(--text)" },
  { name: "Tinted Surface", color: "var(--surface-tinted)" },
  { name: "Gold Accent", color: "var(--gold)" },
  { name: "Background", color: "var(--bg)" },
];

const STATUSES = [
  "active",
  "expiring_soon",
  "expired",
  "frozen",
  "cancelled",
  "open",
  "closed",
];

const SERVICE_OPTIONS = [
  { value: "weight_room", label: "Weight Room" },
  { value: "fitness", label: "Fitness Room" },
  { value: "boxing", label: "Boxing" },
  { value: "judo", label: "Judo" },
];

/**
 * Interactive Phase 2 Design System preview page.
 * Validates mobile 390px layout, worst-case strings, FCFA/Douala formatters, and overlays.
 */
export default function DesignSystemPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [offlinePreview, setOfflinePreview] = useState(false);
  const [phone, setPhone] = useState("690 12 34 56");
  const [amount, setAmount] = useState("15000");
  const [service, setService] = useState("weight_room");
  const addToast = useToastStore((state) => state.addToast);

  return (
    <div className={styles.page}>
      <p className={styles.intro}>{t("designSystem.pageSubtitle")}</p>

      {/* Palette & Typography */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.paletteTitle")}</h2>
        <Card>
          <div className={styles.swatchGrid}>
            {SWATCHES.map((swatch) => (
              <div key={swatch.name} className={styles.swatch}>
                <div
                  className={styles.swatchColor}
                  style={{ backgroundColor: swatch.color }}
                  aria-hidden="true"
                />
                <span className={styles.swatchName}>{swatch.name}</span>
              </div>
            ))}
          </div>
          <p className={styles.displaySample}>{formatFCFA(12500000)}</p>
        </Card>
      </section>

      {/* Buttons */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.buttonsTitle")}</h2>
        <Card className={styles.stack}>
          <div className={styles.row}>
            <Button variant="primary" loading={isLoading} icon={<Plus size={18} />}>
              Primary
            </Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </div>

          <Button
            variant="secondary"
            size="lg"
            fullWidth
            onClick={() => setIsLoading((prev) => !prev)}
          >
            {t("designSystem.toggleLoadingBtn", { state: isLoading ? "ON" : "OFF" })}
          </Button>
        </Card>
      </section>

      {/* Status Chips */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.chipsTitle")}</h2>
        <Card>
          <div className={styles.row}>
            {STATUSES.map((status) => (
              <StatusChip key={status} status={status} />
            ))}
          </div>
        </Card>
      </section>

      {/* Ring Progress */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.ringsTitle")}</h2>
        <Card>
          <div className={styles.ringsRow}>
            <RingProgress value={24} max={30} label="24d" sublabel="Left" tone="active" />
            <RingProgress value={5} max={30} label="5d" sublabel="Soon" tone="expiring" />
            <RingProgress value={0} max={30} label="0d" sublabel="Expired" tone="expired" />
            <RingProgress value={82} max={100} label="82%" sublabel="Goal" tone="gold" />
          </div>
        </Card>
      </section>

      {/* Cards & Worst-case Data */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.cardsTitle")}</h2>
        <Card tinted>
          <div className={styles.worstCaseHeader}>
            <div>
              <p className={styles.worstCaseName}>{t("designSystem.worstCaseMemberName")}</p>
              <p className={styles.worstCaseMeta}>{t("designSystem.worstCasePlan")}</p>
            </div>
            <StatusChip status="expiring_soon" size="sm" />
          </div>
          <p className={styles.bigAmount}>{formatFCFA(12500000)}</p>
          <p className={styles.timestamp}>
            {formatDateTimeDouala("2026-11-30T14:30:00Z")} (Africa/Douala)
          </p>
        </Card>
      </section>

      {/* Inputs & Selects */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.inputsTitle")}</h2>
        <Card className={styles.stack}>
          <Input
            label={t("designSystem.phoneLabel")}
            type="tel"
            inputMode="tel"
            prefix="+237"
            placeholder={t("designSystem.phonePlaceholder")}
            helper={t("designSystem.phoneHelper")}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />

          <Input
            label={t("designSystem.amountLabel")}
            type="text"
            inputMode="numeric"
            suffix={t("common.fcfa")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={/^\d+$/.test(amount.trim()) ? "" : t("designSystem.amountError")}
          />

          <Select
            label={t("designSystem.serviceLabel")}
            placeholder={t("designSystem.servicePlaceholder")}
            options={SERVICE_OPTIONS}
            value={service}
            onChange={(e) => setService(e.target.value)}
            required
          />
        </Card>
      </section>

      {/* Overlays & Offline Banner Preview */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.overlaysTitle")}</h2>
        <Card className={styles.stack}>
          <Button variant="primary" fullWidth onClick={() => setModalOpen(true)}>
            {t("designSystem.openModalBtn")}
          </Button>

          <div className={styles.row}>
            <Button
              variant="secondary"
              onClick={() =>
                addToast({
                  variant: "success",
                  title: "Payment recorded",
                  message: formatFCFA(15000),
                })
              }
            >
              {t("designSystem.triggerSuccessToast")}
            </Button>

            <Button
              variant="ghost"
              onClick={() =>
                addToast({
                  variant: "warning",
                  title: "Subscription expiring",
                  message: "5 days remaining",
                })
              }
            >
              {t("designSystem.triggerWarningToast")}
            </Button>

            <Button
              variant="danger"
              onClick={() =>
                addToast({
                  variant: "error",
                  title: "Sync attention",
                  message: t("errors.member_exists_in_other_gym"),
                })
              }
            >
              {t("designSystem.triggerErrorToast")}
            </Button>

            <Button
              variant="ghost"
              onClick={() =>
                addToast({
                  variant: "info",
                  title: "Cache refreshed",
                  message: formatDateTimeDouala("2026-11-30T10:15:00Z"),
                })
              }
            >
              {t("designSystem.triggerInfoToast")}
            </Button>
          </div>

          <Button
            variant="ghost"
            fullWidth
            onClick={() => setOfflinePreview((prev) => !prev)}
          >
            {t("designSystem.toggleOfflineBtn", { state: offlinePreview ? "ON" : "OFF" })}
          </Button>

          {offlinePreview ? (
            <OfflineBanner
              isOnline={false}
              pendingCount={3}
              onSyncNow={() =>
                addToast({ variant: "info", message: "Queued check-ins synced." })
              }
            />
          ) : null}
        </Card>
      </section>

      {/* Empty State */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{t("designSystem.emptyTitle")}</h2>
        <EmptyState
          icon={<Dumbbell size={26} strokeWidth={2.2} />}
          title={t("designSystem.emptyStateTitle")}
          description={t("designSystem.emptyStateDescription")}
          action={
            <Button
              icon={<QrCode size={18} />}
              onClick={() =>
                addToast({
                  variant: "success",
                  message: "Ready to scan member pass.",
                })
              }
            >
              {t("designSystem.emptyStateAction")}
            </Button>
          }
        />
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("designSystem.modalTitle")}
        description={t("designSystem.modalDescription")}
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              icon={<CheckCircle2 size={18} />}
              onClick={() => {
                setModalOpen(false);
                addToast({
                  variant: "success",
                  title: "Confirmed",
                  message: `${formatFCFA(amount)} · ${service}`,
                });
              }}
            >
              {t("designSystem.modalConfirm")}
            </Button>
          </>
        }
      >
        <div className={styles.stack}>
          <p className={styles.modalCopy}>{t("designSystem.modalBodyText")}</p>
          <Card tinted padding="sm">
            <div className={styles.row}>
              <Sparkles size={18} color="var(--primary)" aria-hidden="true" />
              <strong>{formatFCFA(amount)}</strong>
            </div>
          </Card>
        </div>
      </Modal>
    </div>
  );
}
