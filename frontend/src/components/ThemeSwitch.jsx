import { Moon, Sun } from "lucide-react";
import { useState } from "react";

import { t } from "../i18n/index.js";
import { getTheme, setTheme } from "../theme/theme.js";
import styles from "./LanguageSwitch.module.css";

/** Moon in light mode, sun in dark mode: one tap switches, the phone remembers. */
export default function ThemeSwitch() {
  const [theme, setLocalTheme] = useState(getTheme);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={`${styles.switch} ${styles.iconOnly}`}
      aria-label={t(next === "dark" ? "common.themeDark" : "common.themeLight")}
      title={t(next === "dark" ? "common.themeDark" : "common.themeLight")}
      onClick={() => {
        setTheme(next);
        setLocalTheme(next);
      }}
    >
      {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
