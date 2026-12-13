import { z } from "zod";
import { AGENTS } from "./agents";
import { callLLM, hasLLM } from "./llm";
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
- researcher: finds facts, topics, options
- memory: notes user preferences/constraints from the request
- planner: builds schedules or step-by-step plans (usually depends on researcher)
- writer: writes the final formatted answer (must depend on every other task)
Return ONLY JSON: {"tasks":[{"id":"t1","agent":"researcher","input":"...","dependsOn":[]}]}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function demoPlan(goal: string): PlanTask[] {
  return [
    { id: "t1", agent: "researcher", input: `Find the key topics for: ${goal}`, dependsOn: [] },
    { id: "t2", agent: "memory", input: `Recall preferences relevant to: ${goal}`, dependsOn: [] },
    { id: "t3", agent: "planner", input: `Build a plan for: ${goal}`, dependsOn: ["t1", "t2"] },
    { id: "t4", agent: "writer", input: `Write the final answer for: ${goal}`, dependsOn: ["t3"] },
  ];
}

const DEMO_LOGS: Record<AgentId, string[]> = {
  researcher: ["web_search: core topics", "web_search: common weak areas", "ranked 6 topics"],
  memory: ["memory.read: study hours", "found: prefers evenings"],
  planner: ["reading research + memory", "splitting into 6 days", "adding revision buffer"],
  writer: ["formatting as checklist", "adding tips"],
};

function demoOutput(agent: AgentId, goal: string): string {
  switch (agent) {
    case "researcher":
      return "- Topic 1: fundamentals\n- Topic 2: core concepts\n- Topic 3: practice problems\n- Weak area flagged: the hardest unit";
    case "memory":
      return "- Prefers studying in the evening\n- Likes short checklists";
    case "planner":
      return "Mon: fundamentals\nTue: core concepts\nWed: weak area (part 1)\nThu: weak area (part 2)\nFri: practice problems\nSat: full revision + mock test";
    case "writer":
      return `## Your plan: ${goal}\n\n- [ ] **Mon** – fundamentals\n- [ ] **Tue** – core concepts\n- [ ] **Wed** – weak area, part 1\n- [ ] **Thu** – weak area, part 2\n- [ ] **Fri** – practice problems\n- [ ] **Sat** – full revision + mock test\n\n_Demo mode: add an LLM_API_KEY on the server for real answers._`;
  }
}

async function makePlan(goal: string, live: boolean): Promise<PlanTask[]> {
  if (!live) return demoPlan(goal);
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
  return demoPlan(goal);
}

async function runTask(task: PlanTask, context: string, goal: string, live: boolean, emit: Emit): Promise<string> {
  emit({ type: "agent_status", agent: task.agent, status: "working", note: task.input });
  if (!live) {
    for (const line of DEMO_LOGS[task.agent]) {
      await sleep(700);
      emit({ type: "agent_log", agent: task.agent, line });
    }
    return demoOutput(task.agent, goal);
  }
  emit({ type: "agent_log", agent: task.agent, line: "thinking…" });
  const agent = AGENTS[task.agent];
  const prompt = `User request: ${goal}\n\nYour task: ${task.input}${context ? `\n\nResults from other agents:\n${context}` : ""}`;
  return callLLM(agent.systemPrompt, prompt);
}

export async function runMission(goal: string, emit: Emit): Promise<void> {
  const live = hasLLM();
  emit({ type: "mission_start", goal, mode: live ? "live" : "demo" });
  emit({ type: "orchestrator", status: "Planning" });

  const tasks = await makePlan(goal, live);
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
          const out = await runTask(t, context, goal, live, emit);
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
  const answer = writerTask ? outputs.get(writerTask.id)! : [...outputs.values()].join("\n\n");
  emit({ type: "final", answer });
  emit({ type: "orchestrator", status: "Done" });
}
