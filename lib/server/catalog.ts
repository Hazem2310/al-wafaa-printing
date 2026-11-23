import { categories as defaultCategories, seedProducts, type Product, type CatalogCategory } from "@/lib/catalog";
import { listKeys, readJSON, readVersionedJSON, writeVersionedJSON } from "./storage";
import { ApiError } from "./http";

type CatalogState = { schema: 1; products: Record<string, Product>; categories: Record<string, CatalogCategory> };
const STATE_KEY = "catalog/state";
const mergeProducts = (state: CatalogState) => {
  const all = new Map(seedProducts.map(item => [item.id, item]));
  Object.values(state.products).forEach(item => all.set(item.id, item));
  return [...all.values()];
};
const mergeCategories = (state: CatalogState) => {
  const all = new Map(defaultCategories.map(item => [item.id, item]));
  Object.values(state.categories).forEach(item => all.set(item.id, item));
  return [...all.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
};

async function snapshot() {
  const current = await readVersionedJSON<CatalogState>(STATE_KEY);
  if (current.data) {
    if (current.data.schema !== 1 || !current.data.products || !current.data.categories) throw new Error("INVALID_CATALOG_STATE");
    return { state: current.data, version: current.version };
  }
  // Migrate the old per-product overrides only when saving for the first time.
  // Existing media keys and old records are retained; no original data is deleted.
  const state: CatalogState = { schema: 1, products: {}, categories: {} };
  const keys = await listKeys("products");
  for (let offset = 0; offset < keys.length; offset += 16) {
    const records = await Promise.all(keys.slice(offset, offset + 16).map(key => readJSON<Product>(key)));
    for (const item of records) if (item) state.products[item.id] = item;
  }
  return { state, version: null };
}
async function mutate<T>(change: (state: CatalogState) => T): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { state, version } = await snapshot();
    const result = change(state);
    if (await writeVersionedJSON(STATE_KEY, state, version)) return result;
  }
  throw new ApiError(409, "تغيّرت البيانات من نافذة أخرى. حدّث القائمة وحاول مجددًا.");
}
export async function catalogData(admin = false) {
  const { state } = await snapshot();
  const categories = mergeCategories(state).filter(item => !item.deleted && (admin || item.visible));
  const ids = new Set(categories.map(item => item.id));
  const items = mergeProducts(state).filter(item => !item.deleted && (admin || (item.visible && ids.has(item.category))))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { items, categories };
}
export async function allProducts(admin = false) { return (await catalogData(admin)).items; }
export async function findProduct(id: string) {
  const { state } = await snapshot();
  return mergeProducts(state).find(item => item.id === id) || null;
}
export async function saveProduct(item: Product, create = false, expectedVersion?: string) {
  return mutate(state => {
    const previous = mergeProducts(state).find(product => product.id === item.id);
    if (create && previous && !previous.deleted) return previous; // Idempotent POST retry.
    if (create && previous?.deleted) throw new ApiError(409, "هذا الطلب حُذف مسبقًا. ابدأ منتجًا جديدًا.");
    if (!create && (!previous || previous.deleted)) throw new ApiError(404, "المنتج غير موجود");
    if (expectedVersion && previous?.updatedAt !== expectedVersion) throw new ApiError(409, "تم تعديل هذا المنتج من نافذة أخرى. حدّث القائمة قبل حفظه.");
    if (!item.deleted && !mergeCategories(state).some(category => category.id === item.category && !category.deleted)) throw new ApiError(400, "القسم غير موجود. اختر قسمًا من القائمة.");
    state.products[item.id] = item;
    return item;
  });
}
export async function saveCategory(item: CatalogCategory, create = false) {
  return mutate(state => {
    const current = mergeCategories(state);
    const previous = current.find(category => category.id === item.id);
    if (create && previous && !previous.deleted) return previous;
    if (create && previous?.deleted) throw new ApiError(409, "هذا القسم حُذف مسبقًا. ابدأ قسمًا جديدًا.");
    if (!create && (!previous || previous.deleted)) throw new ApiError(404, "القسم غير موجود");
    if (current.some(category => !category.deleted && category.id !== item.id && category.ar.trim().toLocaleLowerCase() === item.ar.trim().toLocaleLowerCase())) throw new ApiError(409, "اسم القسم موجود. اختر اسمًا آخر.");
    const saved = { ...item, order: create ? Math.max(-1, ...current.map(category => category.order)) + 1 : item.order };
    state.categories[item.id] = saved;
    return saved;
  });
}
export async function deleteCategory(id: string) {
  return mutate(state => {
    const item = mergeCategories(state).find(category => category.id === id && !category.deleted);
    if (!item) throw new ApiError(404, "القسم غير موجود");
    const count = mergeProducts(state).filter(product => !product.deleted && product.category === id).length;
    if (count) throw new ApiError(409, "القسم يحتوي على " + count + " منتج. انقل المنتجات إلى قسم آخر أو أخفِ القسم بدل حذفه.");
    state.categories[id] = { ...item, deleted: true };
    return { ok: true };
  });
}
export async function reorderCategories(ids: string[]) {
  return mutate(state => {
    const current = mergeCategories(state).filter(item => !item.deleted);
    if (ids.length !== current.length || new Set(ids).size !== current.length || current.some(item => !ids.includes(item.id))) throw new ApiError(409, "قائمة الأقسام تغيرت. حدّثها قبل ترتيبها.");
    for (const item of current) state.categories[item.id] = { ...item, order: ids.indexOf(item.id) };
    return { categories: mergeCategories(state).filter(item => !item.deleted) };
  });
}
