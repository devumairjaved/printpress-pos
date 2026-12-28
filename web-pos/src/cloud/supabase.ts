import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase is optional. Without VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY the
 * app runs offline, with data only in this browser (as before).
 * The anon key is public by design: data safety comes from login and Storage policies.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const CLOUD_ENABLED = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = CLOUD_ENABLED
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

/** Private Storage bucket that holds one database file per user. */
export const BUCKET = "pos-data";
export const DB_FILE = "main.sqlite";
