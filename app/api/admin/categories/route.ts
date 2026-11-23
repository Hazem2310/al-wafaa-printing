import { randomUUID } from "node:crypto";
import { z } from "zod";
import { categorySchema } from "@/lib/catalog";
import { requireAdmin } from "@/lib/server/auth";
import { catalogData, saveCategory, reorderCategories } from "@/lib/server/catalog";
import { ApiError, failure, json, readBody, sameOrigin } from "@/lib/server/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await requireAdmin(); return json({ categories: (await catalogData(true)).categories }); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request); await requireAdmin();
    const parsed = categorySchema.safeParse(await readBody(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
    const key = request.headers.get("Idempotency-Key") || randomUUID();
    if (!/^[a-f0-9-]{36}$/.test(key)) throw new ApiError(400, "معرّف الطلب غير صالح");
    const category = await saveCategory({ ...parsed.data, id: "cat-" + key }, true);
    return json({ category }, 201);
  } catch (error) { return failure(error); }
}
export async function PATCH(request: Request) {
  try {
    sameOrigin(request); await requireAdmin();
    const parsed = z.object({ ids: z.array(z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)).max(200) }).safeParse(await readBody(request));
    if (!parsed.success) throw new ApiError(400, "ترتيب غير صالح");
    return json(await reorderCategories(parsed.data.ids));
  } catch (error) { return failure(error); }
}
