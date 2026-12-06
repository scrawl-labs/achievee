"use client";
import { Select } from "@achievee/ui";
import { useEffect, useState } from "react";
import { useI18n } from "./I18n";

export const THEME_KEY = "achievee:theme";
type Mode = "system" | "light" | "dark";
const BAR = { dark: "#000000", light: "#ffffff" }; // the page background, so the status bar and the page are one colour

/** Point the status bar colour at the chosen mode: both theme-color tags take it, or each goes back to its own scheme. */
function paintBar(m: Mode) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((el) => {
    el.content = m === "system" ? (el.media.includes("dark") ? BAR.dark : BAR.light) : BAR[m];
  });
}

/** Screen mode: follow the system, or force light / dark. Applied as <html data-theme>; layout.tsx sets it before first paint. */
export default function ThemeSelect({ size = "sm", className = "lang" }: { size?: "md" | "sm"; className?: string } = {}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === "light" || v === "dark") setMode(v);
    } catch {}
  }, []);
  const change = (m: Mode) => {
    setMode(m);
    try { m === "system" ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, m); } catch {}
    m === "system" ? document.documentElement.removeAttribute("data-theme") : document.documentElement.setAttribute("data-theme", m);
    paintBar(m);
  };
  return (
    <Select size={size} className={className} value={mode} aria-label={t("theme.label")} onChange={(e) => change(e.target.value as Mode)}>
      <option value="system">{t("theme.system")}</option>
      <option value="light">{t("theme.light")}</option>
      <option value="dark">{t("theme.dark")}</option>
    </Select>
  );
}
