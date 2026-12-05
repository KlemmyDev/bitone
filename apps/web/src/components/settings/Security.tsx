"use client";

import { useCallback, useEffect, useState } from "react";
import { call, type SessionInfo } from "@/lib/client";
import { addPasskey, guessDeviceName, passkeyError, passkeysAvailable } from "@/lib/passkeys";
import { PasskeyIcon } from "../auth/LoginForm";
import { Field, FormError, fieldCls } from "../auth/AuthShell";
import { Card, CardTitle, Spinner, btnClass } from "../ui";

interface PasskeyRow { id: number; name: string; created_at: number; last_used_at: number | null }
interface SessionRow { id: number; method: string; user_agent: string; ip: string; created_at: number; last_seen_at: number; current: boolean }

function when(ts: number | null) {
  if (!ts) return "Never";
  const d = Math.floor(Date.now() / 1000) - ts;
  if (d < 90) return "Just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 14) return `${Math.round(d / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
}

function device(ua: string) {
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Mac OS X/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl/.test(ua) ? "curl" : "Browser";
  return os ? `${br} on ${os}` : br;
}

function Passkeys({ supportedHere }: { supportedHere: boolean | null }) {
  const [rows, setRows] = useState<PasskeyRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const load = useCallback(() => call<PasskeyRow[]>("/auth/passkeys").then(setRows).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);
  const can = supportedHere === true && passkeysAvailable();

  const add = async () => {
    setError(null);
    setBusy(true);
    try {
      await addPasskey(guessDeviceName());
      await load();
    } catch (e) {
      setError(passkeyError(e));
    } finally {
      setBusy(false);
    }
  };
  const rename = async (id: number) => {
    try {
      await call(`/auth/passkeys/${id}`, { method: "PUT", body: { name: draft } });
      setEditing(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = async (p: PasskeyRow) => {
    if (!window.confirm(`Remove "${p.name}"? That device won't be able to sign in to BitOne with it any more.`)) return;
    try {
      await call(`/auth/passkeys/${p.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Card>
      <CardTitle
        action={
          <button type="button" onClick={add} disabled={!can || busy} className={btnClass(can ? "btc" : "secondary", can ? "" : "opacity-50")}>
            {busy ? <Spinner /> : <PasskeyIcon />}
            Add a passkey
          </button>
        }
      >
        Passkeys
      </CardTitle>
      <p className="-mt-1 mb-4 text-[13px] leading-relaxed text-muted">
        Sign in with Face ID, Touch ID, Windows Hello, a security key or your phone. Each device you add gets its own passkey.
      </p>
      {supportedHere === false && (
        <p className="mb-4 rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">
          Passkeys need BitOne to be opened over HTTPS (or on localhost). Set BITONE_ORIGIN in .env to the https address you use.
        </p>
      )}
      <FormError msg={error} />
      {rows === null ? (
        <div className="h-16 animate-pulse rounded-xl bg-well" />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#3a3a42] px-4 py-6 text-center text-[13px] text-subtle">
          No passkeys yet. You&apos;re signing in with your password.
        </div>
      ) : (
        <ul className="divide-y divide-[#19191e] rounded-xl border border-line">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span aria-hidden className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-btc-soft text-btc">
                <PasskeyIcon />
              </span>
              <div className="min-w-0 flex-1">
                {editing === p.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      rename(p.id);
                    }}
                    className="flex gap-2"
                  >
                    <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} aria-label="Passkey name" className={`${fieldCls} py-1.5`} />
                    <button type="submit" className={btnClass("primary", "py-1.5")}>Save</button>
                    <button type="button" onClick={() => setEditing(null)} className={btnClass("ghost", "py-1.5")}>Cancel</button>
                  </form>
                ) : (
                  <>
                    <div className="truncate text-sm font-semibold">{p.name}</div>
                    <div className="tnum mt-0.5 text-[11px] text-subtle">
                      Added {when(p.created_at)} · last used {when(p.last_used_at).toLowerCase()}
                    </div>
                  </>
                )}
              </div>
              {editing !== p.id && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(p.id);
                      setDraft(p.name);
                    }}
                    className={btnClass("ghost", "px-2.5 py-2")}
                  >
                    Rename
                  </button>
                  <button type="button" onClick={() => remove(p)} className={btnClass("ghost", "px-2.5 py-2 hover:text-danger")}>
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Password() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) return setError("The two new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await call("/auth/password", { method: "PUT", body: { current, new: next } });
      setDone(true);
      setCurrent("");
      setNext("");
      setAgain("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardTitle>Backup password</CardTitle>
      <p className="-mt-1 mb-4 text-[13px] leading-relaxed text-muted">
        Your way back in if every device with a passkey is lost. It can be changed but not removed. Changing it signs out your other sessions.
      </p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Current password">
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required className={fieldCls} />
        </Field>
        <Field label="New password">
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={10} required className={fieldCls} />
        </Field>
        <Field label="New password again">
          <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required className={fieldCls} />
        </Field>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <button type="submit" disabled={busy} className={btnClass("primary")}>
            {busy && <Spinner />}
            Change password
          </button>
          {done && <span className="text-[13px] text-ok">✓ Password changed</span>}
        </div>
        <div className="sm:col-span-3">
          <FormError msg={error} />
        </div>
      </form>
    </Card>
  );
}

function Sessions() {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => call<SessionRow[]>("/auth/sessions").then(setRows).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);
  const end = async (id: number) => {
    await call(`/auth/sessions/${id}`, { method: "DELETE" }).catch((e) => setError(e.message));
    load();
  };
  const endOthers = async () => {
    await call("/auth/sessions/others", { method: "DELETE" }).catch((e) => setError(e.message));
    load();
  };
  const others = (rows ?? []).filter((r) => !r.current).length;
  return (
    <Card>
      <CardTitle
        action={
          others > 0 && (
            <button type="button" onClick={endOthers} className={btnClass()}>
              Sign out {others} other{others === 1 ? "" : "s"}
            </button>
          )
        }
      >
        Signed-in devices
      </CardTitle>
      <FormError msg={error} />
      <ul className="divide-y divide-[#19191e] rounded-xl border border-line">
        {(rows ?? []).map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                {device(r.user_agent)}
                {r.current && <span className="cap rounded-full border border-ok-line px-2 py-0.5 text-[9px] text-ok">This device</span>}
              </div>
              <div className="tnum mt-0.5 text-[11px] text-subtle">
                {r.method === "passkey" ? "Passkey" : "Password"} · active {when(r.last_seen_at).toLowerCase()}
                {r.ip && ` · ${r.ip}`}
              </div>
            </div>
            {!r.current && (
              <button type="button" onClick={() => end(r.id)} className={btnClass("ghost", "px-2.5 py-2")}>
                Sign out
              </button>
            )}
          </li>
        ))}
        {rows === null && <li className="h-14 animate-pulse bg-well" />}
      </ul>
    </Card>
  );
}

export function SecuritySettings() {
  const [info, setInfo] = useState<SessionInfo | null>(null);
  useEffect(() => {
    call<SessionInfo>("/auth/session").then(setInfo).catch(() => {});
  }, []);
  return (
    <div className="flex flex-col gap-[18px]">
      <Passkeys supportedHere={info ? info.passkeys_supported_here : null} />
      <Password />
      <Sessions />
    </div>
  );
}
