import { Clock } from "lucide-react";

import { EmptyState } from "../components/index.js";
import { t } from "../i18n/index.js";

/**
 * Temporary placeholder screen for routes implemented in upcoming phases.
 */
export default function PlaceholderPage({ title }) {
  return (
    <EmptyState
      icon={<Clock size={26} aria-hidden="true" />}
      title={title || t("auth.comingSoonTitle")}
      description={
        title
          ? `${t("auth.comingSoonTitle")} — ${t("auth.comingSoonDescription")}`
          : t("auth.comingSoonDescription")
      }
    />
  );
}
