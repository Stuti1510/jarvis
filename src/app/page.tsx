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

interface Me {
  user: { id: string; email: string; name: string; picture?: string } | null;
  features: { login: boolean; db: boolean; llm: string | false; search: string };
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

/** Models sometimes put HTML line breaks inside table cells; show them as separators instead. */
function tidyMarkdown(md: string): string {
  return md.replace(/<br\s*\/?>/gi, " · ");
}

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
  const [me, setMe] = useState<Me | null>(null);
  const cloud = Boolean(me?.user && me.features.db);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const cloudRef = useRef(false);
  const missionRef = useRef<{ goal: string; mode: "live" | "demo"; sources: Source[] }>({ goal: "", mode: "demo", sources: [] });

  useEffect(() => {
    // Browser-only setup: who is signed in, any login error, and where history lives.
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const loginError = params.get("login_error");
    if (loginError) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    (async () => {
      const info: Me | null = await fetch("/api/me")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (cancelled) return;
      setMe(info);
      if (loginError) setError(loginError);
      if (info?.user && info.features.db) {
        const res = await fetch("/api/missions").then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!cancelled) setHistory(res?.missions ?? []);
      } else {
        setHistory(loadHistory());
      }
    })();
    return () => {
      cancelled = true;
    };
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
            if (!cloudRef.current) saveHistory(next); // signed-in users are saved on the server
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

  useEffect(() => {
    cloudRef.current = cloud;
  }, [cloud]);

  async function clearHistory() {
    if (cloud) {
      const res = await fetch("/api/missions", { method: "DELETE" }).catch(() => null);
      if (!res || !res.ok) {
        setError("Could not clear your saved missions");
        return;
      }
    } else {
      saveHistory([]);
    }
    setHistory([]);
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setMe((m) => (m ? { ...m, user: null } : m));
    setHistory(loadHistory());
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
          {me?.features.login &&
            (me.user ? (
              <div key="user" className="slide-up-sm flex items-center gap-2">
                {me.user.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={me.user.picture} alt="" width={32} height={32} referrerPolicy="no-referrer" className="h-8 w-8 rounded-full border border-[#262C3B]" />
                ) : (
                  <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1C2230] text-[#E8ECF2]">
                    {me.user.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="hidden text-[#E8ECF2] sm:inline">{me.user.name.split(" ")[0]}</span>
                <button type="button" onClick={signOut} className="min-h-11 rounded-full px-3 text-[#A3ACBD] hover:text-white">
                  Sign out
                </button>
              </div>
            ) : (
              <a
                key="signin"
                href="/api/auth/google"
                className="slide-up-sm flex min-h-11 items-center gap-2 rounded-full bg-[#E8ECF2] px-4 font-sans text-sm font-semibold text-[#0B0D12] transition-transform hover:-translate-y-0.5"
              >
                <svg aria-hidden width="16" height="16" viewBox="0 0 48 48">
                  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 38.2 44 33 44 24c0-1.3-.1-2.4-.4-3.5z" />
                </svg>
                Sign in with Google
              </a>
            ))}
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
                components={{
                  // `node` is react-markdown's syntax-tree node; keep it off the DOM element.
                  a: ({ node, ...props }) => {
                    void node;
                    return <a {...props} target="_blank" rel="noopener noreferrer" />;
                  },
                  table: ({ node, ...props }) => {
                    void node;
                    return (
                      <div className="table-wrap">
                        <table {...props} />
                      </div>
                    );
                  },
                }}
              >
                {tidyMarkdown(answer)}
              </ReactMarkdown>
            </div>
          </section>
        )}
      </main>

      <footer className="relative z-10 flex justify-center gap-6 pb-6 font-mono text-[11px] text-[#6B7488]">
        <a href="/privacy" className="hover:text-[#A3ACBD]">Privacy</a>
        <a href="/terms" className="hover:text-[#A3ACBD]">Terms</a>
        <a href="https://github.com/Stuti1510/jarvis" target="_blank" rel="noopener noreferrer" className="hover:text-[#A3ACBD]">GitHub</a>
      </footer>

      {drawer && (
        <HistoryDrawer
          items={history}
          where={cloud ? "Saved to your account" : "Saved in this browser"}
          signInHint={Boolean(me?.features.login && me.features.db && !me.user)}
          onClose={() => setDrawer(false)}
          onOpen={openPast}
          onClear={clearHistory}
        />
      )}
    </div>
  );
}
