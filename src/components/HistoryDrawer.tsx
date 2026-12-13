"use client";

import { useEffect, useRef } from "react";

export interface HistoryItem {
  id: string;
  goal: string;
  answer: string;
  sources: { title: string; url: string; snippet: string }[];
  mode: "live" | "demo";
  at: string;
}

function when(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function HistoryDrawer({
  items,
  where,
  signInHint,
  onClose,
  onOpen,
  onClear,
}: {
  items: HistoryItem[];
  where: string;
  signInHint: boolean;
  onClose: () => void;
  onOpen: (item: HistoryItem) => void;
  onClear: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="Close history" onClick={onClose} className="backdrop-in absolute inset-0 bg-black/50" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Mission history"
        className="drawer-in absolute right-0 top-0 flex h-full w-full max-w-[400px] flex-col border-l border-[#1E2330] bg-[#0E1118]"
      >
        <div className="flex items-center justify-between border-b border-[#1E2330] px-5 py-4">
          <div>
            <div className="font-mono text-xs tracking-[0.16em] text-[var(--accent)]">HISTORY</div>
            <div className="text-sm text-[#A3ACBD]">{where}</div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#A3ACBD] hover:bg-[#1C2230] hover:text-white"
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {signInHint && (
          <a
            href="/api/auth/google"
            className="mx-3 mt-3 rounded-xl border border-[#262C3B] bg-[#121620] px-4 py-3 text-sm text-[#A3ACBD] hover:border-[var(--accent)]"
          >
            <span className="font-semibold text-[#E8ECF2]">Sign in with Google</span> to keep your missions on every device.
          </a>
        )}
        <div className="flex-1 overflow-y-auto p-3">
          {items.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-[#A3ACBD]">No missions yet. Launch one and it will appear here.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {items.map((item, i) => (
                <li key={item.id} className="slide-up-sm" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="w-full rounded-xl border border-[#1E2330] bg-[#121620] px-4 py-3 text-left transition-all hover:-translate-x-1 hover:border-[var(--accent)]"
                  >
                    <div className="line-clamp-2 text-sm font-medium text-[#E8ECF2]">{item.goal}</div>
                    <div className="mt-1 flex gap-3 font-mono text-[11px] text-[#A3ACBD]">
                      <span>{when(item.at)}</span>
                      <span>{item.mode}</span>
                      {item.sources.length > 0 && <span>{item.sources.length} sources</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#1E2330] p-3">
            <button
              type="button"
              onClick={onClear}
              className="min-h-11 w-full rounded-xl border border-[#3A2328] text-sm text-[#FF8A8A] hover:bg-[#2A1519]"
            >
              Clear history
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
