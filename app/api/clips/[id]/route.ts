import { requireAdmin } from "@/lib/server/auth";
import { ApiError, failure, json, limitedBody, sameOrigin } from "@/lib/server/http";
import { readBytes, readJSON, writeBytes, writeJSON } from "@/lib/server/storage";
import { videoChunk, videoLimit } from "@/lib/catalog";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
async function prefix(ctx: Context) {
  const {id} = await ctx.params;
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new ApiError(404,"فيديو غير موجود");
  return "clips/" + id;
}

export async function POST(req: Request, ctx: Context) {
  try {
    sameOrigin(req);
    await requireAdmin();
    const key = await prefix(ctx);
    const params = new URL(req.url).searchParams;
    const size = Number(params.get("size"));
    const offset = Number(params.get("offset"));
    if (!Number.isSafeInteger(size) || size < 12 || size > videoLimit ||
        !Number.isSafeInteger(offset) || offset < 0 || offset >= size || offset % videoChunk)
      throw new ApiError(400,"حجم الفيديو غير صالح");
    const bytes = await limitedBody(req,videoChunk);
    if (bytes.length !== Math.min(videoChunk,size-offset) ||
        (!offset && bytes.toString("ascii",4,8) !== "ftyp"))
      throw new ApiError(400,"اختر ملف MP4 صالح");
    const progress = await readJSON<{size:number; next:number}>(key+"/state");
    if ((progress?.next ?? 0) !== offset || (progress && progress.size !== size))
      throw new ApiError(409,"أعد اختيار الفيديو للرفع من جديد");
    await writeBytes(key+"/"+offset,bytes);
    await writeJSON(key+"/state",{size,next:offset+bytes.length});
    return json({ok:true});
  } catch (error) { return failure(error); }
}

// Serve one bounded byte range per request, including seeks from mobile players.
export async function GET(req: Request, ctx: Context) {
  try {
    const key = await prefix(ctx);
    const state = await readJSON<{size:number;next:number}>(key+"/state");
    if (!state || state.next !== state.size) return new Response(null,{status:404});
    const size = state.size;
    const range = req.headers.get("range");
    const match = range?.match(/^bytes=(\d*)-(\d*)$/);
    const start = match && !match[1] ? Math.max(0,size-Number(match[2])) : Number(match?.[1] || 0);
    const offset = Math.floor(start/videoChunk)*videoChunk;
    const end = Math.min(size-1,offset+videoChunk-1,match?.[1] && match[2] ? Number(match[2]) : size-1);
    if ((range && !match) || start > end) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+size}});
    const bytes = await readBytes(key+"/"+offset);
    if (!bytes) return new Response(null,{status:404});
    const partial = !!range || end < size-1;
    const headers = new Headers({"Content-Type":"video/mp4","Accept-Ranges":"bytes",
      "Content-Length":String(end-start+1),"Cache-Control":"private, max-age=86400",
      "X-Content-Type-Options":"nosniff"});
    if (partial) headers.set("Content-Range","bytes "+start+"-"+end+"/"+size);
    return new Response(Buffer.from(bytes.subarray(start-offset,end-offset+1)),{status:partial?206:200,headers});
  } catch(error) { return failure(error); }
}
