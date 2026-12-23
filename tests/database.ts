import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
export async function database() {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
 create table auth.identities(user_id uuid,provider text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
 alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert,update,delete on storage.objects to authenticated;
 `);
  await db.exec(
    readFileSync("supabase/migrations/202611280001_platform.sql", "utf8"),
  );
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280002_scoring_and_event_controls.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280003_participants_and_zip.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280004_checkpoint_graders.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280005_pitch_panel.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280006_advisor_averages.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280007_checkpoint_viewers.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/202611280008_pptx_presentations.sql", "utf8"));
  return db;
}
if (process.argv[1]?.endsWith("database.ts")) {
  const db = await database();
  console.log("Migration and rubric seed execute successfully in PostgreSQL.");
  await db.close();
}
