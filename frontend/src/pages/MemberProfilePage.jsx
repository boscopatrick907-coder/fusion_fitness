import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Pencil,
  Phone,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useMember, useRegenerateMemberQr } from "../api/members.js";
import { canWriteMembers } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import MemberFormModal from "../components/MemberFormModal.jsx";
import {
  Button,
  Card,
  EmptyState,
  Modal,
  useToastStore,
} from "../components/index.js";
import { t, translateErrorCode } from "../i18n/index.js";
import { formatDateDouala, getInitials } from "../utils/format.js";
import styles from "./MemberProfilePage.module.css";

export default function MemberProfilePage() {
  const { id } = useParams();
  const user = useSessionStore((state) => state.user);
  const canWrite = canWriteMembers(user);
  const addToast = useToastStore((state) => state.addToast);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isRegenerateOpen, setIsRegenerateOpen] = useState(false);

  const { data: member, isLoading, isError, error, refetch } = useMember(id);
  const regenerateQrMutation = useRegenerateMemberQr(id);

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

          <Card tinted padding="lg" className={styles.qrCard}>
            <div className={styles.sectionHeader}>
              <QrCode size={18} aria-hidden="true" />
              <h2 className={styles.sectionTitle}>
                {t("members.qrSectionTitle")}
              </h2>
            </div>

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
          </Card>

          <Card padding="md" className={styles.placeholderCard}>
            <div className={styles.placeholderHeader}>
              <CreditCard size={18} aria-hidden="true" />
              <h2 className={styles.sectionTitle}>
                {t("members.subscriptionsSectionTitle")}
              </h2>
            </div>
            <p className={styles.placeholderText}>
              {t("members.subscriptionsPlaceholder")}
            </p>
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
        </>
      ) : null}
    </div>
  );
}
