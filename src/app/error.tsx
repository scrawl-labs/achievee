"use client";
import { useEffect } from "react";
import { useI18n } from "@/components/I18n";

/** When a screen breaks: what happened in the person's language, and a way to try again or reload. Inside the root layout, so the app's language and theme apply. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="app-error" role="alert">
      <h1>{t("err.title")}</h1>
      <p>{t("err.body")}</p>
      <div>
        <button type="button" className="st-btn pri" onClick={() => retry()}>{t("common.retry")}</button>
        <button type="button" className="st-btn" onClick={() => window.location.reload()}>{t("err.reload")}</button>
      </div>
    </main>
  );
}
