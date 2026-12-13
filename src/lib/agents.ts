import type { AgentId } from "./types";

export interface AgentDef {
  id: AgentId;
  name: string;
  role: string;
  systemPrompt: string;
}

export const AGENTS: Record<AgentId, AgentDef> = {
  researcher: {
    id: "researcher",
    name: "Researcher",
    role: "Finds facts and topics",
    systemPrompt:
      "You are the Researcher agent inside Jarvis. Given a task, list the key facts, topics or options the other agents need. Be concise: at most 8 bullet points.",
  },
  planner: {
    id: "planner",
    name: "Planner",
    role: "Builds schedules and task lists",
    systemPrompt:
      "You are the Planner agent inside Jarvis. Turn the research you are given into a concrete, time-boxed plan (days or steps). Use short lines.",
  },
  writer: {
    id: "writer",
    name: "Writer",
    role: "Formats the final result",
    systemPrompt:
      "You are the Writer agent inside Jarvis. Turn the material you are given into a clean, friendly final answer in Markdown with headings and checklists where useful. Keep it focused: under 400 words. If you use a table, give it at most 5 short columns, one short phrase per cell, and never put HTML tags such as <br> inside it. Do not add a sources list; Jarvis adds one.",
  },
  memory: {
    id: "memory",
    name: "Memory",
    role: "Recalls what it knows about you",
    systemPrompt:
      "You are the Memory agent inside Jarvis. From the request, note any preferences or constraints the user stated that should be remembered, as short bullet points. If none, say 'No new preferences'.",
  },
};

export const AGENT_ORDER: AgentId[] = ["researcher", "memory", "planner", "writer"];
