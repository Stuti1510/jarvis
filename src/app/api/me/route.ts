import { dbEnabled } from "@/lib/db";
import { currentModel, hasLLM, provider } from "@/lib/llm";
import { getUser, loginEnabled } from "@/lib/session";

// Who is signed in, and which optional features this server has switched on.
export async function GET(req: Request) {
  return Response.json(
    {
      user: getUser(req),
      features: { login: loginEnabled(), db: dbEnabled(), llm: hasLLM() ? provider().name : false,
        model: hasLLM() ? currentModel() : null, search: process.env.TAVILY_API_KEY ? "tavily" : "wikipedia" },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
