"use client";

import type { AgentId, AgentStatus } from "@/lib/types";
import { AGENTS } from "@/lib/agents";

export interface AgentView {
  status: AgentStatus;
  lastLine?: string;
}

// Polar positions around the core: radius (px) and starting angle (deg).
// One animated angle (--orbit, set on the container) moves every planet and
// beam together, so beams always stay pointed at their agent.
const POSITIONS: Record<AgentId, { r: number; deg: number; size: number }> = {
  researcher: { r: 210, deg: 180, size: 60 },
  memory: { r: 140, deg: -45, size: 48 },
  planner: { r: 240, deg: 45, size: 54 },
  writer: { r: 240, deg: -127, size: 48 },
};

const ORDER: AgentId[] = ["researcher", "memory", "planner", "writer"];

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

const angle = (deg: number) => `calc(${deg}deg + var(--orbit))`;

export function Orbit({ agents, core }: { agents: Record<AgentId, AgentView>; core: string }) {
  const coreActive = core !== "Ready" && core !== "Done";
  return (
    <div className="orbit-field relative h-[640px] w-full max-w-[980px] overflow-hidden" aria-label="Agents orbiting the orchestrator">
      {[280, 420, 480].map((d, i) => (
        <div
          key={d}
          aria-hidden
          className={`ring-in absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
            i === 1 ? "orbit-spin border-dashed border-[#222838]" : "border-[#1E2330]"
          }`}
          style={{ width: d, height: d, animationDelay: `${i * 120}ms, 0s` }}
        />
      ))}

      {ORDER.map((id) => {
        const p = POSITIONS[id];
        if (agents[id].status !== "working") return null;
        return (
          <div
            key={`beam-${id}`}
            aria-hidden
            className="beam absolute left-1/2 top-1/2 h-0 origin-left border-t-2 border-dashed border-[var(--accent)]"
            style={{ width: p.r - p.size / 2 - 80, transform: `rotate(${angle(p.deg)}) translateX(80px)` }}
          />
        );
      })}

      <div
        className={`core-in absolute left-1/2 top-1/2 flex h-40 w-40 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-full border-2 border-[var(--accent)] bg-[#10141C] ${
          coreActive ? "core-pulse" : ""
        }`}
        style={{ boxShadow: "0 0 60px rgba(94,230,208,0.35), inset 0 0 40px rgba(94,230,208,0.18)" }}
      >
        <span className="font-mono text-[11px] tracking-[0.14em] text-[var(--accent)]">ORCHESTRATOR</span>
        <span key={core} className="slide-up-sm text-[15px] font-medium" aria-live="polite">
          {core}
        </span>
      </div>

      {ORDER.map((id, i) => {
        const p = POSITIONS[id];
        const a = agents[id];
        const working = a.status === "working";
        const done = a.status === "done";
        const queued = a.status === "queued";
        const err = a.status === "error";
        return (
          <div
            key={id}
            className="absolute left-1/2 top-1/2 h-0 w-0"
            style={{ transform: `rotate(${angle(p.deg)}) translateX(${p.r}px) rotate(calc(-1 * (${p.deg}deg + var(--orbit))))` }}
          >
            <div className="absolute left-0 top-0 w-44" style={{ transform: `translate(-50%, -${p.size / 2}px)` }}>
            <div
              className="planet-in flex w-44 flex-col items-center gap-1.5 text-center"
              style={{ animationDelay: `${250 + i * 130}ms` }}
            >
              <div
                className={`flex items-center justify-center rounded-full transition-all duration-500 ${working ? "planet-work" : ""}`}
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
                  {done ? <path className="check-draw" d="M5 12l4 4 10-10" /> : ICONS[id]}
                </svg>
              </div>
              <span className={`text-sm font-bold ${a.status === "idle" ? "text-[#A3ACBD]" : ""}`}>{AGENTS[id].name}</span>
              <span
                key={`${a.status}-${a.lastLine ?? ""}`}
                className="slide-up-sm line-clamp-2 font-mono text-[11px]"
                style={{ color: working ? "var(--accent)" : queued ? "var(--warm)" : err ? "#FF8A8A" : "#A3ACBD" }}
              >
                {working && a.lastLine ? a.lastLine : STATUS_TEXT[a.status]}
              </span>
            </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
