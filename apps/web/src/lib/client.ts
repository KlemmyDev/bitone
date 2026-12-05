"use client";

/** Browser-side calls to the API (same origin, through src/proxy.ts). Throws with the API's own message. */
export async function call<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { detail?: string }).detail ?? `Something went wrong (${res.status}).`);
  return data as T;
}

export interface SessionInfo {
  setup_needed: boolean;
  user: { username: string; passkeys: number } | null;
  passkeys_supported_here: boolean;
}
