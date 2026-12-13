export type AgentId = "researcher" | "planner" | "writer" | "memory";

export type AgentStatus = "idle" | "queued" | "working" | "done" | "error";

export type MissionEvent =
  | { type: "mission_start"; goal: string; mode: "live" | "demo" }
  | { type: "plan"; tasks: PlanTask[] }
  | { type: "agent_status"; agent: AgentId; status: AgentStatus; note?: string }
  | { type: "agent_log"; agent: AgentId; line: string }
  | { type: "agent_output"; agent: AgentId; output: string }
  | { type: "orchestrator"; status: string }
  | { type: "sources"; sources: { title: string; url: string; snippet: string }[] }
  | { type: "final"; answer: string }
  | { type: "saved" }
  | { type: "error"; message: string };

export interface PlanTask {
  id: string;
  agent: AgentId;
  input: string;
  dependsOn: string[];
}
