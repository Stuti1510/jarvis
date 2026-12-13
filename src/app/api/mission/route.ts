import { z } from "zod";
import { dbEnabled, saveMission, upsertUser } from "@/lib/db";
import { runMission } from "@/lib/orchestrator";
import { getUser } from "@/lib/session";
import type { MissionEvent } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({ goal: z.string().trim().min(3).max(500) });

// Simple per-instance rate limit. Swap for Upstash Redis to share it across instances.
const hits = new Map<string, { count: number; reset: number }>();
const LIMIT = 20;
const WINDOW_MS = 24 * 60 * 60 * 1000;

function allowed(key: string): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { count: 1, reset: now + WINDOW_MS });
    return true;
  }
  h.count += 1;
  return h.count <= LIMIT;
}

export async function POST(req: Request) {
  const user = getUser(req);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!allowed(user ? `user:${user.id}` : `ip:${ip}`)) {
    return Response.json({ error: "Daily mission limit reached" }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Send { goal: string } (3-500 characters)" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let mode: "live" | "demo" = "demo";
      let sources: { title: string; url: string; snippet: string }[] = [];
      const emit = (e: MissionEvent) => {
        if (e.type === "mission_start") mode = e.mode;
        if (e.type === "sources") sources = e.sources;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      try {
        let answer = "";
        await runMission(parsed.data.goal, (e) => {
          if (e.type === "final") answer = e.answer;
          emit(e);
        });
        if (user && dbEnabled() && answer) {
          try {
            await upsertUser(user); // covers sessions that started before the database existed
            await saveMission(user.id, { goal: parsed.data.goal, answer, sources, mode });
            emit({ type: "saved" });
          } catch {
            // Saving failed: the user still has the answer on screen.
          }
        }
      } catch (err) {
        emit({ type: "error", message: err instanceof Error ? err.message : "Mission failed" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
