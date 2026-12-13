"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Orbit, type AgentView } from "@/components/Orbit";
import { GeoField } from "@/components/GeoField";
import { HistoryDrawer, type HistoryItem } from "@/components/HistoryDrawer";
import type { AgentId, MissionEvent } from "@/lib/types";

const IDLE: Record<AgentId, AgentView> = {
  researcher: { status: "idle" },
  memory: { status: "idle" },
  planner: { status: "idle" },
  writer: { status: "idle" },
};
const ALL_DONE: Record<AgentId, AgentView> = {
  researcher: { status: "done" },
  memory: { status: "done" },
  planner: { status: "done" },
  writer: { status: "done" },
};

const HISTORY_KEY = "jarvis.history.v1";
const HISTORY_MAX = 30;

type Source = { title: string; url: string; snippet: string };

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function loadHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as HistoryItem[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: HistoryItem[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)));
  } catch {
    // storage full or blocked: history just won't persist
  }
}

export default function Home() {
  const [goal, setGoal] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [agents, setAgents] = useState(IDLE);
  const [core, setCore] = useState("Ready");
  const [answer, setAnswer] = useState<string | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"live" | "demo" | null>(null);
  const [running, setRunning] = useState(false);
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [drawer, setDrawer] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const missionRef = useRef<{ goal: string; mode: "live" | "demo"; sources: Source[] }>({ goal: "", mode: "demo", sources: [] });

  useEffect(() => {
    // Reading localStorage must wait until we're in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory(loadHistory());
  }, []);

  const handle = useCallback(
    (e: MissionEvent) => {
      switch (e.type) {
        case "mission_start":
          setMode(e.mode);
          missionRef.current = { goal: e.goal, mode: e.mode, sources: [] };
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
        case "sources":
          setSources(e.sources);
          missionRef.current.sources = e.sources;
          break;
        case "final": {
          setAnswer(e.answer);
          const item: HistoryItem = {
            id: `${Date.now()}`,
            goal: missionRef.current.goal,
            answer: e.answer,
            sources: missionRef.current.sources,
            mode: missionRef.current.mode,
            at: new Date().toISOString(),
          };
          setHistory((prev) => {
            const next = [item, ...prev].slice(0, HISTORY_MAX);
            saveHistory(next);
            return next;
          });
          if (speak && "speechSynthesis" in window) {
            const plain = e.answer.replace(/\*\*Sources\*\*[\s\S]*$/, "").replace(/[#*_`\[\]()-]/g, " ").slice(0, 600);
            window.speechSynthesis.speak(new SpeechSynthesisUtterance(plain));
          }
          break;
        }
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
    setSources([]);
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

  function openPast(item: HistoryItem) {
    setDrawer(false);
    setAsked(item.goal);
    setAnswer(item.answer);
    setSources(item.sources);
    setMode(item.mode);
    setAgents(ALL_DONE);
    setCore("Done");
    setError(null);
  }

  function clearHistory() {
    setHistory([]);
    saveHistory([]);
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
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#0B0D12] text-[#E8ECF2]">
      <GeoField />

      <header className="slide-down relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2330] bg-[#0B0D12]/70 px-6 py-5 backdrop-blur md:px-10">
        <div className="flex items-center gap-3">
          <div aria-hidden className="h-3.5 w-3.5 rounded-full bg-[var(--accent)]" style={{ boxShadow: "0 0 16px var(--accent)" }} />
          <span className="text-[15px] font-bold tracking-[0.24em]">JARVIS</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[#A3ACBD]">
          {mode && (
            <span key={mode} className="slide-up-sm rounded-full border border-[#262C3B] px-3 py-1">
              {mode === "live" ? "live AI" : "demo mode"}
            </span>
          )}
          <span>{running ? `${active} agent${active === 1 ? "" : "s"} active` : "standing by"}</span>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} className="accent-[var(--accent)]" />
            speak replies
          </label>
          <button
            type="button"
            onClick={() => setDrawer(true)}
            className="flex min-h-11 items-center gap-2 rounded-full border border-[#262C3B] px-4 text-[#E8ECF2] transition-colors hover:border-[var(--accent)]"
          >
            <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            History{history.length ? ` · ${history.length}` : ""}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center gap-6 px-4 pb-10 pt-6">
        <div key={asked ?? "intro"} className="slide-up text-center">
          <div className="font-mono text-xs tracking-[0.16em] text-[#A3ACBD]">{asked ? "YOU ASKED" : "ASK JARVIS"}</div>
          <h1 className="mt-2 text-2xl font-medium md:text-[32px]">{asked ? `“${asked}”` : "One request. Four agents. Watch them work."}</h1>
        </div>

        <Orbit agents={agents} core={core} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            launch(goal);
          }}
          className="slide-up flex w-full max-w-[720px] items-center gap-3 rounded-full border border-[#262C3B] bg-[#121620]/90 py-2 pl-6 pr-2 backdrop-blur transition-colors focus-within:border-[var(--accent)]"
          style={{ animationDelay: "0.35s" }}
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
            className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${listening ? "planet-work bg-[var(--warm)]" : "bg-[#1C2230]"}`}
          >
            <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={listening ? "#0B0D12" : "#E8ECF2"} strokeWidth="2" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" />
            </svg>
          </button>
          <button
            type="submit"
            disabled={running || goal.trim().length < 3}
            className="h-12 rounded-full bg-[var(--accent)] px-6 font-bold text-[#0B0D12] transition-transform hover:-translate-y-0.5 disabled:opacity-40 disabled:hover:translate-y-0"
          >
            {running ? "Running…" : "Launch"}
          </button>
        </form>

        {error && (
          <p role="alert" className="slide-up-sm text-sm text-[#FF8A8A]">
            {error}
          </p>
        )}

        {sources.length > 0 && !answer && (
          <div className="slide-up-sm flex max-w-[720px] flex-wrap justify-center gap-2" aria-label="Sources found so far">
            {sources.map((s, i) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="slide-up-sm rounded-full border border-[#262C3B] bg-[#121620] px-3 py-1.5 font-mono text-[11px] text-[#A3ACBD] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                {s.title}
              </a>
            ))}
          </div>
        )}

        {answer && (
          <section key={answer} aria-label="Final answer" className="slide-up w-full max-w-[720px] rounded-2xl border border-[#262C3B] bg-[#10141C]/95 p-6 backdrop-blur">
            <div className="mb-3 font-mono text-xs tracking-[0.16em] text-[var(--accent)]">FINAL ANSWER</div>
            <div className="answer text-[15px] leading-7 text-[#D6DCE6]">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{ a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
              >
                {answer}
              </ReactMarkdown>
            </div>
          </section>
        )}
      </main>

      {drawer && <HistoryDrawer items={history} onClose={() => setDrawer(false)} onOpen={openPast} onClear={clearHistory} />}
    </div>
  );
}
