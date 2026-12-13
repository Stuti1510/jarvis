// One swappable LLM function. Works with any OpenAI-compatible chat API.
// Set LLM_API_KEY on the server; the provider is picked from the key's prefix
// (Groq, OpenAI, Gemini, OpenRouter) unless LLM_BASE_URL / LLM_MODEL override it.
// Providers retire models often, so if the preferred model is gone we ask the
// provider which models exist and switch to the best available one.

function apiKey(): string | undefined {
  // Environment variable names are case-sensitive; accept a lowercase name too.
  return process.env.LLM_API_KEY ?? process.env.llm_api_key;
}

interface Provider {
  name: string;
  baseUrl: string;
  model: string;
  /** Preference order used when the default model is unavailable. */
  prefer: RegExp[];
}

const CHAT_PREFS = [/llama-3\.3-70b/i, /gpt-oss-120b/i, /llama-4/i, /llama-3\.1-70b/i, /qwen/i, /gpt-oss/i, /llama/i, /mixtral/i, /gemma/i];

export function provider(): Provider {
  const key = apiKey() ?? "";
  let p: Provider;
  if (key.startsWith("sk-or-"))
    p = { name: "openrouter", baseUrl: "https://openrouter.ai/api/v1", model: "meta-llama/llama-3.3-70b-instruct:free", prefer: [/:free$/i, ...CHAT_PREFS] };
  else if (key.startsWith("AIza"))
    p = { name: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash", prefer: [/gemini-.*flash(?!.*(image|tts|audio|live))/i, /gemini/i] };
  else if (key.startsWith("sk-") && !key.startsWith("sk-ant-"))
    p = { name: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", prefer: [/gpt-4o-mini/i, /gpt-4\.1-mini/i, /gpt-.*mini/i, /gpt-4o/i] };
  else p = { name: "groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", prefer: CHAT_PREFS };
  return {
    ...p,
    name: process.env.LLM_BASE_URL ? "custom" : p.name,
    baseUrl: process.env.LLM_BASE_URL ?? p.baseUrl,
    model: process.env.LLM_MODEL ?? p.model,
  };
}

export function hasLLM(): boolean {
  return Boolean(apiKey());
}

// Model chosen after discovery, remembered for the life of the server instance.
const g = globalThis as unknown as { jarvisModel?: string };

export function currentModel(): string {
  return g.jarvisModel ?? provider().model;
}

class LLMError extends Error {
  constructor(public status: number, detail: string) {
    super(`LLM request failed (${status}${detail ? `: ${detail}` : ""})`);
  }
}

async function providerMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const msg = body?.error?.message ?? body?.message ?? "";
    return String(msg).slice(0, 90);
  } catch {
    return "";
  }
}

/** Ask the provider which models exist and pick the best chat model. */
async function discoverModel(): Promise<string | null> {
  const { baseUrl, prefer } = provider();
  try {
    const res = await fetch(`${baseUrl}/models`, { headers: { Authorization: `Bearer ${apiKey()}` } });
    if (!res.ok) return null;
    const data = await res.json();
    const ids: string[] = (data.data ?? data.models ?? [])
      .map((m: { id?: string; name?: string }) => (m.id ?? m.name ?? "").replace(/^models\//, ""))
      .filter((id: string) => id && !/whisper|tts|embed|guard|vision-only|audio|image|moderation/i.test(id));
    for (const re of prefer) {
      const hit = ids.find((id) => re.test(id));
      if (hit) return hit;
    }
    return ids[0] ?? null;
  } catch {
    return null;
  }
}

async function request(model: string, system: string, user: string, opts: { json?: boolean; timeoutMs?: number }): Promise<string> {
  const { baseUrl } = provider();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey()}` },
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
    if (!res.ok) throw new LLMError(res.status, await providerMessage(res));
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("LLM returned an empty answer");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function callLLM(system: string, user: string, opts: { json?: boolean; timeoutMs?: number } = {}): Promise<string> {
  try {
    return await request(currentModel(), system, user, opts);
  } catch (err) {
    // 404 / 400 "model not found or decommissioned": find a model that exists and retry once.
    const modelGone =
      err instanceof LLMError && (err.status === 404 || (err.status === 400 && /model/i.test(err.message)));
    if (!modelGone || process.env.LLM_MODEL) throw err;
    const found = await discoverModel();
    if (!found || found === currentModel()) throw err;
    g.jarvisModel = found;
    return request(found, system, user, opts);
  }
}
