import { dbEnabled, deleteMissions, listMissions } from "@/lib/db";
import { getUser } from "@/lib/session";

// The signed-in user's saved missions.
export async function GET(req: Request) {
  const user = getUser(req);
  if (!user) return Response.json({ error: "Sign in to see saved missions" }, { status: 401 });
  if (!dbEnabled()) return Response.json({ error: "No database configured" }, { status: 503 });
  try {
    return Response.json({ missions: await listMissions(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load missions" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const user = getUser(req);
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  if (!dbEnabled()) return Response.json({ error: "No database configured" }, { status: 503 });
  try {
    await deleteMissions(user.id);
    return new Response(null, { status: 204 });
  } catch {
    return Response.json({ error: "Could not clear missions" }, { status: 500 });
  }
}
