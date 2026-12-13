// Postgres (Supabase, Neon or Vercel Postgres) through the lightweight
// `postgres` driver. Off until DATABASE_URL is set; tables are created on
// first use, so there is no separate migration step to remember.

import postgres from "postgres";
import type { SessionUser } from "./session";

export interface SavedMission {
  id: string;
  goal: string;
  answer: string;
  sources: { title: string; url: string; snippet: string }[];
  mode: "live" | "demo";
  at: string;
}

type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { jarvisSql?: Sql; jarvisSchema?: Promise<void> };

export function dbEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

function sql(): Sql {
  if (!globalForDb.jarvisSql) {
    globalForDb.jarvisSql = postgres(process.env.DATABASE_URL!, {
      ssl: process.env.DATABASE_SSL === "false" ? false : "require", // hosted Postgres needs SSL; local dev may not
      max: 3, // serverless: keep the pool small
      idle_timeout: 20,
      prepare: false, // works with Supabase's transaction pooler
    });
  }
  return globalForDb.jarvisSql;
}

async function ensureSchema(): Promise<void> {
  if (!globalForDb.jarvisSchema) {
    const db = sql();
    globalForDb.jarvisSchema = (async () => {
      await db`
        create table if not exists users (
          id          text primary key,
          email       text not null,
          name        text not null,
          picture     text,
          created_at  timestamptz not null default now()
        )`;
      await db`
        create table if not exists missions (
          id          bigserial primary key,
          user_id     text not null references users(id) on delete cascade,
          goal        text not null,
          answer      text not null,
          sources     jsonb not null default '[]',
          mode        text not null,
          created_at  timestamptz not null default now()
        )`;
      await db`create index if not exists missions_user_created on missions (user_id, created_at desc)`;
    })().catch((err) => {
      globalForDb.jarvisSchema = undefined; // try again on the next request
      throw err;
    });
  }
  return globalForDb.jarvisSchema;
}

export async function upsertUser(u: SessionUser): Promise<void> {
  await ensureSchema();
  await sql()`
    insert into users (id, email, name, picture) values (${u.id}, ${u.email}, ${u.name}, ${u.picture ?? null})
    on conflict (id) do update set email = excluded.email, name = excluded.name, picture = excluded.picture`;
}

export async function saveMission(userId: string, m: Omit<SavedMission, "id" | "at">): Promise<void> {
  await ensureSchema();
  await sql()`
    insert into missions (user_id, goal, answer, sources, mode)
    values (${userId}, ${m.goal}, ${m.answer}, ${sql().json(m.sources)}, ${m.mode})`;
}

export async function listMissions(userId: string, limit = 30): Promise<SavedMission[]> {
  await ensureSchema();
  const rows = await sql()`
    select id, goal, answer, sources, mode, created_at
    from missions where user_id = ${userId}
    order by created_at desc limit ${limit}`;
  return rows.map((r) => ({
    id: String(r.id),
    goal: r.goal,
    answer: r.answer,
    sources: r.sources,
    mode: r.mode,
    at: new Date(r.created_at).toISOString(),
  }));
}

export async function deleteMissions(userId: string): Promise<void> {
  await ensureSchema();
  await sql()`delete from missions where user_id = ${userId}`;
}
