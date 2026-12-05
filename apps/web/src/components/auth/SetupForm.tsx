"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { call, type SessionInfo } from "@/lib/client";
import { addPasskey, guessDeviceName, passkeyError, passkeysAvailable } from "@/lib/passkeys";
import { Spinner, btnClass } from "../ui";
import { Field, FormError, fieldCls } from "./AuthShell";
import { PasskeyIcon } from "./LoginForm";

export function SetupForm() {
  const router = useRouter();
  const [step, setStep] = useState<"account" | "passkey">("account");
  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call<SessionInfo>("/auth/session")
      .then((s) => {
        if (!s.setup_needed) router.replace(s.user ? "/" : "/login");
        else setInfo(s);
      })
      .catch((e) => setError(e.message));
  }, [router]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("The two passwords don't match.");
    setError(null);
    setBusy(true);
    try {
      await call("/auth/setup", { body: { code, username, password } });
      if (passkeysAvailable() && info?.passkeys_supported_here) setStep("passkey");
      else router.replace("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const passkey = async () => {
    setError(null);
    setBusy(true);
    try {
      await addPasskey(guessDeviceName());
      router.replace("/");
    } catch (e) {
      setError(passkeyError(e));
      setBusy(false);
    }
  };

  if (step === "passkey") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-xl border border-ok-line bg-ok-soft px-4 py-3 text-[13px] text-ok">
          <span aria-hidden>✓</span>
          <span>Account created. Your password is the backup way in.</span>
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          Add a passkey so you can sign in with Face ID, Touch ID, Windows Hello or your phone instead of typing the password.
        </p>
        <FormError msg={error} />
        <button type="button" onClick={passkey} disabled={busy} className={btnClass("btc", "w-full py-3.5")}>
          {busy ? <Spinner /> : <PasskeyIcon />}
          Add a passkey
        </button>
        <button type="button" onClick={() => router.replace("/")} className={btnClass("ghost", "w-full")}>
          Not now
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={create} className="flex flex-col gap-4">
      <Field label="Set-up code" hint="Printed in the server log: docker compose logs api">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ABCD-EF23"
          autoComplete="one-time-code"
          spellCheck={false}
          required
          className={`${fieldCls} font-mono tracking-[0.2em]`}
        />
      </Field>
      <Field label="Username">
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" maxLength={40} required className={fieldCls} />
      </Field>
      <Field label="Backup password" hint="At least 10 characters. Used if you ever lose your passkeys.">
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required className={fieldCls} />
      </Field>
      <Field label="Password again">
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required className={fieldCls} />
      </Field>
      <FormError msg={error} />
      <button type="submit" disabled={busy} className={btnClass("btc", "w-full py-3.5")}>
        {busy && <Spinner />}
        Create account
      </button>
    </form>
  );
}
