import { randomUUID } from "node:crypto";
import { productSchema } from "@/lib/catalog";
import { requireAdmin } from "@/lib/server/auth";
import { catalogData, saveProduct } from "@/lib/server/catalog";
import { ApiError, failure, json, readBody, sameOrigin } from "@/lib/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() { try { await requireAdmin(); return json(await catalogData(true)); } catch (error) { return failure(error); } }
export async function POST(request: Request) {
  try {
    sameOrigin(request); await requireAdmin();
    const parsed = productSchema.safeParse(await readBody(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
    const key = request.headers.get("Idempotency-Key") || randomUUID();
    if (!/^[a-f0-9-]{36}$/.test(key)) throw new ApiError(400, "معرّف الطلب غير صالح");
    const item = { ...parsed.data, id: key, updatedAt: new Date().toISOString() };
    const saved = await saveProduct(item, true); return json({ item: saved }, 201);
  } catch (error) { return failure(error); }
}
