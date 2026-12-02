import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { env } from "./env";

let client: SupabaseClient | null = null;

/**
 * Service client (secret key, bypasses RLS). Server-only: used for public reads
 * that are mapped to DTOs, and for validated public writes (leads, events).
 */
export function serviceDb(): SupabaseClient {
  client ??= createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export function publicMediaUrl(path: string): string {
  return `${env.supabaseUrl}/storage/v1/object/public/media/${path.split("/").map(encodeURIComponent).join("/")}`;
}
