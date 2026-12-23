"use client";
import "./admin.css";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Film, Check, ChevronDown, ChevronUp, Eye, EyeOff, FolderPlus, Folders, Grid2X2, ImagePlus, LogOut, Pencil, Plus, RefreshCw, RotateCw, Save, Search, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { ProductArt } from "@/components/product-art";
import { videoChunk, videoLimit, videoSource, categories as defaults, groups, photoBackgrounds, type CatalogCategory, type CategoryInput, type Product, type ProductInput } from "@/lib/catalog";
import { adminApi as api, AdminRequestError, uploadPhoto } from "@/lib/admin-client";

const emptyProduct: ProductInput = { titleAr: "", titleHe: "", descriptionAr: "", descriptionHe: "", category: "gifts", weddingGroup: "all", image: "", mockup: "gift", demo: false, visible: false, dimensions: "", background: "light", rotation: 0 };
const emptyCategory: CategoryInput = { ar: "", he: "", mockup: "gift", visible: true, order: 0 };
type Auth = { authenticated: boolean; configured: boolean };
type BatchPhoto = { id: string; file: File; preview: string; title: string; status: "ready" | "working" | "done" | "error"; url?: string; error?: string };

export default function AdminPage() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [tab, setTab] = useState<"products" | "categories" | "batch">("products");
  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>(defaults);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [health, setHealth] = useState("");
  const [form, setForm] = useState<ProductInput>(emptyProduct);
  const [editing, setEditing] = useState<Product | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryInput>(emptyCategory);
  const [editingCategory, setEditingCategory] = useState<CatalogCategory | null>(null);
  const [filter, setFilter] = useState("all");
  const [visibility, setVisibility] = useState("all");
  const [query, setQuery] = useState("");
  const [batch, setBatch] = useState<BatchPhoto[]>([]);
  const [batchCategory, setBatchCategory] = useState("gifts");
  const [batchBackground, setBatchBackground] = useState<ProductInput["background"]>("light");
  const [batchVisible, setBatchVisible] = useState(false);
  const [hasLegacy, setHasLegacy] = useState(false);
  const productRequestId = useRef("");
  const categoryRequestId = useRef("");
  const previewUrls = useRef<string[]>([]);
  const editor = useRef<HTMLFormElement>(null);
  const categoryEditor = useRef<HTMLFormElement>(null);
  const locked = busy || uploading;

  const fail = useCallback((problem: unknown) => {
    if (problem instanceof AdminRequestError && problem.status === 401) setAuth(current => current ? { ...current, authenticated: false } : current);
    setError(problem instanceof Error ? problem.message : "تعذر إكمال العملية");
  }, []);
  const load = useCallback(async () => {
    const data = await api("/api/admin/catalog");
    setItems(data.items); setCategories(data.categories); setLoaded(true);
    setForm(current => data.categories.some((cat: CatalogCategory) => cat.id === current.category) ? current : { ...current, category: data.categories[0]?.id || "" });
    setBatchCategory(current => data.categories.some((cat: CatalogCategory) => cat.id === current) ? current : data.categories[0]?.id || "");
  }, []);
  const verifySession = useCallback(async () => {
    setAuthLoading(true); setError("");
    try { const state = await api("/api/auth"); setAuth(state); if (state.authenticated) await load(); }
    catch (problem) { fail(problem); }
    finally { setAuthLoading(false); }
  }, [load, fail]);
  useEffect(() => { void verifySession(); }, [verifySession]);
  useEffect(() => {
    try { setHasLegacy(Array.isArray(JSON.parse(localStorage.getItem("al-wafaa-catalog") || "null")) && JSON.parse(localStorage.getItem("al-wafaa-catalog") || "[]").length > 0); } catch { /* Legacy import is optional. */ }
    return () => previewUrls.current.forEach(url => URL.revokeObjectURL(url));
  }, []);
  useEffect(() => {
    if (!editing && !form.titleAr && categories.length && !categories.some(cat => cat.id === form.category)) setForm(current => ({ ...current, category: categories[0].id }));
  }, [categories, editing, form.titleAr, form.category]);

  const perform = async (action: () => Promise<void>) => {
    if (locked) return;
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (problem) { fail(problem); } finally { setBusy(false); }
  };
  const replaceItem = (item: Product) => setItems(current => [item, ...current.filter(other => other.id !== item.id)]);
  const resetProduct = () => {
    setForm({ ...emptyProduct, category: categories.find(cat => cat.id === form.category)?.id || categories[0]?.id || "" });
    setEditing(null); productRequestId.current = "";
  };
  const login = (event: FormEvent) => {
    event.preventDefault();
    void perform(async () => { await api("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }); setPassword(""); setAuth({ authenticated: true, configured: true }); await load(); });
  };
  const logout = () => void perform(async () => {
    await api("/api/auth", { method: "DELETE" });
    setAuth({ authenticated: false, configured: true }); setItems([]); setLoaded(false); resetProduct(); setBatch([]);
    previewUrls.current.forEach(url => URL.revokeObjectURL(url)); previewUrls.current = [];
  });
  const saveProduct = (event: FormEvent) => {
    event.preventDefault();
    void perform(async () => {
      if (form.category === "videos" && !form.video) throw new Error("ارفع فيديو أو الصق رابط يوتيوب.");
      if (form.video && !videoSource(form.video)) throw new Error("تأكد من رابط يوتيوب أو MP4.");
      if (!form.video && !form.image && !form.demo) throw new Error("ارفع صورة أو فعّل خيار النموذج التوضيحي.");
      productRequestId.current ||= crypto.randomUUID();
      const data = await api(editing ? "/api/admin/catalog/" + editing.id : "/api/admin/catalog", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": productRequestId.current, ...(editing ? { "X-Item-Version": editing.updatedAt } : {}) },
        body: JSON.stringify(form),
      });
      replaceItem(data.item);
      setMessage(form.visible ? "تم حفظ المنتج. يظهر للزوار إذا كان القسم منشورًا." : "تم الحفظ كمسودة. انشره عندما تصبح الصورة جاهزة.");
      resetProduct();
    });
  };
  const [progress,setProgress] = useState("");
  const photos = [form.image,...(form.gallery || [])].filter(Boolean);
  const setPhotos = (urls:string[]) => setForm(current => ({
    ...current,image:urls[0] || "",gallery:urls.slice(1),
    rotation:urls[0] === current.image ? current.rotation : 0,demo:false,
  }));
  const upload = async (files:File[], replace=false) => {
    if (!files.length || locked) return;
    if (!replace && photos.length+files.length > 12) {setError("الحد 12 صورة للمنتج الواحد.");return;}
    setUploading(true); setError(""); setMessage("");
    try {
      const urls = [...photos];
      for (const [i,file] of files.entries()) {
        setProgress("رفع الصورة "+(i+1)+" من "+files.length);
        const url = await uploadPhoto(file);
        if (replace) urls[0]=url; else urls.push(url);
        setPhotos([...urls]);
      }
      setMessage("الصور جاهزة. اختر الغلاف واحفظ المنتج.");
    } catch (problem) { fail(problem); } finally { setUploading(false); setProgress(""); }
  };
  const uploadVideo = async (file?:File) => {
    if (!file || locked) return;
    setUploading(true);setError("");setMessage("");
    try {
      if (!/\.mp4$/i.test(file.name) || file.size < 12 || file.size > videoLimit) throw new Error("اختر MP4 حتى 40 MB أو ضع رابط يوتيوب.");
      const url = "/api/clips/"+crypto.randomUUID();
      for (let offset=0;offset<file.size;offset+=videoChunk) {
        setProgress("رفع الفيديو "+Math.floor(offset/file.size*100)+"%");
        await api(url+"?size="+file.size+"&offset="+offset,{method:"POST",body:file.slice(offset,offset+videoChunk,"video/mp4")});
      }
      setForm(current=>({...current,video:url,demo:false}));
      setMessage("الفيديو جاهز. اكتب العنوان واحفظ.");
    } catch(problem) {fail(problem);} finally {setUploading(false);setProgress("");}
  };
  const clip = videoSource(form.video || "");
  const startVideo = () => {
    if ((editing || form.titleAr || photos.length || form.video || form.descriptionAr || form.choices?.length) && !confirm("فتح فيديو جديد وترك التغييرات غير المحفوظة؟")) return;
    resetProduct();setForm({...emptyProduct,category:"videos",mockup:"sign"});
    setTab("products");setFilter("videos");setQuery("");setVisibility("all");
    setError("");setMessage("");
    requestAnimationFrame(()=>editor.current?.scrollIntoView({behavior:"smooth"}));
  };
  const editProduct = (item: Product) => {
    if (locked) return;
    setForm({ ...emptyProduct, ...item }); setEditing(item); productRequestId.current = ""; setError(""); setMessage("");
    editor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const toggleProduct = (item: Product) => void perform(async () => {
    const data = await api("/api/admin/catalog/" + item.id, { method: "PUT", headers: { "Content-Type": "application/json", "X-Item-Version": item.updatedAt }, body: JSON.stringify({ ...item, visible: !item.visible }) });
    replaceItem(data.item); if (editing?.id === item.id) { setEditing(data.item); setForm(current => ({ ...current, visible: data.item.visible })); }
    setMessage(data.item.visible ? "تم نشر المنتج. القسم المخفي يبقى مخفيًا." : "تم إخفاء المنتج، وما زال محفوظًا في الإدارة.");
  });
  const removeProduct = (item: Product) => {
    if (!window.confirm("حذف «" + item.titleAr + "» من المعرض؟")) return;
    void perform(async () => {
      await api("/api/admin/catalog/" + item.id, { method: "DELETE" });
      setItems(current => current.filter(other => other.id !== item.id));
      if (editing?.id === item.id) resetProduct();
      setMessage("حُذف المنتج من المعرض. ملف صورته لم يُحذف.");
    });
  };
  const saveCategoryForm = (event: FormEvent) => {
    event.preventDefault();
    void perform(async () => {
      categoryRequestId.current ||= crypto.randomUUID();
      const data = await api(editingCategory ? "/api/admin/categories/" + editingCategory.id : "/api/admin/categories", {
        method: editingCategory ? "PUT" : "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": categoryRequestId.current }, body: JSON.stringify(categoryForm),
      });
      setCategories(current => [...current.filter(cat => cat.id !== data.category.id), data.category].sort((a, b) => a.order - b.order));
      if (!editingCategory) { setForm(current => ({ ...current, category: data.category.id, mockup: data.category.mockup })); setBatchCategory(data.category.id); }
      setCategoryForm(emptyCategory); setEditingCategory(null); categoryRequestId.current = "";
      setMessage("تم حفظ القسم. تقدر الآن تضيف المنتجات إليه.");
    });
  };
  const toggleCategory = (category: CatalogCategory) => void perform(async () => {
    const data = await api("/api/admin/categories/" + category.id, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...category, visible: !category.visible }) });
    setCategories(current => current.map(cat => cat.id === category.id ? data.category : cat));
    if (editingCategory?.id === category.id) { setEditingCategory(data.category); setCategoryForm(data.category); }
    setMessage(data.category.visible ? "القسم ظاهر الآن. المنتجات المنشورة داخله تظهر للزوار." : "تم إخفاء القسم ومنتجاته عن الزوار دون حذفها.");
  });
  const moveCategory = (index: number, step: number) => void perform(async () => {
    const ids = categories.map(cat => cat.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    const data = await api("/api/admin/categories", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
    setCategories(data.categories); setMessage("تم حفظ ترتيب الأقسام.");
  });
  const removeCategory = (category: CatalogCategory) => {
    if (!window.confirm("حذف قسم «" + category.ar + "»؟ لا يمكن حذف قسم يحتوي على منتجات.")) return;
    void perform(async () => {
      await api("/api/admin/categories/" + category.id, { method: "DELETE" });
      await load(); setCategoryForm(emptyCategory); setEditingCategory(null); setMessage("تم حذف القسم الفارغ.");
    });
  };
  const addBatch = (files: FileList | null) => {
    if (!files || locked) return;
    const available = 30 - batch.length;
    const accepted = Array.from(files).slice(0, Math.max(0, available)).filter(file => ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    if (accepted.length < files.length) setError("أضف حتى 30 صورة JPG أو PNG أو WebP في الدفعة. لم تُضف الملفات غير المدعومة أو الزائدة.");
    setBatch(current => [...current, ...accepted.map(file => {
      const preview = URL.createObjectURL(file); previewUrls.current.push(preview);
      return { id: crypto.randomUUID(), file, preview, title: file.name.replace(/\.[^.]+$/, "").slice(0, 120), status: "ready" as const };
    })]);
  };
  const updateBatch = (id: string, patch: Partial<BatchPhoto>) => setBatch(current => current.map(item => item.id === id ? { ...item, ...patch } : item));
  const uploadBatch = () => void perform(async () => {
    if (batchCategory==="videos") throw new Error("اختر إضافة فيديو بدل رفع صور منفصلة.");
    const category = categories.find(cat => cat.id === batchCategory);
    if (!category) throw new Error("اختر قسمًا أو أنشئ قسمًا جديدًا أولًا.");
    const pending = batch.filter(item => item.status !== "done");
    if (pending.some(item => !item.title.trim())) throw new Error("اكتب اسمًا لكل صورة قبل الرفع.");
    let successes = 0, failures = 0;
    for (const entry of pending) {
      updateBatch(entry.id, { status: "working", error: "" });
      try {
        const url = entry.url || await uploadPhoto(entry.file);
        updateBatch(entry.id, { url });
        const data = await api("/api/admin/catalog", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": entry.id }, body: JSON.stringify({ ...emptyProduct, titleAr: entry.title.trim(), image: url, category: category.id, mockup: category.mockup, background: batchBackground, visible: batchVisible }) });
        replaceItem(data.item); updateBatch(entry.id, { status: "done" }); successes++;
      } catch (problem) {
        failures++; updateBatch(entry.id, { status: "error", error: problem instanceof Error ? problem.message : "تعذر الحفظ" });
        if (problem instanceof AdminRequestError && problem.status === 401) throw problem;
      }
    }
    setMessage("تم حفظ " + successes + " صورة" + (failures ? "، وتعذّر حفظ " + failures + ". أعد المحاولة للصور المتبقية فقط." : ".") );
  });
  const importLegacy = () => void perform(async () => {
    const old = JSON.parse(localStorage.getItem("al-wafaa-catalog") || "[]");
    const imported: string[] = JSON.parse(localStorage.getItem("al-wafaa-imported") || "[]");
    let count = 0;
    for (const [index, item] of old.entries()) {
      const id = String(item.id || index); if (imported.includes(id)) continue;
      const category = categories.find(cat => cat.id === item.category || cat.ar === item.category) || categories[0];
      if (!category) throw new Error("أنشئ قسمًا أولًا.");
      await api("/api/admin/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...emptyProduct, titleAr: String(item.title || "منتج مستورد"), descriptionAr: String(item.description || ""), image: String(item.image || ""), category: category.id, mockup: category.mockup, demo: !item.image }) });
      imported.push(id); localStorage.setItem("al-wafaa-imported", JSON.stringify(imported)); count++;
    }
    await load(); setHasLegacy(false); setMessage("تم استيراد " + count + " منتج كمسودات، دون حذف النسخة القديمة.");
  });
  const testStorage = () => void perform(async () => {
    setHealth("");
    const data = await api("/api/admin/health", { method: "POST" });
    setHealth("نجح اختبار الكتابة والقراءة" + (data.mode === "local" ? " — بيئة محلية، ليست الموقع المنشور" : " — Netlify Blobs") + " · " + data.latencyMs + " ms");
  });

  const publicCategoryIds = new Set(categories.filter(cat => cat.visible).map(cat => cat.id));
  const published = items.filter(item => item.visible && publicCategoryIds.has(item.category)).length;
  const filtered = items.filter(item => (filter === "all" || item.category === filter) && (visibility === "all" || (visibility === "published" ? item.visible && publicCategoryIds.has(item.category) : !item.visible || !publicCategoryIds.has(item.category))) && (item.titleAr + " " + item.titleHe + " " + (item.dimensions || "") + " " + (item.choices || []).map(c => c.ar + " " + c.he).join(" ")).toLowerCase().includes(query.toLowerCase()));
  return <main className="manager-shell" dir="rtl" lang="ar">
    <header className="manager-header"><a href="/"><Brand/></a><div className="header-actions"><a className="quiet-button" href="/catalog" target="_blank" rel="noreferrer"><Eye size={17}/>معاينة الموقع</a>{auth?.authenticated && <button className="quiet-button" disabled={locked} onClick={logout}><LogOut size={17}/>خروج</button>}</div></header>
    <div className="manager-wrap">
      <section className="manager-intro"><div><span className="section-kicker">AL-WAFAA / STUDIO MANAGER</span><h1>إدارة المعرض</h1><p>صور وفيديوهات ومنتجات مطبعة الوفاء</p></div>{auth?.authenticated && <button className="quiet-button" disabled={locked} onClick={() => void perform(async () => { await load(); setMessage("تم تحديث المعرض من السيرفر."); })}><RefreshCw size={17}/>تحديث البيانات</button>}</section>
      {error && <div className="manager-notice is-error" role="alert">{error}<button aria-label="إغلاق التنبيه" onClick={() => setError("")}><X size={18}/></button></div>}
      {message && <div className="manager-notice is-success" role="status"><Check size={18}/><span>{message}</span><button aria-label="إغلاق الرسالة" onClick={() => setMessage("")}><X size={18}/></button></div>}
      {authLoading ? <p className="manager-loading" role="status">جاري التحقق من الجلسة…</p> : !auth ? <section className="manager-panel manager-login"><h2>تعذر فحص الاتصال</h2><button className="button button-primary" onClick={() => void verifySession()}>إعادة المحاولة</button></section> : !auth.authenticated ? <section className="manager-panel manager-login"><ShieldCheck size={32}/><h2>دخول الإدارة</h2><p>إدارة منتجات وأقسام مطبعة الوفاء.</p>{!auth.configured ? <div className="manager-hint"><p>أكمل إعداد كلمة المرور على Netlify ثم أعد النشر:</p><code>ADMIN_PASSWORD</code><p>12 حرفًا على الأقل.</p><code>ADMIN_SESSION_SECRET</code><p>32 حرفًا على الأقل.</p><code>CATALOG_STORAGE=netlify</code><p>أضف المتغيرات لنطاق Functions، ولا تضع كلمات المرور في GitHub.</p></div> : <form onSubmit={login}><label>كلمة المرور<input type="password" required maxLength={256} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={locked}/></label><button className="manager-save" disabled={locked}>{busy ? "جاري الدخول…" : "دخول آمن"}</button><p className="manager-hint">إذا ظهرت رسالة تخزين، كلمة المرور ليست بالضرورة خطأ. ستجد سبب العطل في الرسالة أعلاه.</p></form>}</section> : <>
        <section className="manager-stats" aria-label="إحصاءات المعرض"><div><span>ظاهر للزوار</span><strong>{loaded ? published : "—"}</strong><Eye size={23}/></div><div><span>مسودات أو قسم مخفي</span><strong>{loaded ? items.length - published : "—"}</strong><EyeOff size={23}/></div><div><span>الأقسام</span><strong>{loaded ? categories.length : "—"}</strong><Folders size={23}/></div></section>
        {!loaded && <div className="manager-notice is-error">لم تُحمّل بيانات السيرفر بعد. اضغط «تحديث البيانات» قبل التعديل.</div>}
        {hasLegacy && <div className="manager-notice"><span>في إضافات قديمة محفوظة على هذا المتصفح.</span><button className="quiet-button" disabled={locked || !loaded} onClick={importLegacy}>استيرادها كمسودات</button></div>}
        <nav className="manager-tabs" aria-label="أدوات الإدارة"><button aria-current={tab === "products" ? "page" : undefined} disabled={locked} onClick={() => {setTab("products");setFilter("all");if(!editing && form.category==="videos" && !form.video && !form.titleAr && !photos.length) setForm({...emptyProduct,category:categories.find(c=>c.id!=="videos")?.id || ""});}}><Grid2X2 size={19}/>المنتجات</button>{categories.some(c=>c.id==="videos") && <button className="new-video" disabled={locked || !loaded} onClick={startVideo}><Film size={19}/>إضافة فيديو</button>}<button aria-current={tab === "categories" ? "page" : undefined} disabled={locked} onClick={() => setTab("categories")}><Folders size={19}/>الأقسام</button><button aria-current={tab === "batch" ? "page" : undefined} disabled={locked} onClick={() => setTab("batch")}><ImagePlus size={19}/>منتجات منفصلة</button></nav>
        {tab === "products" && <div className="manager-columns">
          <section className="manager-panel manager-editor"><div className="manager-panel-heading"><div><h2>{form.category==="videos" ? editing ? "تعديل الفيديو" : "فيديو جديد" : editing ? "تعديل المنتج" : "منتج جديد"}</h2><p>{form.category==="videos" ? "ارفع الفيديو، أضف عنوانًا وانشره." : "أضف حتى 12 صورة لنفس المنتج."}</p></div><ImagePlus/></div>
            <form ref={editor} onSubmit={saveProduct}><fieldset disabled={locked || !loaded}>
              {progress && <strong role="status">{progress}</strong>}
              {(form.category==="videos" || form.video) && <div className="video-editor">
                <label className="manager-upload"><Film/><strong>{uploading ? progress : "اختيار فيديو من الجهاز"}</strong><span>MP4 · حتى 40 MB</span>
                  <input type="file" accept="video/mp4" onChange={e=>{void uploadVideo(e.target.files?.[0]);e.target.value="";}}/></label>
                {!form.video?.startsWith("/api/clips/") && <label>أو رابط يوتيوب / MP4<input type="url" dir="ltr" placeholder="https://…" value={form.video || ""} onChange={e=>setForm({...form,video:e.target.value.trim(),demo:false})}/></label>}
                {clip && (clip.embed ? <iframe title="معاينة الفيديو" src={clip.src} allowFullScreen/> : <video src={clip.src} controls playsInline/>)}
                {form.video && <button type="button" className="quiet-button" onClick={()=>setForm({...form,video:""})}>إزالة الفيديو</button>}
              </div>}
              <label className="manager-upload"><ImagePlus size={26}/><strong>{uploading ? progress : form.category==="videos" ? "إضافة غلاف أو صور (اختياري)" : "إضافة صور لنفس المنتج"}</strong><span>{photos.length} / 12 · حدّد عدة صور معًا</span><input type="file" multiple disabled={photos.length>=12} accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload(Array.from(e.target.files || []));e.target.value="";}}/></label>
              {photos.length>0 && <div className="photo-sort">{photos.map((url,i)=><div key={i}>
                <button type="button" aria-pressed={!i} onClick={()=>setPhotos([url,...photos.filter((_,j)=>i!==j)])}><img src={url} alt={"صورة "+(i+1)}/>{i?"اختيار كغلاف":"✓ الغلاف"}</button>
                <button type="button" className="is-danger" aria-label={"إزالة الصورة "+(i+1)} onClick={()=>setPhotos(photos.filter((_,j)=>i!==j))}><Trash2 size={16}/>إزالة</button>
              </div>)}</div>}
              {form.image && <div className="manager-live-preview"><ProductArt key={form.image} item={{ ...form, id: "preview", updatedAt: "" }}/><div className="manager-preview-actions"><button type="button" className="quiet-button" onClick={() => setForm(current => ({ ...current, rotation: (((current.rotation || 0) + 90) % 360) as ProductInput["rotation"] }))}><RotateCw size={16}/>تدوير</button><label className="quiet-button swap-photo">تبديل الغلاف<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload(Array.from(e.target.files || []),true);e.target.value="";}}/></label></div></div>}
              <label>{form.category==="videos" ? "عنوان الفيديو *" : form.choices?.length ? "عنوان الصورة أو المجموعة *" : "اسم المنتج بالعربية *"}<input required maxLength={120} value={form.titleAr} placeholder="مثال: برواز خشبي فاتح" onChange={event => setForm({ ...form, titleAr: event.target.value })}/></label>
              <div className="shared-photo">
                <strong>منتجات بنفس الصورة</strong>
                <small>اختياري · اكتب كل منتج مع مقاسه، مثل برواز ١٣×١٨ سم. العنوان فوق هو اسم المجموعة.</small>
                {form.choices?.map((row, index) => (
                  <div key={index} className="shared-row">
                    <input required maxLength={80} aria-label={"المنتج " + (index+1)} placeholder="اسم المنتج والمقاس" value={row.ar}
                      onChange={e => setForm({...form, choices: form.choices?.map((c,i) => i === index ? {...c, ar:e.target.value} : c)})}/>
                    <input maxLength={80} aria-label={"ترجمة المنتج " + (index+1)} placeholder="بالعبرية (اختياري)" value={row.he}
                      onChange={e => setForm({...form, choices: form.choices?.map((c,i) => i === index ? {...c, he:e.target.value} : c)})}/>
                    <button type="button" aria-label={"حذف المنتج " + (index+1)} onClick={() => setForm({...form, choices:form.choices?.filter((_,i) => i !== index)})}><Trash2 size={17}/></button>
                  </div>
                ))}
                {(form.choices?.length || 0) < 20 && <button type="button" onClick={() => setForm({...form, choices:[...(form.choices || []), {ar:"",he:""}]})}><Plus size={17}/>إضافة منتج لنفس الصورة</button>}
              </div>
              <div className="manager-label-line"><span>القسم *</span><button type="button" onClick={() => { setTab("categories"); setCategoryForm(emptyCategory); setEditingCategory(null); }}><Plus size={15}/>قسم جديد</button></div>
              <select aria-label="قسم المنتج" required value={form.category} onChange={event => { const cat = categories.find(category => category.id === event.target.value); setForm({ ...form, category: event.target.value, mockup: cat?.mockup || "gift" }); }}><option value="" disabled>اختر قسمًا</option>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.ar}{cat.visible ? "" : " (مخفي)"}</option>)}</select>
              {form.category === "invitations" && <label>تصنيف الدعوات<select value={form.weddingGroup} onChange={event => setForm({ ...form, weddingGroup: event.target.value as ProductInput["weddingGroup"] })}>{groups.map(group => <option key={group.id} value={group.id}>{group.ar}</option>)}</select></label>}
              <label>المقاس أو الأحجام المتاحة<input maxLength={80} value={form.dimensions || ""} placeholder="مثال: 13 × 18 سم، 40 × 50 سم" onChange={event => setForm({ ...form, dimensions: event.target.value })}/></label>
              <label>الوصف<textarea rows={3} maxLength={2000} value={form.descriptionAr} placeholder="الخامة، اللون، وإمكانية طباعة الاسم…" onChange={event => setForm({ ...form, descriptionAr: event.target.value })}/></label>
              <details className="manager-details"><summary>الترجمة العبرية وخيارات إضافية</summary><label>الاسم بالعبرية<input maxLength={120} value={form.titleHe} onChange={event => setForm({ ...form, titleHe: event.target.value })}/></label><label>الوصف بالعبرية<textarea rows={2} maxLength={2000} value={form.descriptionHe} onChange={event => setForm({ ...form, descriptionHe: event.target.value })}/></label><label>رابط صورة مباشر<input dir="ltr" required={!!form.gallery?.length} value={form.image} onChange={event => setForm({ ...form, image: event.target.value })} placeholder="https://..."/></label><label className="manager-check"><input type="checkbox" checked={form.demo} onChange={event => setForm({ ...form, demo: event.target.checked })}/>نموذج توضيحي، وليس صورة منتج حقيقي</label></details>
              <div><span className="manager-field-title">خلفية العرض</span><div className="manager-swatches">{photoBackgrounds.map(background => <label key={background.id} className={"swatch-" + background.id}><input type="radio" name="background" value={background.id} checked={(form.background || "light") === background.id} onChange={() => setForm({ ...form, background: background.id })}/><span>{background.ar}</span></label>)}</div><p className="manager-hint">تغيّر الخلفية حول الصورة، ولا تمسح خلفيتها الأصلية. استخدم PNG شفافًا لعرض المنتج وحده.</p></div>
              <label className="manager-check manager-publish"><input type="checkbox" checked={form.visible} onChange={event => setForm({ ...form, visible: event.target.checked })}/><span>نشر للزوار<small>أوقفه لحفظ المنتج كمسودة إلى أن يصبح جاهزًا.</small></span></label>
              <button className="manager-save" disabled={locked || !categories.length}><Save size={18}/>{busy ? "جاري الحفظ…" : editing ? "حفظ التعديل" : form.visible ? "حفظ ونشر" : "حفظ كمسودة"}</button>
              {editing && <button type="button" className="quiet-button" onClick={resetProduct}>إلغاء التعديل / منتج جديد</button>}
            </fieldset></form>
          </section>
          <section className="manager-panel"><div className="manager-panel-heading"><div><h2>كل المنتجات <span className="manager-count">{filtered.length}</span></h2><p>عدّل الصورة، انقل المنتج لقسم آخر، أو انشره.</p></div></div>
            <div className="manager-filters"><label className="manager-search"><Search size={17}/><input aria-label="البحث في المنتجات" value={query} placeholder="اسم المنتج أو المقاس…" onChange={event => setQuery(event.target.value)}/></label><div className="manager-two"><select aria-label="تصفية القسم" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">كل الأقسام</option>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.ar}</option>)}</select><select aria-label="تصفية حالة النشر" value={visibility} onChange={event => setVisibility(event.target.value)}><option value="all">كل الحالات</option><option value="published">ظاهر للزوار</option><option value="draft">مسودة أو مخفي</option></select></div></div>
            <div className="manager-product-list">{filtered.map(item => <article className="manager-product" key={item.id}><button className="manager-product-image" disabled={locked} onClick={() => editProduct(item)} aria-label={"تعديل " + item.titleAr}><ProductArt key={item.image} item={item}/></button><div className="manager-product-body"><span className={"manager-badge " + (item.visible && publicCategoryIds.has(item.category) ? "is-published" : "")}>{item.visible ? publicCategoryIds.has(item.category) ? "منشور" : "القسم مخفي" : "مسودة"}</span><h3>{item.titleAr}</h3><p>{categories.find(cat => cat.id === item.category)?.ar || "قسم غير متاح"}{item.dimensions && " · " + item.dimensions}{item.video && " · فيديو"}{item.gallery?.length ? " · "+(1+item.gallery.length)+" صور":""}</p><div className="manager-card-actions"><button disabled={locked} onClick={() => editProduct(item)}><Pencil size={16}/>تعديل</button><button disabled={locked} onClick={() => toggleProduct(item)} aria-label={(item.visible ? "إخفاء " : "نشر ") + item.titleAr}>{item.visible ? <EyeOff size={16}/> : <Eye size={16}/>}{item.visible?"إخفاء":"نشر"}</button><button disabled={locked} className="is-danger" onClick={() => removeProduct(item)} aria-label={"حذف " + item.titleAr}><Trash2 size={16}/></button></div></div></article>)}</div>
            {!filtered.length && loaded && <div className="manager-empty"><ImagePlus size={30}/><h3>لا توجد منتجات هنا بعد</h3><p>أضف منتجًا أو غيّر فلاتر البحث.</p></div>}
          </section>
        </div>}
        {tab === "categories" && <div className="manager-columns"><section className="manager-panel"><div className="manager-panel-heading"><div><h2>{editingCategory ? "تعديل القسم" : "قسم جديد"}</h2><p>الأقسام تظهر في الرئيسية وفي فلاتر المعرض.</p></div><FolderPlus/></div><form ref={categoryEditor} onSubmit={saveCategoryForm}><fieldset disabled={locked || !loaded}><label>اسم القسم بالعربية *<input required maxLength={70} value={categoryForm.ar} placeholder="مثال: طباعة على الأكريليك" onChange={event => setCategoryForm({ ...categoryForm, ar: event.target.value })}/></label><label>اسم القسم بالعبرية<input maxLength={70} value={categoryForm.he} placeholder="اختياري" onChange={event => setCategoryForm({ ...categoryForm, he: event.target.value })}/></label><label>نوع الأيقونة<select value={categoryForm.mockup} onChange={event => setCategoryForm({ ...categoryForm, mockup: event.target.value as CategoryInput["mockup"] })}><option value="gift">هدايا / منتجات</option><option value="notebook">دفاتر</option><option value="pen">أقلام</option><option value="sign">لافتات</option><option value="invitation">دعوات</option></select></label><label className="manager-check"><input type="checkbox" checked={categoryForm.visible} onChange={event => setCategoryForm({ ...categoryForm, visible: event.target.checked })}/>القسم ظاهر للزوار</label><button className="manager-save"><Save size={18}/>{busy ? "جاري الحفظ…" : "حفظ القسم"}</button>{editingCategory && <button type="button" className="quiet-button" onClick={() => { setCategoryForm(emptyCategory); setEditingCategory(null); categoryRequestId.current = ""; }}>إلغاء التعديل</button>}</fieldset></form></section><section className="manager-panel"><div className="manager-panel-heading"><div><h2>ترتيب الأقسام</h2><p>حرّك القسم للأعلى أو للأسفل. إخفاء القسم يُخفي منتجاته دون حذفها.</p></div></div><div className="manager-category-list">{categories.map((category, index) => <article key={category.id}><div className="manager-category-icon"><Folders size={23}/></div><div className="manager-category-title"><h3>{category.ar}</h3><p>{items.filter(item => item.category === category.id).length} منتج · {category.visible ? "ظاهر" : "مخفي"}</p>{category.he && <small>{category.he}</small>}</div><div className="manager-category-actions"><button disabled={locked || index === 0} onClick={() => moveCategory(index, -1)} aria-label={"رفع قسم " + category.ar}><ChevronUp size={18}/></button><button disabled={locked || index === categories.length - 1} onClick={() => moveCategory(index, 1)} aria-label={"خفض قسم " + category.ar}><ChevronDown size={18}/></button><button disabled={locked} onClick={() => { setCategoryForm(category); setEditingCategory(category); categoryRequestId.current = ""; categoryEditor.current?.scrollIntoView({ behavior: "smooth" }); }} aria-label={"تعديل قسم " + category.ar}><Pencil size={17}/></button><button disabled={locked} onClick={() => toggleCategory(category)} aria-label={(category.visible ? "إخفاء قسم " : "إظهار قسم ") + category.ar}>{category.visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button><button disabled={locked} className="is-danger" onClick={() => removeCategory(category)} aria-label={"حذف قسم " + category.ar}><Trash2 size={17}/></button></div></article>)}</div></section></div>}
        {tab === "batch" && <section className="manager-panel"><div className="manager-panel-heading"><div><h2>مجموعة صور، مرة واحدة.</h2><p>كل صورة تُحفظ كمنتج مستقل. سمّها واختر القسم قبل الرفع.</p></div><ImagePlus/></div><fieldset disabled={locked || !loaded}><div className="manager-batch-settings"><label>القسم<select value={batchCategory} onChange={event => setBatchCategory(event.target.value)}><option value="" disabled>اختر قسمًا</option>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.ar}{cat.visible ? "" : " (مخفي)"}</option>)}</select></label><label>خلفية العرض<select value={batchBackground} onChange={event => setBatchBackground(event.target.value as ProductInput["background"])}>{photoBackgrounds.map(background => <option value={background.id} key={background.id}>{background.ar}</option>)}</select></label><label className="manager-check"><input type="checkbox" checked={batchVisible} onChange={event => setBatchVisible(event.target.checked)}/>نشر الصور مباشرة</label></div><label className="manager-upload manager-batch-drop"><ImagePlus size={32}/><strong>اختر مجموعة صور من جهازك</strong><span>حتى 30 صورة. الصور الناجحة لا تتكرر عند إعادة المحاولة.</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={event => { addBatch(event.target.files); event.target.value = ""; }}/></label><p className="manager-hint">الصور تُضغط للويب بدون قصّ المنتج. الخلفية المختارة لا تزيل خلفية الصورة الأصلية.</p><div className="manager-batch-grid">{batch.map(entry => <article key={entry.id}><img src={entry.preview} alt="" loading="lazy"/><label>اسم المنتج<input required maxLength={120} value={entry.title} disabled={entry.status === "done"} onChange={event => updateBatch(entry.id, { title: event.target.value })}/></label><span className={"manager-batch-status status-" + entry.status} role="status">{entry.status === "done" ? "تم الحفظ" : entry.status === "working" ? "جاري الرفع والحفظ…" : entry.status === "error" ? "تعذر الحفظ" : "جاهز"}</span>{entry.error && <p className="manager-batch-error">{entry.error}</p>}<button type="button" className="quiet-button" disabled={locked} onClick={() => { URL.revokeObjectURL(entry.preview); setBatch(current => current.filter(item => item.id !== entry.id)); }}>إزالة من القائمة</button></article>)}</div><button className="manager-save manager-batch-submit" disabled={locked || !batch.some(entry => entry.status !== "done") || !categories.length} onClick={uploadBatch}><Upload size={18}/>{busy ? "جاري العمل…" : "حفظ الصور " + (batchVisible ? "ونشرها" : "كمسودات")}</button></fieldset></section>}
        <section className="manager-storage"><div><ShieldCheck size={22}/><span><strong>الحفظ الدائم</strong><small>{health || "اختبر حفظ البيانات وقراءتها على هذه النسخة من الموقع."}</small></span></div><button className="quiet-button" disabled={locked} onClick={testStorage}>{busy ? "انتظر…" : "فحص الحفظ"}</button></section>
      </>}
      <footer className="manager-footer"><span>مطبعة الوفاء — لوحة الإدارة</span><span>الصور الخام تبقى مسودات إلى أن تختار نشرها.</span></footer>
    </div>
  </main>;
}
