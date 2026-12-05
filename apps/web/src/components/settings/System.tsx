"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { BrandMark } from "../BrandMark";
import { ChainSettingsCard } from "./Chain";
import { Card, CardTitle, Spinner, btnClass } from "../ui";

interface Latest {
  channel: string;
  version: string | null;
  commit: string | null;
  state: "update" | "older" | "current" | "unknown";
  ahead_by: number;
  behind_by: number;
  url: string | null;
  checked_at: number;
  error: string | null;
}
interface Status {
  version: string;
  commit: string | null;
  repo: string;
  channel: "nightly" | "beta" | "stable";
  channels: string[];
  auto_check: boolean;
  latest: Latest | null;
  installer: { present: boolean; can_update: boolean; why: string | null };
  requested: boolean;
  progress: { state: "running" | "done" | "failed" | "expired"; requested_at?: number; started_at?: number; finished_at?: number; from?: string; to?: string; error?: string } | null;
  log: string[];
}

const CHANNEL_INFO: Record<string, string> = {
  stable: "Releases only. Least change.",
  beta: "Pre-releases and releases. The default.",
  nightly: "Every change as it's merged to main.",
};

const short = (c?: string | null) => (c ? c.slice(0, 7) : "—");
const ago = (ts?: number) => {
  if (!ts) return "";
  const d = Math.floor(Date.now() / 1000) - ts;
  return d < 90 ? "just now" : d < 3600 ? `${Math.round(d / 60)} min ago` : d < 86400 ? `${Math.round(d / 3600)} h ago` : `${Math.round(d / 86400)} d ago`;
};

export function SystemSettings() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const poll = useRef<number | undefined>(undefined);

  const load = useCallback(
    () =>
      call<Status>("/updates/")
        .then(setS)
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
    return () => clearInterval(poll.current);
  }, [load]);

  // While an update is asked for or running, follow it.
  const live = !!s && (s.requested || s.progress?.state === "running");
  useEffect(() => {
    clearInterval(poll.current);
    if (live) poll.current = window.setInterval(load, 3000);
    return () => clearInterval(poll.current);
  }, [live, load]);

  const act = async (what: string, path: string, init: { method?: string; body?: unknown }) => {
    setBusy(what);
    setError(null);
    try {
      setS(await call<Status>(path, init));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const l = s?.latest;
  const headline = !l
    ? "Not checked yet"
    : l.error
      ? "Couldn't check"
      : l.state === "update"
        ? `${l.version ?? short(l.commit)} is available`
        : l.state === "older"
          ? `${l.version ?? short(l.commit)} is older than this`
          : l.state === "current"
            ? "You're up to date"
            : "Couldn't compare";
  const canInstall = !!s && s.installer.can_update && !!l && (l.state === "update" || l.state === "older") && !live;

  return (
    <div className="flex flex-col gap-[18px]">
      <ChainSettingsCard />
      <Card>
        <CardTitle
          action={
            <button type="button" onClick={() => act("check", "/updates/check", { body: {} })} disabled={!!busy} className={btnClass()}>
              {busy === "check" && <Spinner />}
              Check now
            </button>
          }
        >
          Updates
        </CardTitle>
        <div className="flex flex-wrap items-center gap-5">
          <span className="grid h-16 w-16 flex-none place-items-center rounded-2xl border border-line bg-well">
            <BrandMark size={40} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="cap text-[10px] text-subtle">This version</div>
            <div className="tnum mt-1 text-[22px] tracking-[-0.02em]">
              {s?.version ?? "…"} <span className="text-sm text-subtle">· {s?.commit ? short(s.commit) : "local build"}</span>
            </div>
          </div>
          <div className="min-w-[220px] flex-1">
            <div className="cap text-[10px] text-subtle">On the {s?.channel ?? "…"} channel</div>
            <div className={`mt-1 text-[17px] font-semibold ${l?.state === "update" ? "text-btc" : l?.state === "current" ? "text-ok" : ""}`}>{headline}</div>
            <div className="mt-0.5 text-xs text-subtle">
              {l?.error ?? (l ? `Checked ${ago(l.checked_at)}${l.ahead_by ? ` · ${l.ahead_by} new change${l.ahead_by === 1 ? "" : "s"}` : ""}` : s?.auto_check ? "Checks GitHub every few hours." : "Automatic checks are off.")}
              {l?.url && !l.error && (
                <>
                  {" · "}
                  <a href={l.url} target="_blank" rel="noreferrer" className="text-btc hover:text-[#ffb357]">
                    What&apos;s new
                  </a>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <button
            type="button"
            onClick={() => act("install", "/updates/install", { body: {} })}
            disabled={!canInstall || !!busy}
            className={btnClass(canInstall ? "btc" : "secondary", canInstall ? "" : "opacity-50")}
          >
            {(busy === "install" || live) && <Spinner />}
            {live ? "Updating…" : l?.state === "older" ? "Go back to this version" : "Update now"}
          </button>
          <span className="text-xs text-subtle">
            {s && !s.installer.can_update ? s.installer.why : "Backs up the database, installs, and restarts. Takes a few minutes."}
          </span>
        </div>
        {error && <p role="alert" className="mt-4 rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">{error}</p>}

        {(s?.progress || (s?.log.length ?? 0) > 0) && (
          <div className="mt-5 rounded-xl border border-line bg-well p-4">
            {s?.progress && (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
                <span
                  className={`cap rounded-full border px-2 py-0.5 text-[9px] ${
                    s.progress.state === "done" ? "border-ok-line text-ok" : s.progress.state === "running" ? "border-btc-line text-btc" : "border-[#5c2a20] text-danger"
                  }`}
                >
                  {s.progress.state}
                </span>
                <span className="tnum text-muted">
                  {short(s.progress.from)} → {short(s.progress.to)} · {ago(s.progress.finished_at ?? s.progress.started_at ?? s.progress.requested_at)}
                </span>
                {s.progress.error && <span className="text-danger">{s.progress.error}</span>}
              </div>
            )}
            {s && s.log.length > 0 && (
              <pre className="tnum max-h-60 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-muted" aria-live="polite">
                {s.log.join("\n")}
              </pre>
            )}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Release channel</CardTitle>
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Release channel">
          {(s?.channels ?? ["stable", "beta", "nightly"]).map((c) => {
            const on = s?.channel === c;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={!!busy || on}
                onClick={() => act("channel", "/updates/channel", { method: "PUT", body: { channel: c } })}
                className={`flex flex-col gap-1 rounded-[14px] border p-4 text-left transition-all duration-300 ${
                  on ? "border-btc bg-[#17130d] shadow-[0_0_0_4px_rgba(247,147,26,0.12)]" : "border-line bg-well hover:border-[#2a2a31]"
                }`}
              >
                <span className="flex items-center justify-between">
                  <span className="text-sm font-bold uppercase tracking-[0.04em]">{c}</span>
                  {busy === "channel" && !on ? null : on && <span className="text-xs text-btc">✓</span>}
                </span>
                <span className="text-xs text-subtle">{CHANNEL_INFO[c]}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-subtle">
          Moving to a channel that&apos;s behind this one installs its older version, after backing up the database. Updates come from{" "}
          <a href={`https://github.com/${s?.repo ?? ""}`} target="_blank" rel="noreferrer" className="text-btc hover:text-[#ffb357]">
            github.com/{s?.repo ?? "…"}
          </a>
          .
        </p>
      </Card>
    </div>
  );
}
