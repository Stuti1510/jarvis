"use client";

import type { AgentId, AgentStatus } from "@/lib/types";
import { AGENTS } from "@/lib/agents";

export interface AgentView {
  status: AgentStatus;
  lastLine?: string;
}

// Where each agent sits relative to the core (px from centre).
const POSITIONS: Record<AgentId, { x: number; y: number; size: number }> = {
  researcher: { x: -210, y: 0, size: 60 },
  memory: { x: 99, y: -99, size: 48 },
  planner: { x: 190, y: 190, size: 54 },
  writer: { x: -160, y: -215, size: 48 },
};

const ICONS: Record<AgentId, React.ReactNode> = {
  researcher: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4.5-4.5" />
    </>
  ),
  memory: <path d="M12 3a6 6 0 00-6 6c0 4 6 12 6 12s6-8 6-12a6 6 0 00-6-6z" />,
  planner: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  writer: <path d="M4 20h4L19 9l-4-4L4 16z" />,
};

const STATUS_TEXT: Record<AgentStatus, string> = {
  idle: "idle",
  queued: "queued",
  working: "working…",
  done: "done",
  error: "error",
};

export function Orbit({ agents, core }: { agents: Record<AgentId, AgentView>; core: string }) {
  const coreActive = core !== "Ready" && core !== "Done";
  return (
    <div className="relative h-[560px] w-full max-w-[980px] overflow-hidden" aria-label="Agents orbiting the orchestrator">
      {[280, 420, 540].map((d, i) => (
        <div
          key={d}
          aria-hidden
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
            i === 1 ? "border-dashed border-[#222838]" : "border-[#1E2330]"
          } ${coreActive ? "orbit-spin" : ""}`}
          style={{ width: d, height: d, animationDuration: `${40 + i * 20}s` }}
        />
      ))}

      {(Object.keys(POSITIONS) as AgentId[]).map((id) => {
        const p = POSITIONS[id];
        const a = agents[id];
        if (a.status !== "working") return null;
        const len = Math.hypot(p.x, p.y);
        const angle = (Math.atan2(p.y, p.x) * 180) / Math.PI;
        return (
          <div
            key={`beam-${id}`}
            aria-hidden
            className="beam absolute left-1/2 top-1/2 h-0 origin-left border-t-2 border-dashed border-[var(--accent)]"
            style={{ width: len - p.size / 2 - 80, transform: `rotate(${angle}deg) translateX(80px)` }}
          />
        );
      })}

      <div
        className={`absolute left-1/2 top-1/2 flex h-40 w-40 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full border-2 border-[var(--accent)] bg-[#10141C] ${
          coreActive ? "core-pulse" : ""
        }`}
        style={{ boxShadow: "0 0 60px rgba(94,230,208,0.35), inset 0 0 40px rgba(94,230,208,0.18)" }}
      >
        <span className="font-mono text-[11px] tracking-[0.14em] text-[var(--accent)]">ORCHESTRATOR</span>
        <span className="text-[15px] font-medium" aria-live="polite">{core}</span>
      </div>

      {(Object.keys(POSITIONS) as AgentId[]).map((id) => {
        const p = POSITIONS[id];
        const a = agents[id];
        const working = a.status === "working";
        const done = a.status === "done";
        const queued = a.status === "queued";
        const err = a.status === "error";
        return (
          <div
            key={id}
            className="absolute flex w-44 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 text-center transition-all duration-500"
            style={{ left: `calc(50% + ${p.x}px)`, top: `calc(50% + ${p.y}px)` }}
          >
            <div
              className="flex items-center justify-center rounded-full transition-all duration-500"
              style={{
                width: working ? p.size + 6 : p.size,
                height: working ? p.size + 6 : p.size,
                background: working ? "var(--accent)" : "#161A24",
                border: working ? "0" : `2px solid ${err ? "#FF6B6B" : done ? "#8B95A8" : queued ? "var(--warm)" : "#333B4D"}`,
                boxShadow: working ? "0 0 30px var(--accent)" : queued ? "0 0 18px rgba(255,181,71,0.3)" : "none",
              }}
            >
              <svg
                aria-hidden
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke={working ? "#0B0D12" : done ? "#C9D1DE" : queued ? "var(--warm)" : "#8B95A8"}
                strokeWidth="2"
                strokeLinecap="round"
              >
                {done ? <path d="M5 12l4 4 10-10" /> : ICONS[id]}
              </svg>
            </div>
            <span className={`text-sm font-bold ${a.status === "idle" ? "text-[#A3ACBD]" : ""}`}>{AGENTS[id].name}</span>
            <span
              className="line-clamp-2 font-mono text-[11px]"
              style={{ color: working ? "var(--accent)" : queued ? "var(--warm)" : err ? "#FF8A8A" : "#A3ACBD" }}
            >
              {working && a.lastLine ? a.lastLine : STATUS_TEXT[a.status]}
            </span>
          </div>
        );
      })}
    </div>
  );
}
