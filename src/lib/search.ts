// Web search for the Researcher agent.
// - With TAVILY_API_KEY set: Tavily's search API (built for AI agents).
// - Without a key: Wikipedia's free search API, so the demo still uses real data.

export interface Source {
  title: string;
  url: string;
  snippet: string;
}

const STOPWORDS = new Set(
  "a an the and or for to of in on at by with my me i we our you your this that these those is are be can could would should please help make plan create give write tell show list find explain about week weeks today tomorrow day days next some best good how what why when which revision revise revising study studying prepare preparation prep exam exams test tests notes schedule timetable syllabus learn learning practice quick short simple".split(
    " "
  )
);

/** Turn a chatty request into a short search query. */
export function toQuery(goal: string): string {
  const words = goal
    .replace(/[^\p{L}\p{N}\s+#.-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w.toLowerCase()));
  return (words.length ? words : goal.split(/\s+/)).slice(0, 6).join(" ");
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#039;/g, "'").replace(/\s+/g, " ").trim();
}

async function fetchJson(url: string, init: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`Search failed (${res.status})`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function tavily(query: string): Promise<Source[]> {
  const data = await fetchJson("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, max_results: 5, search_depth: "basic" }),
  });
  return (data.results ?? []).map((r: { title: string; url: string; content: string }) => ({
    title: r.title,
    url: r.url,
    snippet: (r.content ?? "").slice(0, 240),
  }));
}

async function wikipedia(query: string): Promise<Source[]> {
  const url =
    "https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=5&origin=*&srsearch=" +
    encodeURIComponent(query);
  const data = await fetchJson(url, {
    headers: { "User-Agent": "JarvisStudentProject/1.0 (https://github.com/Stuti1510/jarvis)" },
  });
  return (data.query?.search ?? []).map((r: { title: string; snippet: string }) => ({
    title: r.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
    snippet: stripHtml(r.snippet),
  }));
}

export function searchProvider(): "tavily" | "wikipedia" {
  return process.env.TAVILY_API_KEY ? "tavily" : "wikipedia";
}

export async function searchWeb(query: string): Promise<Source[]> {
  if (process.env.TAVILY_API_KEY) {
    try {
      return await tavily(query);
    } catch {
      // fall through to Wikipedia
    }
  }
  return wikipedia(query);
}
