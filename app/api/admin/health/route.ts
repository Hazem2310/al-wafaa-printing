import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/server/auth";
import { readJSON, writeJSON, deleteBytes, storageMode } from "@/lib/server/storage";
import { failure, json, sameOrigin } from "@/lib/server/http";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    sameOrigin(request); await requireAdmin();
    const start = Date.now();
    const nonce = randomUUID();
    const key = "health/" + nonce;
    try {
      await writeJSON(key, { nonce });
      const result = await readJSON<{ nonce: string }>(key);
      if (result?.nonce !== nonce) throw new Error("STORAGE_VERIFY_FAILED");
      return json({ ok: true, mode: storageMode(), latencyMs: Date.now() - start });
    } finally {
      // Only the temporary probe created by this request is removed.
      await deleteBytes(key).catch(() => undefined);
    }
  } catch (error) { return failure(error); }
}
