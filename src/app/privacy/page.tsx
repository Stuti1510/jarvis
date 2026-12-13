import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy — Jarvis" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="13 December 2026">
      <p>
        Jarvis is a student project by Stuti Shah. This page explains what it stores and why. Questions:{" "}
        <a className="text-[var(--accent)] underline" href="mailto:stuti.shah1507@gmail.com">
          stuti.shah1507@gmail.com
        </a>
        .
      </p>
      <h2 className="text-xl font-semibold text-[#E8ECF2]">Without signing in</h2>
      <p>
        Your missions are sent to the server only to be answered, and your history is kept in your own browser
        (localStorage). Nothing is stored on the server.
      </p>
      <h2 className="text-xl font-semibold text-[#E8ECF2]">If you sign in with Google</h2>
      <p>
        Jarvis receives your Google account ID, name, email address and profile picture, and nothing else. It never sees
        your Google password and cannot access your Gmail, Drive or any other Google data. These details and your
        missions (the request, the answer and its sources) are stored in a Postgres database so your history follows
        you across devices. A signed, HttpOnly cookie keeps you signed in for up to 30 days.
      </p>
      <h2 className="text-xl font-semibold text-[#E8ECF2]">Services Jarvis uses</h2>
      <p>
        Requests are processed by an AI model provider (Groq) and web search (Wikipedia, or Tavily). The app runs on
        Vercel and the database on Neon. Your data is not sold or used for advertising.
      </p>
      <h2 className="text-xl font-semibold text-[#E8ECF2]">Deleting your data</h2>
      <p>
        Use “Clear history” in the History panel to delete all your saved missions. To have your account record removed
        as well, email the address above.
      </p>
      <p>
        Jarvis&apos;s use of information received from Google APIs adheres to the Google API Services User Data Policy,
        including the Limited Use requirements.
      </p>
    </LegalPage>
  );
}
