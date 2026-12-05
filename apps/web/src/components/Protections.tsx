"use client";

import { useState } from "react";
import type { Protection } from "@/lib/api";

export function Protections({ items }: { items: Protection[] }) {
  const [on, setOn] = useState(items.map((p) => p.enabled));
  const count = on.filter(Boolean).length;
  return (
    <div className="flex flex-[1_1_380px] flex-col gap-3.5 rounded-[20px] border border-line bg-panel p-[22px]">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">Protections</h2>
        <span className={`cap text-[10px] ${count === items.length ? "text-ok" : "text-btc"}`}>
          {count} of {items.length} on
        </span>
      </div>
      {items.map((p, i) => {
        const enabled = on[i];
        return (
          <div
            key={p.name}
            className="flex items-center gap-3 rounded-[14px] border px-3.5 py-3 transition-colors duration-300"
            style={{ background: enabled ? "#0C0C0F" : "#17110A", borderColor: enabled ? "#17171C" : "#3A2810" }}
          >
            <span
              aria-hidden
              className="grid h-[34px] w-[34px] flex-none place-items-center rounded-[10px] text-[15px] font-bold text-btc transition-shadow duration-300"
              style={{
                background: enabled ? "#1C150C" : "#2A1E0E",
                boxShadow: enabled ? "0 0 0 1px #3A2810, 0 0 14px rgba(247,147,26,0.18)" : "none",
              }}
            >
              {p.glyph}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{p.name}</div>
              <div className="mt-[3px] truncate text-xs text-subtle">{enabled ? p.rule : p.risk_when_off}</div>
            </div>
            <span className={`cap w-24 flex-none whitespace-nowrap text-right text-[9px] tracking-[0.12em] ${enabled ? "text-faint" : "text-btc"}`}>
              {enabled ? p.state : "Off"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={p.name}
              onClick={() => setOn((o) => o.map((v, j) => (j === i ? !v : v)))}
              className={`flex h-6 w-[42px] flex-none rounded-full p-[3px] transition-colors duration-200 ${enabled ? "bg-btc" : "bg-[#2a2a31]"}`}
            >
              <span
                className={`h-[18px] w-[18px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.4)] transition-transform duration-300 ${enabled ? "translate-x-[18px]" : ""}`}
                style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1.3)" }}
              />
            </button>
          </div>
        );
      })}
    </div>
  );
}
