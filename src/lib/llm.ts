// One swappable LLM function. Works with any OpenAI-compatible chat API
// (Groq, OpenAI, Together, OpenRouter, Gemini's OpenAI endpoint...).
// Set LLM_API_KEY (and optionally LLM_BASE_URL, LLM_MODEL) on the server.

const BASE_URL = process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1";
const MODEL = process.env.LLM_MODEL ?? "llama-3.3-70b-versatile";

export function hasLLM(): boolean {
  return Boolean(process.env.LLM_API_KEY);
}

export async function callLLM(
  system: string,
  user: string,
  opts: { json?: boolean; timeoutMs?: number } = {}
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`LLM request failed (${res.status})`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content ?? "";
  } finally {
    clearTimeout(timer);
  }
}
