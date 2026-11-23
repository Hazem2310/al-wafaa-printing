"use client";
export class AdminRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function adminApi(url: string, options: RequestInit = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 22000);
  try {
    const response = await fetch(url, { ...options, cache: "no-store", signal: controller.signal });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { throw new AdminRequestError("الخادم لم يرسل ردًا صالحًا (HTTP " + response.status + "). حدّث الصفحة وافحص آخر نشر على Netlify.", response.status); }
    if (!response.ok) throw new AdminRequestError((data.error || "تعذر تأكيد العملية") + (data.code ? " [" + data.code + "]" : ""), response.status);
    return data;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("انتهى وقت الانتظار. تعذر تأكيد الحفظ؛ حدّث القائمة قبل إعادة المحاولة.");
    if (error instanceof TypeError) throw new Error("تعذر الاتصال بالموقع. افحص الإنترنت ثم حدّث القائمة.");
    throw error;
  } finally { clearTimeout(timer); }
}
export async function uploadPhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("اختر JPG أو PNG أو WebP. لصورة HEIC احفظ نسخة JPEG أولًا.");
  if (file.size > 25 * 1024 * 1024) throw new Error("الصورة كبيرة جدًا. الحد قبل التجهيز 25 MB.");
  const localUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("تعذر قراءة الصورة")); image.src = localUrl; });
    const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("المتصفح لا يدعم تجهيز الصور");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Keep transparency and the whole image; never crop the product.
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error("تعذر تجهيز الصورة")), "image/webp", .88));
    if (blob.size > 3 * 1024 * 1024) throw new Error("الصورة أكبر من الحد بعد التجهيز. جرّب تصدير نسخة أصغر.");
    const body = new FormData();
    body.append("file", blob, "product.webp");
    const data = await adminApi("/api/admin/upload", { method: "POST", body });
    return data.url as string;
  } finally { URL.revokeObjectURL(localUrl); }
}
