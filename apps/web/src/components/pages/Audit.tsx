"use client";

import { useState } from "react";
import type { AuditEntry, AuditLog } from "@/lib/api";
import { PageHeader, btnClass } from "../ui";

const CATS: Record<AuditEntry["category"], { label: string; fg: string; bg: string }> = {
  transfer: { label: "Transfer", fg: "#3D95DE", bg: "#0E1622" },
  policy: { label: "Policy", fg: "#F7931A", bg: "#1C150C" },
  device: { label: "Device", fg: "#B3A6F7", bg: "#15122A" },
  security: { label: "Security", fg: "#D9705A", bg: "#22120E" },
  system: { label: "System", fg: "#A5A5AF", bg: "#16161B" },
};
const STATUS: Record<AuditEntry["status"], { label: string; fg: string; line: string }> = {
  ok: { label: "✓ OK", fg: "#4ADE80", line: "#1F4D33" },
  info: { label: "• Info", fg: "#A5A5AF", line: "#2A2A31" },
  alert: { label: "! Blocked", fg: "#F7931A", line: "#5C3A12" },
};
const FILTERS = [
  ["all", "All"],
  ["security", "Security"],
  ["transfer", "Transfers"],
  ["device", "Devices"],
  ["policy", "Policy"],
  ["system", "System"],
] as const;
const GRID = "grid grid-cols-[130px_1fr_190px_110px_28px] gap-4";

function exportCsv(entries: AuditEntry[]) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [["Time", "Category", "Event", "Actor", "Source", "Detail", "Status", "Hash"], ...entries.map((e) => [e.time, e.category, e.event, e.actor, e.source, e.detail, e.status, e.hash])];
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bitone-audit-log.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function AuditView({ log }: { log: AuditLog }) {
  const [filter, setFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number>(0);
  const needle = q.toLowerCase();
  const rows = log.entries
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        (filter === "all" || r.category === filter) &&
        (!needle || `${r.event} ${r.actor} ${r.source} ${r.detail}`.toLowerCase().includes(needle)),
    );

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Vault / Audit log"
        title="Audit log"
        actions={
          <>
            {log.verified ? (
              <span className="cap flex items-center gap-2 rounded-full border border-ok-line px-3 py-1.5 text-[10px] text-ok">
                ✓ Chain verified · {log.total_entries.toLocaleString("en-AU")} entries
              </span>
            ) : (
              <span className="cap flex items-center gap-2 rounded-full border border-[#5c2a20] px-3 py-1.5 text-[10px] text-danger">
                ! Chain broken at entry {log.broken_at}
              </span>
            )}
            <button type="button" onClick={() => exportCsv(log.entries)} className={btnClass()}>Export CSV</button>
          </>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([key, label]) => {
            const on = filter === key;
            const count = key === "all" ? log.entries.length : log.entries.filter((r) => r.category === key).length;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFilter(key);
                  setOpen(-1);
                }}
                className={`cap flex items-center gap-2 rounded-[10px] border px-3 py-[9px] text-[10px] font-semibold transition-all ${
                  on ? "border-fg bg-fg text-ink" : "border-[#24242a] bg-panel text-muted hover:text-fg"
                }`}
              >
                {label}
                <span className={`rounded-[5px] px-1.5 py-px ${on ? "bg-ink text-fg" : "bg-[#1a1a20] text-subtle"}`}>{count}</span>
              </button>
            );
          })}
        </div>
        <label className="flex min-w-60 items-center gap-2 rounded-[10px] border border-line bg-panel px-3 py-[9px] text-subtle">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search events…"
            aria-label="Search events"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none"
          />
        </label>
      </div>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className={`${GRID} cap border-b border-line px-[22px] py-3 text-[10px] text-subtle`}>
              <span>Time</span>
              <span>Event</span>
              <span>Actor</span>
              <span>Status</span>
              <span />
            </div>
            {rows.map(({ r, i }) => {
              const isOpen = open === i;
              const c = CATS[r.category];
              const s = STATUS[r.status];
              return (
                <div key={i} className="border-t border-[#19191e] first:border-t-0">
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    aria-expanded={isOpen}
                    className={`${GRID} w-full items-center px-[22px] py-3.5 text-left transition-colors ${isOpen ? "bg-raised" : "hover:bg-[#0e0e11]"}`}
                  >
                    <span className="tnum text-xs text-muted">{r.time}</span>
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="cap w-[74px] flex-none rounded-md py-1 text-center text-[9px]" style={{ color: c.fg, background: c.bg }}>
                        {c.label}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-semibold">{r.event}</span>
                        <span className="truncate text-xs text-subtle">{r.source}</span>
                      </span>
                    </span>
                    <span className="text-[13px] text-muted">{r.actor}</span>
                    <span className="cap justify-self-start rounded-full border px-2.5 py-1 text-[10px]" style={{ color: s.fg, borderColor: s.line }}>
                      {s.label}
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8E8E99" strokeWidth="2" aria-hidden className={`transition-transform duration-300 ${isOpen ? "rotate-90" : ""}`}>
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                  <div className={`grid transition-all duration-300 ${isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                    <div className="min-h-0 overflow-hidden">
                      <div className="mb-4 ml-[168px] mr-[22px] grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line bg-well px-4 py-3.5 text-[13px]">
                        <div className="col-span-2">{r.detail}</div>
                        <div>
                          <div className="cap text-[10px] text-faint">Entry hash</div>
                          <div className="tnum mt-1 text-xs text-muted">{r.hash}</div>
                        </div>
                        <div>
                          <div className="cap text-[10px] text-faint">Previous hash</div>
                          <div className="tnum mt-1 text-xs text-muted">{r.prev_hash}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            {rows.length === 0 && <div className="p-8 text-center text-subtle">{log.entries.length ? "No events match." : "Nothing recorded yet."}</div>}
          </div>
        </div>
      </section>
      <p className="text-xs text-faint">Every entry is hashed with the one before it, so any edit breaks the chain. Showing the newest 500.</p>
    </div>
  );
}
