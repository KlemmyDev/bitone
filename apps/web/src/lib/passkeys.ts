"use client";

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { call } from "./client";

interface Challenge<T> {
  challenge_id: string;
  options: { publicKey: T };
}

export const passkeysAvailable = () => typeof window !== "undefined" && browserSupportsWebAuthn();

/** Sign in with any passkey saved for BitOne on this device or a nearby phone. */
export async function signInWithPasskey() {
  const { challenge_id, options } = await call<Challenge<Parameters<typeof startAuthentication>[0]["optionsJSON"]>>("/auth/passkey/login/start", { body: {} });
  const credential = await startAuthentication({ optionsJSON: options.publicKey });
  await call("/auth/passkey/login/finish", { body: { challenge_id, credential } });
}

/** Add a passkey to the signed-in account. */
export async function addPasskey(name: string) {
  const { challenge_id, options } = await call<Challenge<Parameters<typeof startRegistration>[0]["optionsJSON"]>>("/auth/passkeys/register/start", { body: {} });
  const credential = await startRegistration({ optionsJSON: options.publicKey });
  await call("/auth/passkeys/register/finish", { body: { challenge_id, name, credential } });
}

/** A friendly message for the browser's passkey errors. */
export function passkeyError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "AbortError") return "Passkey request was cancelled.";
  if (name === "InvalidStateError") return "This device already has a passkey for BitOne.";
  if (name === "SecurityError") return "Passkeys need BitOne to be opened over HTTPS (or on localhost).";
  return e instanceof Error ? e.message : "The passkey didn't work. Try again.";
}

/** A sensible default name for a new passkey, from the browser and OS. */
export function guessDeviceName(): string {
  if (typeof navigator === "undefined") return "Passkey";
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Mac/.test(ua) ? "Mac" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : "This device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${os} · ${br}` : os;
}
