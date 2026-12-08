import { ChevronRight, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { useFollowUpCounts } from "../api/followUps.js";
import { t, tc } from "../i18n/index.js";
import styles from "./TillShortcut.module.css";

/**
 * "Relances" one tap from Membres: how many members whose subscription ends
 * this week or ended this month have not been contacted yet.
 */
export default function FollowUpsShortcut() {
  const counts = useFollowUpCounts();
  if (!counts.isSuccess) return null;
  const todo = (counts.data?.ending?.to_contact || 0) + (counts.data?.ended?.to_contact || 0);

  return (
    <Link to="/relances" className={`${styles.row} ${todo ? styles.open : ""}`.trim()}>
      <MessageCircle size={18} aria-hidden="true" />
      <span className={styles.label}>
        <strong>{t("followUps.shortcut")}</strong>
        {" · "}
        {todo ? tc("followUps.shortcutHint", todo) : t("followUps.shortcutHintNone")}
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </Link>
  );
}
