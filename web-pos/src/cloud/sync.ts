import { BUCKET, DB_FILE, supabase } from "./supabase";

/**
 * Keeps the whole SQLite file in the user's private Supabase Storage folder
 * (path: <user id>/main.sqlite). Last save wins: if two devices change data at
 * the same time, the later upload replaces the earlier one.
 */

export type SyncStatus = "off" | "idle" | "saving" | "saved" | "offline" | "error";

let status: SyncStatus = "off";
let lastError = "";
const listeners = new Set<(s: SyncStatus, detail: string) => void>();

function setStatus(s: SyncStatus, detail = "") {
  status = s;
  lastError = detail;
  listeners.forEach((fn) => fn(s, detail));
}

export function syncStatus(): { status: SyncStatus; detail: string } {
  return { status, detail: lastError };
}

export function onSyncChange(fn: (s: SyncStatus, detail: string) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

function filePath(uid: string) {
  return `${uid}/${DB_FILE}`;
}

/** Returns the saved database bytes for this user, or null if none exist yet. */
export async function downloadDatabase(uid: string): Promise<Uint8Array | null> {
  if (!supabase) return null;
  const { data: files, error: listError } = await supabase.storage.from(BUCKET).list(uid, { search: DB_FILE });
  if (listError) throw listError;
  if (!files || !files.some((f) => f.name === DB_FILE)) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(filePath(uid));
  if (error) throw error;
  return new Uint8Array(await data.arrayBuffer());
}

let uploading = false;
let pending: Uint8Array | null = null;

/** Uploads the newest bytes. Only one upload runs at a time; the latest version is always sent last. */
export function queueUpload(uid: string, bytes: Uint8Array) {
  pending = bytes;
  if (!uploading) void runUploads(uid);
}

async function runUploads(uid: string) {
  if (!supabase) return;
  uploading = true;
  try {
    while (pending) {
      const bytes = pending;
      pending = null;
      setStatus("saving");
      const { error } = await supabase.storage.from(BUCKET).upload(filePath(uid), new Blob([new Uint8Array(bytes)]), {
        upsert: true,
        contentType: "application/octet-stream",
        cacheControl: "no-cache",
      });
      if (error) {
        const offline = typeof navigator !== "undefined" && !navigator.onLine;
        setStatus(offline ? "offline" : "error", error.message);
      } else {
        setStatus("saved");
      }
    }
  } finally {
    uploading = false;
  }
}

export function markOffline(detail = "") {
  setStatus("offline", detail);
}

export function markIdle() {
  setStatus("idle");
}
