import { z } from "zod";
import { AGENTS } from "./agents";
import { callLLM, hasLLM } from "./llm";
import { searchProvider, searchWeb, toQuery, type Source } from "./search";
import type { AgentId, MissionEvent, PlanTask } from "./types";

type Emit = (e: MissionEvent) => void;

const MAX_TASKS = 6;

const PlanSchema = z.object({
  tasks: z
    .array(
      z.object({
        id: z.string().min(1),
        agent: z.enum(["researcher", "planner", "writer", "memory"]),
        input: z.string().min(1),
        dependsOn: z.array(z.string()).default([]),
      })
    )
    .min(1)
    .max(MAX_TASKS),
});

const ORCHESTRATOR_PROMPT = `You are the Orchestrator of Jarvis, a multi-agent assistant.
Break the user's request into 2-5 tasks for these agents:
- researcher: searches the web for facts, topics, options
- memory: notes user preferences/constraints from the request
- planner: builds schedules or step-by-step plans (usually depends on researcher)
- writer: writes the final formatted answer (must depend on every other task)
Return ONLY JSON: {"tasks":[{"id":"t1","agent":"researcher","input":"...","dependsOn":[]}]}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface MissionState {
  goal: string;
  live: boolean;
  sources: Source[];
}

function defaultPlan(goal: string): PlanTask[] {
  return [
    { id: "t1", agent: "researcher", input: `Find the key topics for: ${goal}`, dependsOn: [] },
    { id: "t2", agent: "memory", input: `Recall preferences relevant to: ${goal}`, dependsOn: [] },
    { id: "t3", agent: "planner", input: `Build a plan for: ${goal}`, dependsOn: ["t1", "t2"] },
    { id: "t4", agent: "writer", input: `Write the final answer for: ${goal}`, dependsOn: ["t3"] },
  ];
}

const DEMO_LOGS: Partial<Record<AgentId, string[]>> = {
  memory: ["memory.read: study hours", "found: prefers evenings"],
  planner: ["reading research + memory", "splitting into 6 days", "adding revision buffer"],
  writer: ["formatting as checklist", "adding sources"],
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Topics for the demo plan: real search result titles, padded with sensible defaults. */
function topics(state: MissionState): string[] {
  const fromSearch = state.sources.map((s) => s.title);
  const fallback = ["Fundamentals", "Core concepts", "Hardest unit, part 1", "Hardest unit, part 2", "Practice problems"];
  return [...fromSearch, ...fallback].slice(0, 5);
}

function sourcesMarkdown(sources: Source[]): string {
  if (!sources.length) return "";
  return "\n\n**Sources**\n\n" + sources.map((s) => `- [${s.title}](${s.url})`).join("\n");
}

function demoOutput(agent: AgentId, state: MissionState): string {
  const t = topics(state);
  switch (agent) {
    case "researcher":
      return state.sources.length
        ? state.sources.map((s) => `- **${s.title}**: ${s.snippet}`).join("\n")
        : "- No search results; using general topics";
    case "memory":
      return "- Prefers studying in the evening\n- Likes short checklists";
    case "planner":
      return [...t.map((x, i) => `${DAYS[i]}: ${x}`), "Sat: full revision + mock test"].join("\n");
    case "writer":
      return (
        `## Your plan: ${state.goal}\n\n` +
        t.map((x, i) => `- [ ] **${DAYS[i]}** – ${x}`).join("\n") +
        `\n- [ ] **Sat** – full revision + mock test` +
        sourcesMarkdown(state.sources) +
        `\n\n_Demo mode: topics come from a live web search; add an LLM_API_KEY on the server for fully written answers._`
      );
  }
}

async function makePlan(goal: string, live: boolean): Promise<PlanTask[]> {
  if (!live) return defaultPlan(goal);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await callLLM(ORCHESTRATOR_PROMPT, goal, { json: true });
      const parsed = PlanSchema.parse(JSON.parse(raw));
      const ids = new Set(parsed.tasks.map((t) => t.id));
      // Drop dependencies on tasks that don't exist so the loop can't deadlock.
      return parsed.tasks.map((t) => ({ ...t, dependsOn: t.dependsOn.filter((d) => ids.has(d) && d !== t.id) }));
    } catch {
      // retry once, then fall back to the safe default plan
    }
  }
  return defaultPlan(goal);
}

/** Call the LLM; if it fails, log why on the agent and fall back to the demo output. */
async function llmOrFallback(agent: AgentId, state: MissionState, emit: Emit, call: () => Promise<string>): Promise<string> {
  try {
    return await call();
  } catch (err) {
    const why = err instanceof Error ? err.message.replace("LLM request failed", "AI error") : "AI error";
    emit({ type: "agent_log", agent, line: `${why}, using fallback` });
    return demoOutput(agent, state);
  }
}

