// One swappable LLM function. Works with any OpenAI-compatible chat API.
// Set LLM_API_KEY on the server; the provider is picked from the key's prefix
// (Groq, OpenAI, Gemini, OpenRouter) unless LLM_BASE_URL / LLM_MODEL override it.

function apiKey(): string | undefined {
  // Environment variable names are case-sensitive; accept a lowercase name too.
  return process.env.LLM_API_KEY ?? process.env.llm_api_key;
}

interface Provider {
  name: string;
  baseUrl: string;
  model: string;
}

export function provider(): Provider {
  const key = apiKey() ?? "";
  let p: Provider;
  if (key.startsWith("gsk_")) p = { name: "groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" };
  else if (key.startsWith("sk-or-")) p = { name: "openrouter", baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free" };
  else if (key.startsWith("AIza")) p = { name: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" };
  else if (key.startsWith("sk-")) p = { name: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" };
  else p = { name: "groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" };
  return {
    name: process.env.LLM_BASE_URL ? "custom" : p.name,
    baseUrl: process.env.LLM_BASE_URL ?? p.baseUrl,
    model: process.env.LLM_MODEL ?? p.model,
  };
}

export function hasLLM(): boolean {
  return Boolean(apiKey());
}

export async function callLLM(
  system: string,
  user: string,
  opts: { json?: boolean; timeoutMs?: number } = {}
): Promise<string> {
  const { baseUrl, model } = provider();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey()}`,
      },
      body: JSON.stringify({
        model,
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
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("LLM returned an empty answer");
    return text;
  } finally {
    clearTimeout(timer);
  }
}
