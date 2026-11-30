import { Home, Palette } from "lucide-react";
import { Route, Routes } from "react-router-dom";

import { AppShell } from "./components/index.js";
import { t } from "./i18n/index.js";
import DesignSystemPage from "./pages/DesignSystemPage.jsx";

export default function App() {
  const navItems = [
    {
      to: "/",
      end: true,
      label: t("nav.home"),
      icon: <Home size={20} strokeWidth={2.2} aria-hidden="true" />,
    },
    {
      to: "/design-system",
      label: t("nav.designSystem"),
      icon: <Palette size={20} strokeWidth={2.2} aria-hidden="true" />,
    },
  ];

  return (
    <AppShell
      title={t("common.appName")}
      subtitle={t("common.subtitle")}
      navItems={navItems}
    >
      <Routes>
        <Route path="/" element={<DesignSystemPage />} />
        <Route path="/design-system" element={<DesignSystemPage />} />
        <Route path="*" element={<DesignSystemPage />} />
      </Routes>
    </AppShell>
  );
}
