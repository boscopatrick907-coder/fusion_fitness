import { MessageCircle, MessageCircleCheck, Pencil, Phone } from "lucide-react";
import { useEffect, useId, useState } from "react";

import {
  useFollowUpCounts,
  useFollowUps,
  useFollowUpTemplates,
  useRecordFollowUp,
  useUpdateFollowUpTemplates,
} from "../api/followUps.js";
import { canSendFollowUps, ROLES } from "../auth/roles.js";
import { useSessionStore } from "../auth/sessionStore.js";
import { Button, EmptyState, Modal, useToastStore } from "../components/index.js";
import { t, tc } from "../i18n/index.js";
import { fillTemplate, whatsappLink } from "../utils/followUpMessage.js";
import { formatDateDouala } from "../utils/format.js";
import styles from "./FollowUpsPage.module.css";

const GROUPS = ["ending", "ended", "lapsed"];

/** The message for a group: the main manager's text, or the default wording. */
function templateFor(group, templates) {
  if (group === "ending") return templates?.ending || t("followUps.defaultEnding");
  return templates?.ended || t("followUps.defaultEnded");
}

/** "Finit dans 4 j" / "Finit aujourd'hui" / "Fini il y a 6 j". */
function whenLabel(row) {
  const days = Number(row.days_left);
  const date = formatDateDouala(row.end_date);
  if (days === 0) return t("followUps.endsToday");
  if (days > 0) return tc("followUps.endsIn", days, { date });
  return tc("followUps.endedAgo", -days, { date });
}

function FollowUpRow({ row, canSend, onSend, sending }) {
  const done = Boolean(row.last_follow_up_at);
  return (
    <li className={styles.row}>
      <div className={styles.rowMain}>
        <span className={styles.name}>{row.member_name}</span>
        <span className={styles.meta}>
          {row.service_name} · {row.plan_name}
        </span>
        <span className={styles.when}>{whenLabel(row)}</span>
        {done ? (
          <span className={`${styles.badge} ${styles.badgeDone}`}>
            <MessageCircleCheck size={14} aria-hidden="true" />
            {t("followUps.doneBy", {
              date: formatDateDouala(row.last_follow_up_at),
              name: row.last_follow_up_by || "",
            })}
          </span>
        ) : (
          <span className={`${styles.badge} ${styles.badgeTodo}`}>{t("followUps.toContact")}</span>
        )}
      </div>
      {canSend ? (
        <div className={styles.actions}>
          <Button
            variant={done ? "secondary" : "ink"}
            size="md"
            onClick={() => onSend(row, "whatsapp")}
            disabled={sending}
            aria-label={t("followUps.whatsappAria", { name: row.member_name })}
            icon={<MessageCircle size={18} />}
          >
            {done ? t("followUps.again") : t("followUps.whatsapp")}
          </Button>
          <a
            className={styles.call}
            href={`tel:${row.member_phone}`}
            onClick={() => onSend(row, "call")}
            aria-label={t("followUps.callAria", { name: row.member_name })}
          >
            <Phone size={18} aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </li>
  );
}

function TemplatesModal({ open, onClose, templates, sample, gymName }) {
  const [ending, setEnding] = useState("");
  const [ended, setEnded] = useState("");
  const endingId = useId();
  const endedId = useId();
  const update = useUpdateFollowUpTemplates();
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (open) {
      setEnding(templates?.ending || t("followUps.defaultEnding"));
      setEnded(templates?.ended || t("followUps.defaultEnded"));
    }
  }, [open, templates]);

  // Saving the default wording unchanged stores "" so later wording updates apply.
  const save = () => {
    const body = {
      ending: ending.trim() === t("followUps.defaultEnding") ? "" : ending,
      ended: ended.trim() === t("followUps.defaultEnded") ? "" : ended,
    };
    update.mutate(body, {
      onSuccess: () => {
        addToast({ type: "success", message: t("followUps.templatesSaved") });
        onClose();
      },
      onError: (err) => addToast({ type: "error", message: err?.message || t("errors.request_failed") }),
    });
  };

  const field = (id, label, value, setValue, previewRow) => (
    <div className={styles.templateField}>
      <label htmlFor={id} className={styles.templateLabel}>{label}</label>
      <textarea
        id={id}
        className={styles.textarea}
        rows={5}
        maxLength={1000}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <p className={styles.preview} aria-live="polite">
        <span className={styles.previewLabel}>{t("followUps.preview")}</span>
        {fillTemplate(value, previewRow, gymName)}
      </p>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("followUps.templatesTitle")}
      description={t("followUps.templatesHint")}
      footer={
        <div className={styles.modalFooter}>
          <Button variant="secondary" size="md" onClick={onClose} disabled={update.isPending}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" size="md" onClick={save} loading={update.isPending}>
            {t("followUps.templatesSave")}
          </Button>
        </div>
      }
    >
      {field(endingId, t("followUps.templateEnding"), ending, setEnding, { ...sample, end_date: sample.future })}
      {field(endedId, t("followUps.templateEnded"), ended, setEnded, { ...sample, end_date: sample.past })}
      <Button
        variant="ghost"
        size="md"
        onClick={() => {
          setEnding(t("followUps.defaultEnding"));
          setEnded(t("followUps.defaultEnded"));
        }}
      >
        {t("followUps.templatesReset")}
      </Button>
    </Modal>
  );
}

