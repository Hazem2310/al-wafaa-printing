import { getStore, type Store } from "@netlify/blobs";
import { mkdir, readFile, readdir, rename, writeFile, unlink, rmdir } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

export class StorageError extends Error {
  constructor(public code: string) { super(code); this.name = "StorageError"; }
}
export function storageMode() {
  const configured = process.env.CATALOG_STORAGE;
  if (configured === "local" && !process.env.NETLIFY && !process.env.SITE_ID) return "local";
  if (configured === "netlify" || process.env.NETLIFY || process.env.SITE_ID) return "netlify";
  if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") return "local";
  throw new StorageError("STORAGE_NOT_CONFIGURED");
}

// Bound SDK retries so failures surface as a helpful 503 before the platform's 502.
// Once aborted, no SDK retry may dispatch another network read or write.
async function blobs<T>(operation: (store: Store) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fetcher: typeof fetch = async (input, options) => {
    if (controller.signal.aborted) return new Response(null, { status: 499 });
    const signal = options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
    try { return await fetch(input, { ...options, cache: "no-store", signal }); }
    catch (error) {
      if (controller.signal.aborted) return new Response(null, { status: 499 });
      throw error;
    }
  };
  try {
    const context = process.env.CONTEXT;
    // Preserve the existing store name and preview namespace during this upgrade.
    const name = context && context !== "production" ? "al-wafaa-" + context : "al-wafaa-catalog";
    const options = { name, consistency: "strong" as const, fetch: fetcher };
    let store: Store;
    try { store = getStore(options); }
    catch (error) {
      const siteID = process.env.NETLIFY_SITE_ID || process.env.SITE_ID;
      const token = process.env.NETLIFY_BLOBS_TOKEN;
      if (!(error instanceof Error) || error.name !== "MissingBlobsEnvironmentError") throw error;
      if (!siteID || !token) throw new StorageError("STORAGE_CONTEXT_MISSING");
      store = getStore({ ...options, siteID, token });
    }
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new StorageError("STORAGE_TIMEOUT")); }, 5000);
    });
    return await Promise.race([operation(store), timeout]);
  } catch (error) {
    if (error instanceof StorageError) throw error;
    // Never log signed URLs, tokens, or authentication headers from SDK errors.
    throw new StorageError("STORAGE_UNAVAILABLE");
  } finally { if (timer) clearTimeout(timer); controller.abort(); }
}
function localPath(key: string) {
  if (!/^[a-zA-Z0-9_/-]+$/.test(key) || key.includes("..")) throw new Error("INVALID_KEY");
  const namespace = process.env.CATALOG_LOCAL_NAMESPACE || "main";
  if (!/^[a-zA-Z0-9_-]+$/.test(namespace)) throw new Error("INVALID_NAMESPACE");
  return path.join(process.cwd(), ".wafaa-data", namespace, key);
}
async function localRead(key: string) {
  try { return await readFile(localPath(key)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
async function localWrite(key: string, bytes: Uint8Array) {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  const temp = file + "-" + randomUUID();
  await writeFile(temp, bytes, { mode: 0o600 });
  await rename(temp, file);
}
export async function readBytes(key: string): Promise<Uint8Array | null> {
  if (storageMode() === "local") return localRead(key);
  return blobs(async store => {
    const value = await store.get(key, { type: "arrayBuffer" });
    return value ? new Uint8Array(value) : null;
  });
}
export async function writeBytes(key: string, bytes: Uint8Array) {
  if (storageMode() === "local") return localWrite(key, bytes);
  await blobs(store => store.set(key, new Blob([Buffer.from(bytes)])));
}
export async function deleteBytes(key: string) {
  if (storageMode() === "netlify") { await blobs(store => store.delete(key)); return; }
  try { await unlink(localPath(key)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
}
export async function readJSON<T>(key: string): Promise<T | null> {
  const bytes = await readBytes(key);
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) as T : null;
}
export async function writeJSON(key: string, value: unknown) { await writeBytes(key, new TextEncoder().encode(JSON.stringify(value))); }
export async function listKeys(prefix: string) {
  if (storageMode() === "netlify") return blobs(async store => (await store.list({ prefix: prefix + "/" })).blobs.map(blob => blob.key));
  try { return (await readdir(localPath(prefix))).filter(name => /^[a-zA-Z0-9_-]+$/.test(name)).map(name => prefix + "/" + name); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
}
export async function readVersionedJSON<T>(key: string): Promise<{ data: T | null; version: string | null }> {
  if (storageMode() === "netlify") return blobs(async store => {
    const record = await store.getWithMetadata(key, { type: "json" });
    return { data: (record?.data as T) || null, version: record?.etag || null };
  });
  const bytes = await localRead(key);
  return { data: bytes ? JSON.parse(bytes.toString()) as T : null, version: bytes ? createHash("sha256").update(bytes).digest("hex") : null };
}
export async function writeVersionedJSON(key: string, value: unknown, expectedVersion: string | null): Promise<boolean> {
  if (storageMode() === "netlify") return blobs(async store => {
    const result = await store.setJSON(key, value, expectedVersion === null ? { onlyIfNew: true } : { onlyIfMatch: expectedVersion });
    return result.modified;
  });
  // Local development serializes compare-and-swap even across Node processes.
  const lock = localPath(key) + ".lock";
  await mkdir(path.dirname(lock), { recursive: true });
  try { await mkdir(lock); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") return false; throw error; }
  try {
    const existing = await readVersionedJSON(key);
    if (existing.version !== expectedVersion) return false;
    await localWrite(key, new TextEncoder().encode(JSON.stringify(value)));
    return true;
  } finally { await rmdir(lock); }
}
