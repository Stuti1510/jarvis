import { cookieHeader, loginEnabled, randomState } from "@/lib/session";

// Step 1 of Google sign-in: send the browser to Google's consent screen.
export async function GET(req: Request) {
  if (!loginEnabled()) {
    return Response.json({ error: "Google login is not configured on this server" }, { status: 503 });
  }
  const origin = process.env.APP_URL ?? new URL(req.url).origin;
  const state = randomState(); // CSRF protection: checked again in the callback

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", `${origin}/api/auth/callback/google`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");

  const headers = new Headers({ Location: url.toString() });
  headers.append("Set-Cookie", cookieHeader("jarvis_oauth_state", state, 600));
  return new Response(null, { status: 302, headers });
}
