import { dbEnabled, upsertUser } from "@/lib/db";
import { cookieHeader, loginEnabled, sessionCookie, type SessionUser } from "@/lib/session";

function back(origin: string, error?: string, extraCookies: string[] = []) {
  const headers = new Headers({ Location: error ? `${origin}/?login_error=${encodeURIComponent(error)}` : `${origin}/` });
  headers.append("Set-Cookie", cookieHeader("jarvis_oauth_state", "", 0));
  for (const c of extraCookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

// Step 2 of Google sign-in: Google sends the user back here with a one-time code.
export async function GET(req: Request) {
  const reqUrl = new URL(req.url);
  const origin = process.env.APP_URL ?? reqUrl.origin;
  if (!loginEnabled()) return back(origin, "Login is not configured");

  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  const savedState = (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith("jarvis_oauth_state="))
    ?.slice("jarvis_oauth_state=".length);

  if (!code || !state || !savedState || decodeURIComponent(savedState) !== state) {
    return back(origin, "Sign-in expired, please try again");
  }

  try {
    // Exchange the code for tokens (server-to-server, the secret never reaches the browser).
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${origin}/api/auth/callback/google`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return back(origin, "Google rejected the sign-in");
    const { access_token } = await tokenRes.json();

    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!profileRes.ok) return back(origin, "Could not read your Google profile");
    const p = await profileRes.json();

    const user: SessionUser = { id: p.sub, email: p.email, name: p.name ?? p.email, picture: p.picture };
    if (dbEnabled()) await upsertUser(user);

    return back(origin, undefined, [sessionCookie(user)]);
  } catch {
    return back(origin, "Sign-in failed, please try again");
  }
}
