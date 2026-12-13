"use client";

import { useCallback, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Orbit, type AgentView } from "@/components/Orbit";
import type { AgentId, MissionEvent } from "@/lib/types";

const IDLE: Record<AgentId, AgentView> = {
  researcher: { status: "idle" },
  memory: { status: "idle" },
  planner: { status: "idle" },
  writer: { status: "idle" },
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function Home() {
  const [goal, setGoal] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [agents, setAgents] = useState(IDLE);
  const [core, setCore] = useState("Ready");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"live" | "demo" | null>(null);
  const [running, setRunning] = useState(false);
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  const handle = useCallback(
    (e: MissionEvent) => {
      switch (e.type) {
        case "mission_start":
          setMode(e.mode);
          break;
        case "orchestrator":
          setCore(e.status.startsWith("Running") ? "Delegating" : e.status);
          break;
        case "agent_status":
          setAgents((prev) => ({ ...prev, [e.agent]: { ...prev[e.agent], status: e.status } }));
          break;
        case "agent_log":
          setAgents((prev) => ({ ...prev, [e.agent]: { ...prev[e.agent], lastLine: e.line } }));
          break;
        case "final":
          setAnswer(e.answer);
          if (speak && "speechSynthesis" in window) {
            const plain = e.answer.replace(/[#*_`\[\]-]/g, " ").slice(0, 600);
            window.speechSynthesis.speak(new SpeechSynthesisUtterance(plain));
          }
          break;
        case "error":
          setError(e.message);
          break;
      }
    },
    [speak]
  );

  async function launch(text: string) {
    const g = text.trim();
    if (g.length < 3 || running) return;
    setRunning(true);
    setAsked(g);
    setAgents(IDLE);
    setAnswer(null);
    setError(null);
    setCore("Planning");
    try {
      const res = await fetch("/api/mission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: g }),
      });
      if (!res.ok || !res.body) {
        const msg = await res.json().catch(() => ({ error: "Mission failed" }));
        throw new Error(msg.error ?? "Mission failed");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const c of chunks) {
          if (c.startsWith("data: ")) handle(JSON.parse(c.slice(6)) as MissionEvent);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mission failed");
      setCore("Ready");
    } finally {
      setRunning(false);
      setGoal("");
    }
  }

  function toggleMic() {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Rec = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Rec) {
      setError("Voice input needs Chrome or Edge");
      return;
    }
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new Rec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const said = ev.results[0][0].transcript;
      setGoal(said);
      launch(said);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  const active = Object.values(agents).filter((a) => a.status === "working").length;

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D12] text-[#E8ECF2]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2330] px-6 py-5 md:px-10">
        <div className="flex items-center gap-3">
          <div aria-hidden className="h-3.5 w-3.5 rounded-full bg-[var(--accent)]" style={{ boxShadow: "0 0 16px var(--accent)" }} />
          <span className="text-[15px] font-bold tracking-[0.24em]">JARVIS</span>
        </div>
        <div className="flex items-center gap-4 font-mono text-xs text-[#A3ACBD]">
          {mode && <span className="rounded-full border border-[#262C3B] px-3 py-1">{mode === "live" ? "live AI" : "demo mode"}</span>}
          <span>{running ? `${active} agent${active === 1 ? "" : "s"} active` : "standing by"}</span>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} className="accent-[var(--accent)]" />
            speak replies
          </label>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center gap-6 px-4 pb-10 pt-6">
        <div className="text-center">
          <div className="font-mono text-xs tracking-[0.16em] text-[#A3ACBD]">{asked ? "YOU ASKED" : "ASK JARVIS"}</div>
          <h1 className="mt-2 text-2xl font-medium md:text-[32px]">{asked ? `“${asked}”` : "One request. Four agents. Watch them work."}</h1>
        </div>

        <Orbit agents={agents} core={core} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            launch(goal);
          }}
          className="flex w-full max-w-[720px] items-center gap-3 rounded-full border border-[#262C3B] bg-[#121620] py-2 pl-6 pr-2"
        >
          <label htmlFor="ask" className="sr-only">
            Ask Jarvis
          </label>
          <input
            id="ask"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            disabled={running}
            placeholder={listening ? "Listening…" : "e.g. Plan my DBMS revision for this week"}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#6B7488]"
          />
          <button
            type="button"
            onClick={toggleMic}
            aria-label={listening ? "Stop listening" : "Speak to Jarvis"}
            className={`flex h-12 w-12 items-center justify-center rounded-full ${listening ? "bg-[var(--warm)]" : "bg-[#1C2230]"}`}
          >
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={listening ? "#0B0D12" : "#E8ECF2"} strokeWidth="2" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" />
            </svg>
          </button>
          <button
            type="submit"
            disabled={running || goal.trim().length < 3}
            className="h-12 rounded-full bg-[var(--accent)] px-6 font-bold text-[#0B0D12] disabled:opacity-40"
          >
            {running ? "Running…" : "Launch"}
          </button>
        </form>

        {error && (
          <p role="alert" className="text-sm text-[#FF8A8A]">
            {error}
          </p>
        )}

        {answer && (
          <section aria-label="Final answer" className="w-full max-w-[720px] rounded-2xl border border-[#262C3B] bg-[#10141C] p-6">
            <div className="mb-3 font-mono text-xs tracking-[0.16em] text-[var(--accent)]">FINAL ANSWER</div>
            <div className="answer text-[15px] leading-7 text-[#D6DCE6]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