/**
 * "Relances": members whose subscription ends soon or has ended, with a
 * WhatsApp button that opens the chat with the message ready. The app never
 * sends by itself: the person presses send in WhatsApp, and the app notes who
 * contacted whom, so nobody gets three messages from three colleagues.
 */
export default function FollowUpsPage() {
  const user = useSessionStore((state) => state.user);
  const canSend = canSendFollowUps(user);
  const isManager = user?.role === ROLES.MAIN_MANAGER;
  const [group, setGroup] = useState("ending");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const addToast = useToastStore((s) => s.addToast);

  const counts = useFollowUpCounts();
  const list = useFollowUps(group, page);
  const templates = useFollowUpTemplates();
  const record = useRecordFollowUp();
  const gymName = templates.data?.gym_name || user?.gyms?.[0]?.name || "";

  const rows = Array.isArray(list.data?.results) ? list.data.results : [];

  const send = (row, channel) => {
    if (channel === "whatsapp") {
      // Open WhatsApp first, inside the tap, so the phone does not block it.
      const text = fillTemplate(templateFor(group, templates.data), row, gymName);
      window.open(whatsappLink(row.member_phone, text), "_blank", "noopener");
    }
    record.mutate(
      { subscription: row.subscription, channel },
      {
        onSuccess: () => addToast({ type: "success", message: t("followUps.recorded", { name: row.member_name }) }),
        onError: () => addToast({ type: "error", message: t("followUps.recordFailed") }),
      }
    );
  };

  const sample = {
    member_name: rows[0]?.member_name || "Paul Mbarga",
    service_name: rows[0]?.service_name || "Musculation",
    plan_name: rows[0]?.plan_name || t("followUps.samplePlan"),
    future: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
    past: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10),
  };

  return (
    <section className={styles.page} aria-labelledby="follow-ups-title">
      <header>
        <div className={styles.head}>
          <h2 id="follow-ups-title" className={styles.title}>{t("followUps.title")}</h2>
          {isManager ? (
            <Button variant="secondary" size="md" onClick={() => setEditing(true)} icon={<Pencil size={16} />}>
              {t("followUps.editMessages")}
            </Button>
          ) : null}
        </div>
        <p className={styles.description}>
          {canSend ? t("followUps.description") : t("followUps.ownerDescription")}
        </p>
      </header>

      <div className={styles.tabs} role="group" aria-label={t("followUps.groupsLabel")}>
        {GROUPS.map((g) => {
          const todo = counts.data?.[g]?.to_contact;
          return (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              className={`${styles.tab} ${group === g ? styles.tabOn : ""}`.trim()}
              onClick={() => {
                setGroup(g);
                setPage(1);
              }}
            >
              <span>{t(`followUps.group_${g}`)}</span>
              {todo ? <span className={styles.tabCount} aria-label={tc("followUps.toContactCount", todo)}>{todo}</span> : null}
            </button>
          );
        })}
      </div>
      <p className={styles.groupHint}>{t(`followUps.groupHint_${group}`)}</p>

      {list.isLoading ? (
        <p className={styles.muted}>{t("common.loading")}</p>
      ) : list.isError ? (
        <div className={styles.error} role="alert">
          <span>{t("followUps.loadError")}</span>
          <Button variant="secondary" size="md" onClick={() => list.refetch()}>{t("common.retry")}</Button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<MessageCircleCheck size={22} />}
          title={t("followUps.emptyTitle")}
          description={t(`followUps.empty_${group}`)}
        />
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <FollowUpRow
              key={row.subscription}
              row={row}
              canSend={canSend}
              onSend={send}
              sending={record.isPending && record.variables?.subscription === row.subscription}
            />
          ))}
        </ul>
      )}

      {list.data && (list.data.previous || list.data.next) ? (
        <div className={styles.pager}>
          <Button variant="secondary" size="md" disabled={!list.data.previous} onClick={() => setPage((p) => p - 1)}>
            {t("members.previousPage")}
          </Button>
          <Button variant="secondary" size="md" disabled={!list.data.next} onClick={() => setPage((p) => p + 1)}>
            {t("members.nextPage")}
          </Button>
        </div>
      ) : null}

      {isManager ? (
        <TemplatesModal
          open={editing}
          onClose={() => setEditing(false)}
          templates={templates.data}
          sample={sample}
          gymName={gymName}
        />
      ) : null}
    </section>
  );
}
