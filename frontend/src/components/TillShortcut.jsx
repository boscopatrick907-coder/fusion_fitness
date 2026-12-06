import { ChevronRight, Store } from "lucide-react";
import { Link } from "react-router-dom";

import { useServices } from "../api/catalog.js";
import { useDailySales } from "../api/sales.js";
import { t } from "../i18n/index.js";
import { getTodayIsoDouala } from "../utils/format.js";
import styles from "./TillShortcut.module.css";

function asList(data) {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}

/**
 * The daily till (cafeteria, car wash) one tap from Accueil: says which tills
 * are still open today and opens the till screen. Hidden when there are none.
 */
export default function TillShortcut() {
  const today = getTodayIsoDouala();
  const servicesQuery = useServices({ type: "daily_sales", active: true });
  const salesQuery = useDailySales({ date: today });
  const tills = asList(servicesQuery.data).filter((svc) => svc.type === "daily_sales");
  if (!tills.length || !salesQuery.isSuccess) return null;

  const closedIds = new Set(
    asList(salesQuery.data).filter((s) => s.status === "closed").map((s) => String(s.service))
  );
  const open = tills.filter((svc) => !closedIds.has(String(svc.id)));

  return (
    <Link to="/sales" className={`${styles.row} ${open.length ? styles.open : ""}`.trim()}>
      <Store size={18} aria-hidden="true" />
      <span className={styles.label}>
        {open.length
          ? t("till.toClose", { names: open.map((svc) => svc.name).join(", ") })
          : t("till.allClosed")}
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </Link>
  );
}
