"use client";
import { Button, Field } from "@achievee/ui";
import { useState } from "react";
import type { Provider, WorkItem } from "@/lib/integrations/types";
import type { Key } from "@/lib/i18n";
import { addDays } from "@/lib/dates";
import { browserTz, todayStr } from "@/lib/clientTime";
import { useI18n } from "./I18n";
import { forget, useApi } from "./useApi";
import GoogleConnectCard from "./GoogleConnectCard";
import { googleStatusOf, type GoogleReturn } from "@/lib/googleStatus";
import { GithubMark, JiraMark, NotionMark } from "./WorkList";

// GET /api/integrations also carries a { provider: "google", status } entry; only tool entries have a label.
type Connected = ({ provider: Provider; label: string } | { provider: "google"; status: string })[];
const GITHUB_TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";
const JIRA_TOKEN_URL = "https://id.atlassian.com/manage-profile/security/api-tokens";
const NOTION_TOKEN_URL = "https://www.notion.so/profile/integrations";

/** Browse and connect tools. Google Calendar / Tasks connect through Google's consent screen (read-only, optional); work tools are optional and use personal tokens. */
export default function IntegrationsView({ googleReturn = null }: { googleReturn?: GoogleReturn | null }) {
  const { t } = useI18n();
  const { data, reload } = useApi<Connected>("/api/integrations");
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<Provider | null>(null);
  const [open, setOpen] = useState<Provider | null>(null);
  const [f, setF] = useState({ ghToken: "", site: "", email: "", jiraToken: "", slackToken: "", notionToken: "" });
  const today = todayStr();
  const work = useApi<{ items: WorkItem[]; errors: string[]; connected: string[] }>(
    data && data.some((c) => c.provider !== "google") ? `/api/work?from=${addDays(today, -29)}&to=${addDays(today, 1)}&tz=${encodeURIComponent(browserTz())}` : null).data;
  const by = (p: Provider) => (data ?? []).find((c): c is { provider: Provider; label: string } => c.provider === p);

  const connect = async (provider: Provider, body: Record<string, string>) => {
    setBusy(provider); setError(null);
    const r = await fetch("/api/integrations", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, ...body }) });
    setBusy(null);
    if (!r.ok) return setError(provider);
    setF({ ghToken: "", site: "", email: "", jiraToken: "", slackToken: "", notionToken: "" }); // never keep a token in the page after it is saved
    setOpen(null);
    forget("/api/work"); // what the calendar / weekly review show depends on what is connected
    reload();
  };
  const disconnect = async (provider: Provider) => { await fetch(`/api/integrations?provider=${provider}`, { method: "DELETE" }); forget("/api/work"); reload(); };

  const tile = (icon: React.ReactNode) => <span className="inttile">{icon}</span>;

  const tool = (provider: Provider, icon: React.ReactNode, name: string, desc: Key, link: string, form: React.ReactNode, submit: () => void, ready: boolean) => {
    const c = by(provider);
    const n = work && !work.errors.includes(provider) ? work.items.filter((w) => w.source === provider).reduce((s, w) => s + (w.count ?? 1), 0) : null;
    return (
      <div className="intslot" key={provider}>
        <div className="intcard">
          {tile(icon)}
          <div className="intbody">
            <b>{name}</b>
            {c
              ? <><span className="intacct">{c.label}</span><small className="intok"><i />{t("int.connected")}</small></>
              : <small className="muted">{t(desc)}</small>}
          </div>
          {c
            ? <Button variant="quiet" type="submit" onClick={() => disconnect(provider)}>{t("int.disconnect")}</Button>
            : <Button type="submit" aria-expanded={open === provider} onClick={() => setOpen(open === provider ? null : provider)}>{open === provider ? t("common.cancel") : t("int.connect")}</Button>}
        </div>
        {c && work && (
          <div className="intstate">
            {work.errors.includes(provider)
              ? <p className="error">{t("int.fetchFail", { name })}</p>
              : <>
                  <p className="muted">{t("int.recent", { n: n ?? 0 })}</p>
                  {n === 0 && <p className="muted">{t(provider === "jira" ? "int.noneHintJira" : provider === "slack" ? "int.noneHintSlack" : provider === "notion" ? "int.noneHintNotion" : "int.noneHint")}</p>}
                </>}
          </div>
        )}
        {!c && open === provider && (
          <form className="intform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
            <p className="muted"><a href={link} target="_blank" rel="noreferrer">{t("int.createToken")}</a></p>
            {form}
            {error === provider && <p className="error">{t("int.invalid")}</p>}
            <Button variant="primary" type="submit" disabled={!ready || busy === provider}>{busy === provider ? "…" : t("int.connect")}</Button>
          </form>
        )}
      </div>
    );
  };

  const soon = (mono: string, name: string, desc: Key) => (
    <div className="intcard soon" key={name}>
      {tile(<b className="mono">{mono}</b>)}
      <div className="intbody"><b>{name}</b><small className="muted">{t(desc)}</small></div>
      <span className="tag">{t("int.soon")}</span>
    </div>
  );

  return (
    <div className="integrations">
      <p className="muted">{t("int.intro")}</p>

      <h3 className="intsec">{t("gc.sec")}</h3>
      <div className="intgrid">
        <GoogleConnectCard status={googleStatusOf(data)} notice={googleReturn} />
      </div>

      <h3 className="intsec">{t("int.secDev")}</h3>
      <div className="intgrid">
        {tool("github", <GithubMark size={22} />, "GitHub", "int.ghDesc", GITHUB_TOKEN_URL,
          <Field type="password" placeholder={t("int.token")} value={f.ghToken} onChange={(e) => setF({ ...f, ghToken: e.target.value })} aria-label={t("int.token")} />,
          () => connect("github", { token: f.ghToken }), f.ghToken.trim().length > 0)}
        {tool("jira", <JiraMark size={22} />, "Jira", "int.jiraDesc", JIRA_TOKEN_URL,
          <>
            <Field placeholder={t("int.site")} value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} aria-label={t("int.site")} />
            <Field type="email" placeholder={t("int.email")} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} aria-label={t("int.email")} />
            <Field type="password" placeholder={t("int.token")} value={f.jiraToken} onChange={(e) => setF({ ...f, jiraToken: e.target.value })} aria-label={t("int.token")} />
          </>,
          () => connect("jira", { site: f.site, email: f.email, token: f.jiraToken }), f.site.trim() !== "" && f.email.trim() !== "" && f.jiraToken.trim() !== "")}
        {tool("notion", <NotionMark size={22} />, "Notion", "int.notionDesc", NOTION_TOKEN_URL,
          <Field type="password" placeholder={t("int.token")} value={f.notionToken} onChange={(e) => setF({ ...f, notionToken: e.target.value })} aria-label={t("int.token")} />,
          () => connect("notion", { token: f.notionToken }), f.notionToken.trim().length > 0)}
      </div>

      <h3 className="intsec">{t("int.secSoon")}</h3>
      <div className="intgrid">
        {soon("S", "Slack", "int.slackDesc")}
        {soon("C", "Claude", "int.claudeDesc")}
      </div>

    </div>
  );
}
