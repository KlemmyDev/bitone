"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { call, type SessionInfo } from "@/lib/client";
import { passkeyError, passkeysAvailable, signInWithPasskey } from "@/lib/passkeys";
import { Spinner, btnClass } from "../ui";
import { Field, FormError, fieldCls } from "./AuthShell";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"passkey" | "password" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Decided only once the session has loaded in the browser, so server and client render the same.
  const canPasskey = !!info && info.passkeys_supported_here && passkeysAvailable();

  useEffect(() => {
    call<SessionInfo>("/auth/session")
      .then((s) => {
        if (s.setup_needed) router.replace("/setup");
        else if (s.user) router.replace(next);
        else setInfo(s);
      })
      .catch((e) => setError(e.message));
  }, [router, next]);

  const done = () => {
    router.replace(next);
    router.refresh();
  };

  const passkey = async () => {
    setError(null);
    setBusy("passkey");
    try {
      await signInWithPasskey();
      done();
    } catch (e) {
      setError(passkeyError(e));
      setBusy(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy("password");
    try {
      await call("/auth/login", { body: { username, password } });
      done();
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {canPasskey && (
        <button type="button" onClick={passkey} disabled={!!busy} className={btnClass("btc", "w-full py-3.5")}>
          {busy === "passkey" ? <Spinner /> : <PasskeyIcon />}
          Sign in with a passkey
        </button>
      )}
      {info && !info.passkeys_supported_here && (
        <p className="text-xs leading-relaxed text-subtle">Passkeys work once BitOne is opened over HTTPS. Use your password for now.</p>
      )}
      <FormError msg={error} />
      {canPasskey && !showPassword ? (
        <button type="button" onClick={() => setShowPassword(true)} className={btnClass("ghost", "w-full")}>
          Use your password instead
        </button>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {canPasskey && (
            <div className="cap flex items-center gap-3 text-[9px] text-faint">
              <span className="h-px flex-1 bg-line" />
              Backup password
              <span className="h-px flex-1 bg-line" />
            </div>
          )}
          <Field label="Username">
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username webauthn" required className={fieldCls} />
          </Field>
          <Field label="Password">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required className={fieldCls} />
          </Field>
          <button type="submit" disabled={!!busy} className={btnClass(canPasskey ? "secondary" : "btc", "w-full py-3.5")}>
            {busy === "password" && <Spinner />}
            Sign in
          </button>
        </form>
      )}
    </div>
  );
}

export function PasskeyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 9.5-4.9" />
      <circle cx="18" cy="14" r="2.5" />
      <path d="M18 16.5V22l1.5-1.5L18 19" />
    </svg>
  );
}
