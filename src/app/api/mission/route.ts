import { z } from "zod";
import { runMission } from "@/lib/orchestrator";
import type { MissionEvent } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({ goal: z.string().trim().min(3).max(500) });

// Simple per-instance rate limit. Swap for Upstash Redis when you add auth.
const hits = new Map<string, { count: number; reset: number }>();
const LIMIT = 20;
const WINDOW_MS = 24 * 60 * 60 * 1000;

function allowed(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return true;
  }
  h.count += 1;
  return h.count <= LIMIT;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!allowed(ip)) {
    return Response.json({ error: "Daily mission limit reached" }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Send { goal: string } (3-500 characters)" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: MissionEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        await runMission(parsed.data.goal, emit);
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
