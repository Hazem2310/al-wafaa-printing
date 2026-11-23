import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

// Run ONLY against an isolated local test store, never a live/production site.
const base = process.env.TEST_BASE_URL;
const password = process.env.TEST_ADMIN_PASSWORD;
const enabled = Boolean(base && password && process.env.TEST_ALLOW_LOCAL_WRITES === "1");
test("catalog: authenticated CRUD, cross-client visibility, uploads and validation", { skip: !enabled }, async () => {
  const origin = new URL(base).origin;
  let cookie = "";
  const call = (path, method="GET", body, authenticated=false, extra={}) => fetch(`${base}${path}`, {
    method,
    headers: { Origin: origin, ...(body ? {"Content-Type":"application/json"}:{}), ...(authenticated ? {Cookie:cookie}:{}), ...extra },
    ...(body ? {body:JSON.stringify(body)} : {}),
  });
  const draft = { titleAr:"اختبار نشر قلم", titleHe:"עט בדיקה", descriptionAr:"عنصر اختبار مؤقت", category:"pens", weddingGroup:"all", image:"/images/al-wafaa-logo.jpeg", mockup:"pen", visible:true, demo:false };
  assert.equal((await call("/api/admin/catalog","POST",draft)).status,401);
  assert.equal((await call("/api/admin/catalog")).status,401);
  assert.equal((await call("/api/auth","POST",{password},false,{Origin:"https://wrong.example"})).status,403);
  assert.equal((await call("/api/auth","POST",{password:"incorrect-password"})).status,401);
  const login = await call("/api/auth","POST",{password});
  assert.equal(login.status,200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie,/HttpOnly/i); assert.match(setCookie,/SameSite=strict/i);
  cookie = setCookie.split(";")[0];
  assert.equal((await (await call("/api/auth","GET",null,true)).json()).authenticated,true);
  assert.equal((await call("/api/admin/catalog","POST",{...draft,image:"javascript:alert(1)"},true)).status,400);
  assert.equal((await call("/api/admin/catalog","POST",{...draft,category:"invalid"},true)).status,400);
  assert.equal((await call("/api/admin/catalog","POST",draft,true,{Origin:"https://wrong.example"})).status,403);
  const upload = new FormData(); upload.append("file",new Blob([await readFile("public/images/al-wafaa-logo.jpeg")],{type:"image/jpeg"}),"logo.jpg");
  const uploaded = await fetch(`${base}/api/admin/upload`,{method:"POST",headers:{Origin:origin,Cookie:cookie},body:upload});
  assert.equal(uploaded.status,201); const media = await uploaded.json();
  const anonymousMedia = await fetch(`${base}${media.url}`); assert.equal(anonymousMedia.status,200); assert.equal(anonymousMedia.headers.get("content-type"),"image/webp");
  const badFile = new FormData(); badFile.append("file",new Blob(["<svg><script>alert(1)</script></svg>"],{type:"image/svg+xml"}),"bad.svg");
  assert.equal((await fetch(`${base}/api/admin/upload`,{method:"POST",headers:{Origin:origin,Cookie:cookie},body:badFile})).status,400);
  const creation = await call("/api/admin/catalog","POST",{...draft,image:media.url},true); assert.equal(creation.status,201); const {item} = await creation.json();
  try {
    // No cookie, separate reader: this must show the same server-backed item.
    const publicResponse = await call("/api/catalog"); assert.match(publicResponse.headers.get("cache-control"),/no-store/);
    assert.ok((await publicResponse.json()).items.some(p=>p.id===item.id));
    const hidden = await call(`/api/admin/catalog/${item.id}`,"PUT",{...draft,titleAr:"قلم معدل",visible:false},true); assert.equal(hidden.status,200);
    assert.ok(!(await (await call("/api/catalog")).json()).items.some(p=>p.id===item.id));
    assert.ok((await (await call("/api/admin/catalog","GET",null,true)).json()).items.some(p=>p.id===item.id&&p.titleAr==="قلم معدل"));
    assert.equal((await call(`/api/admin/catalog/${item.id}`,"PUT",{...draft,titleAr:"قلم منشور معدل"},true)).status,200);
    assert.ok((await (await call("/api/catalog")).json()).items.some(p=>p.id===item.id&&p.titleAr==="قلم منشور معدل"));
  } finally { assert.equal((await call(`/api/admin/catalog/${item.id}`,"DELETE",null,true)).status,200); }
  assert.ok(!(await (await call("/api/catalog")).json()).items.some(p=>p.id===item.id));
  const seeds=(await (await call("/api/catalog")).json()).items;
  assert.equal(seeds.filter(p=>p.category==="invitations").length,36);
  for (const item of seeds.filter(p=>p.image)) assert.equal((await fetch(`${base}${item.image}`)).status,200,item.image);
  // Categories are durable server records, including ordering and visibility.
  const categoryInput = { ar: "قسم اختبار جديد", he: "בדיקה", mockup: "gift", visible: true, order: 0 };
  assert.equal((await call("/api/admin/categories")).status,401);
  assert.equal((await call("/api/admin/categories","POST",categoryInput)).status,401);
  assert.equal((await call("/api/admin/health","POST")).status,401);
  assert.equal((await call("/api/admin/categories","POST",categoryInput,true,{Origin:"https://wrong.example"})).status,403);
  const categoryKey = randomUUID();
  const categoryResponse = await call("/api/admin/categories","POST",categoryInput,true,{"Idempotency-Key":categoryKey});
  assert.equal(categoryResponse.status,201);
  let { category } = await categoryResponse.json();
  assert.equal((await (await call("/api/admin/categories","POST",categoryInput,true,{"Idempotency-Key":categoryKey})).json()).category.id,category.id);
  assert.equal((await call("/api/admin/categories","POST",categoryInput,true)).status,409);
  const categoryPath = `/api/admin/categories/${category.id}`;
  const productKey = randomUUID();
  const newProduct = { ...draft,category:category.id,dimensions:"13 × 18 سم",background:"dark",rotation:90 };
  const productResponse = await call("/api/admin/catalog","POST",newProduct,true,{"Idempotency-Key":productKey});
  assert.equal(productResponse.status,201);
  const product = (await productResponse.json()).item;
  assert.equal(product.id,productKey);
  assert.equal(product.dimensions,newProduct.dimensions);
  assert.equal(product.rotation,90);
  assert.equal((await (await call("/api/admin/catalog","POST",newProduct,true,{"Idempotency-Key":productKey})).json()).item.id,product.id);
  assert.equal((await call("/api/admin/catalog","POST",{...newProduct,rotation:45},true)).status,400);
  assert.equal((await call(categoryPath,"DELETE",null,true)).status,409);
  const beforeOrder = (await (await call("/api/admin/categories","GET",null,true)).json()).categories.map(c=>c.id);
  const ids = [...beforeOrder].reverse();
  assert.equal((await call("/api/admin/categories","PATCH",{ids},true)).status,200);
  assert.deepEqual((await (await call("/api/catalog")).json()).categories.map(c=>c.id),ids);
  assert.equal((await call("/api/admin/categories","PATCH",{ids:ids.slice(1)},true)).status,409);
  category=(await (await call(categoryPath,"PUT",{...category,visible:false},true)).json()).category;
  let publicData=await (await call("/api/catalog")).json();
  assert.ok(!publicData.categories.some(c=>c.id===category.id));
  assert.ok(!publicData.items.some(p=>p.id===product.id));
  assert.ok((await (await call("/api/admin/catalog","GET",null,true)).json()).items.some(p=>p.id===product.id));
  assert.equal((await call(categoryPath,"PUT",{...category,ar:"القسم المعدل",visible:true},true)).status,200);
  publicData=await (await call("/api/catalog")).json();
  assert.ok(publicData.items.some(p=>p.id===product.id));
  assert.ok(publicData.categories.some(c=>c.id===category.id&&c.ar==="القسم المعدل"));
  const productPath=`/api/admin/catalog/${product.id}`;
  assert.equal((await call(productPath,"PUT",{...newProduct,titleAr:"نسخة جديدة"},true,{"X-Item-Version":product.updatedAt})).status,200);
  assert.equal((await call(productPath,"PUT",newProduct,true,{"X-Item-Version":product.updatedAt})).status,409);
  const concurrent=await Promise.all(["واحد","اثنان","ثلاثة"].map(titleAr=>call("/api/admin/catalog","POST",{...newProduct,titleAr},true)));
  const committed=[];
  for (const response of concurrent) {
    assert.ok([201,409].includes(response.status));
    if(response.status===201) committed.push((await response.json()).item.id);
  }
  assert.ok(committed.length>0);
  publicData=await (await call("/api/catalog")).json();
  for(const id of committed) assert.ok(publicData.items.some(p=>p.id===id),"No acknowledged concurrent write may be lost");
  const health=await call("/api/admin/health","POST",null,true);
  assert.equal(health.status,200); assert.equal((await health.json()).mode,"local");
  assert.equal((await call("/api/admin/catalog","GET",null,false,{Cookie:"wafaa_admin=forged.invalid"})).status,401);
  for(const id of [...committed,product.id]) assert.equal((await call(`/api/admin/catalog/${id}`,"DELETE",null,true)).status,200);
  assert.equal((await call(categoryPath,"DELETE",null,true)).status,200);
  assert.equal((await call("/api/admin/categories","POST",categoryInput,true,{"Idempotency-Key":categoryKey})).status,409);
  assert.equal((await call("/api/admin/catalog","POST",newProduct,true,{"Idempotency-Key":productKey})).status,409);
  assert.equal((await call("/api/admin/categories","PATCH",{ids:beforeOrder.filter(id=>id!==category.id)},true)).status,200);
  // Two attempts were used earlier. Six more are permitted, then fail closed.
  for(let i=0;i<6;i++) assert.equal((await call("/api/auth","POST",{password:"incorrect-password"})).status,401);
  assert.equal((await call("/api/auth","POST",{password})).status,429);
  assert.equal((await call("/api/auth","DELETE",null,true)).status,200);
});
