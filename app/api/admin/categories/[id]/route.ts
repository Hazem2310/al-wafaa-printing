import { categorySchema } from "@/lib/catalog";
import { requireAdmin } from "@/lib/server/auth";
import { deleteCategory, saveCategory } from "@/lib/server/catalog";
import { ApiError, failure, json, readBody, sameOrigin } from "@/lib/server/http";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
async function target(context: Context) {
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new ApiError(400, "قسم غير صالح");
  return id;
}
export async function PUT(request: Request, context: Context) {
  try {
    sameOrigin(request); await requireAdmin();
    const id = await target(context);
    const parsed = categorySchema.safeParse(await readBody(request));
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
    return json({ category: await saveCategory({ ...parsed.data, id }) });
  } catch (error) { return failure(error); }
}
export async function DELETE(request: Request, context: Context) {
  try { sameOrigin(request); await requireAdmin(); return json(await deleteCategory(await target(context))); }
  catch (error) { return failure(error); }
}