/** The Researcher's tool: search the web and report what it found. */
async function research(task: PlanTask, state: MissionState, emit: Emit): Promise<string> {
  const query = toQuery(task.input.replace(/^Find the key topics for:\s*/i, "")) || toQuery(state.goal);
  emit({ type: "agent_log", agent: "researcher", line: `${searchProvider()}.search "${query}"` });
  try {
    const found = await searchWeb(query);
    // Keep every source the Researcher found across tasks, without duplicates.
    for (const s of found) if (!state.sources.some((x) => x.url === s.url)) state.sources.push(s);
    emit({ type: "agent_log", agent: "researcher", line: `found ${found.length} sources` });
    emit({ type: "sources", sources: state.sources });
  } catch {
    emit({ type: "agent_log", agent: "researcher", line: "search unavailable, using own knowledge" });
  }
  if (!state.live) {
    await sleep(500);
    return demoOutput("researcher", state);
  }
  const results = state.sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.snippet} (${s.url})`).join("\n");
  return llmOrFallback("researcher", state, emit, () =>
    callLLM(
      AGENTS.researcher.systemPrompt + " Base your notes on the search results and cite them as [1], [2].",
      `User request: ${state.goal}\n\nYour task: ${task.input}\n\nSearch results:\n${results || "(none)"}`
    )
  );
}

async function runTask(task: PlanTask, context: string, state: MissionState, emit: Emit): Promise<string> {
  emit({ type: "agent_status", agent: task.agent, status: "working", note: task.input });
  if (task.agent === "researcher") return research(task, state, emit);

  if (!state.live) {
    for (const line of DEMO_LOGS[task.agent] ?? []) {
      await sleep(700);
      emit({ type: "agent_log", agent: task.agent, line });
    }
    return demoOutput(task.agent, state);
  }
  emit({ type: "agent_log", agent: task.agent, line: "thinking…" });
  const agent = AGENTS[task.agent];
  const prompt = `User request: ${state.goal}\n\nYour task: ${task.input}${context ? `\n\nResults from other agents:\n${context}` : ""}`;
  let failed = false;
  const out = await llmOrFallback(task.agent, state, emit, () =>
    callLLM(agent.systemPrompt, prompt).catch((e) => {
      failed = true;
      throw e;
    })
  );
  // The demo writer output already lists sources; only append them to real LLM answers.
  return task.agent === "writer" && !failed ? out + sourcesMarkdown(state.sources) : out;
}

export async function runMission(goal: string, emit: Emit): Promise<void> {
  const state: MissionState = { goal, live: hasLLM(), sources: [] };
  emit({ type: "mission_start", goal, mode: state.live ? "live" : "demo" });
  emit({ type: "orchestrator", status: "Planning" });

  const tasks = await makePlan(goal, state.live);
  emit({ type: "plan", tasks });
  for (const t of tasks) emit({ type: "agent_status", agent: t.agent, status: "queued" });

  const outputs = new Map<string, string>();
  const pending = new Map(tasks.map((t) => [t.id, t]));
  let rounds = 0;

  while (pending.size > 0) {
    if (++rounds > MAX_TASKS) throw new Error("Mission stopped: too many steps");
    const ready = [...pending.values()].filter((t) => t.dependsOn.every((d) => outputs.has(d)));
    if (ready.length === 0) throw new Error("Mission stopped: plan has a dependency loop");

    emit({ type: "orchestrator", status: `Running ${ready.map((t) => AGENTS[t.agent].name).join(" + ")}` });

    // Independent tasks run in parallel.
    await Promise.all(
      ready.map(async (t) => {
        const context = t.dependsOn.map((d) => `[${AGENTS[tasks.find((x) => x.id === d)!.agent].name}]\n${outputs.get(d)}`).join("\n\n");
        try {
          const out = await runTask(t, context, state, emit);
          outputs.set(t.id, out);
          emit({ type: "agent_output", agent: t.agent, output: out });
          emit({ type: "agent_status", agent: t.agent, status: "done" });
        } catch (err) {
          outputs.set(t.id, "(no result)");
          emit({ type: "agent_status", agent: t.agent, status: "error", note: err instanceof Error ? err.message : "failed" });
        }
        pending.delete(t.id);
      })
    );
  }

  emit({ type: "orchestrator", status: "Merging" });
  const writerTask = [...tasks].reverse().find((t) => t.agent === "writer");
  const answer = writerTask ? outputs.get(writerTask.id)! : [...outputs.values()].join("\n\n") + sourcesMarkdown(state.sources);
  emit({ type: "final", answer });
  emit({ type: "orchestrator", status: "Done" });
}
