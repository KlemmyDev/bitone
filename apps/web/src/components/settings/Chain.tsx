"use client";

import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { fieldCls } from "../auth/AuthShell";
import { Card, CardTitle, Spinner, btnClass } from "../ui";

type Mode = "own" | "public" | "fallback";
interface ChainSettings { mode: Mode; url: string; public_url: string; backup_url: string }
interface TestResult { ok: boolean; kind: string; height: number | null; detail: string }

const MODES: { mode: Mode; title: string; body: string }[] = [
  { mode: "own", title: "My own node", body: "Private: your addresses never leave home. Needs your node to be reachable." },
  { mode: "fallback", title: "My node, then public", body: "Your node normally; mempool.space (then blockstream.info) only when your node can't be reached." },
  { mode: "public", title: "Public servers", body: "mempool.space, with blockstream.info as a backup when it stalls. No node needed, but they see every address they're asked about." },
];

export function ChainSettingsCard() {
  const [s, setS] = useState<ChainSettings | null>(null);
  const [mode, setMode] = useState<Mode>("public");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    call<ChainSettings>("/settings/chain")
      .then((c) => {
        setS(c);
        setMode(c.mode);
        setUrl(c.url);
      })
      .catch((e) => setMsg({ ok: false, text: e.message }));
  }, []);

  const runTest = async () => {
    setBusy("test");
    setTest(null);
    try {
      setTest(await call<TestResult>("/settings/chain/test", { body: { url: mode === "public" ? s?.public_url : url } }));
    } catch (e) {
      setTest({ ok: false, kind: "", height: null, detail: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    setBusy("save");
    setMsg(null);
    try {
      await call("/settings/chain", { method: "PUT", body: { mode, url } });
      setS((c) => (c ? { ...c, mode, url } : c));
      setMsg({ ok: true, text: "Saved." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const dirty = !!s && (s.mode !== mode || s.url !== url);

  return (
    <Card>
      <CardTitle>Bitcoin network</CardTitle>
      <p className="-mt-1 mb-4 text-[13px] leading-relaxed text-muted">Where BitOne looks up your wallets&apos; balances and transactions.</p>
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Blockchain source">
        {MODES.map((m) => {
          const on = mode === m.mode;
          return (
            <button
              key={m.mode}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => { setMode(m.mode); setTest(null); setMsg(null); }}
              className={`flex flex-col gap-1 rounded-[14px] border p-4 text-left transition-all ${on ? "border-btc bg-[#17130d] shadow-[0_0_0_4px_rgba(247,147,26,0.12)]" : "border-line bg-well hover:border-[#2a2a31]"}`}
            >
              <span className="flex items-center justify-between text-sm font-bold">
                {m.title}
                {on && <span className="text-xs text-btc">✓</span>}
              </span>
              <span className="text-xs leading-relaxed text-subtle">{m.body}</span>
            </button>
          );
        })}
      </div>
      {mode !== "public" && (
        <label className="mt-4 flex flex-col gap-2">
          <span className="cap text-[10px] text-subtle">Your node</span>
          <input
            value={url}
            onChange={(e) => { setUrl(e.target.value); setTest(null); setMsg(null); }}
            placeholder="ssl://umbrel.local:50002  ·  tcp://192.168.0.10:50001  ·  http://192.168.0.10:3006/api"
            spellCheck={false}
            className={`${fieldCls} font-mono text-[13px]`}
          />
          <span className="text-xs leading-relaxed text-faint">
            An Electrum server (Fulcrum or electrs: tcp:// or ssl://) or a self-hosted mempool&apos;s Esplora API (http://…/api). It must be reachable from where BitOne runs.
          </span>
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={runTest} disabled={!!busy || (mode !== "public" && !url.trim())} className={btnClass("secondary")}>
          {busy === "test" && <Spinner />}
          Test connection
        </button>
        <button type="button" onClick={save} disabled={!!busy || !dirty} className={btnClass(dirty ? "btc" : "secondary", dirty ? "" : "opacity-50")}>
          {busy === "save" && <Spinner />}
          Save
        </button>
        {test && <span className={`text-[13px] ${test.ok ? "text-ok" : "text-danger"}`}>{test.ok ? "✓ " : ""}{test.detail}</span>}
        {!test && msg && <span className={`text-[13px] ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </Card>
  );
}
