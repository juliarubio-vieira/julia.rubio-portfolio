/**
 * Júlia Rubio Portfolio CMS — Serviço de Projetos e Categorias (Cloud Firestore)
 * Implementa listagem pública e administrativa, CRUD completo, ordenação de destaques
 * e importação idempotente de backups JSON/CSV.
 */

import {
  collection,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { db, isFirebaseConfigured } from "../config/firebase-config.js";

export const PROJECTS_COLLECTION = "projects";
export const CATEGORIES_COLLECTION = "categories";

const ADMIN_CACHE_TTL_MS = 60 * 1000; // 60s de cache em memória controlado
let adminDatasetCache = null;
let adminDatasetFetchedAt = 0;
let adminDatasetInFlight = null;

/**
 * Invalida o cache em memória do painel administrativo após mutações ou logout.
 */
export function invalidateAdminDatasetCache() {
  adminDatasetCache = null;
  adminDatasetFetchedAt = 0;
  adminDatasetInFlight = null;
}

/**
 * Garante que o Firestore esteja inicializado antes de qualquer operação.
 */
function requireDb() {
  if (!isFirebaseConfigured() || !db) {
    throw new Error(
      "Firebase não configurado. Insira as credenciais em assets/js/config/firebase-config.js."
    );
  }
  return db;
}

/**
 * Converte erros do Firestore em mensagens claras para a interface.
 * @param {Error & { code?: string }} err
 * @param {string} fallbackMsg
 * @returns {Error}
 */
export function formatFirestoreError(err, fallbackMsg = "Erro ao comunicar com o Firestore.") {
  const code = err?.code || "";
  let message = fallbackMsg;

  if (code === "permission-denied") {
    message =
      "Permissão negada pelo Firestore. Verifique se sua conta está autorizada nas Regras de Segurança (UID administrativo).";
  } else if (code === "unavailable" || code === "failed-precondition") {
    message =
      "Firestore temporariamente indisponível ou índice/conexão pendente. Verifique sua conexão e tente novamente.";
  } else if (code === "not-found") {
    message = "Registro não encontrado no banco de dados.";
  } else if (code === "invalid-argument") {
    message = `Dados inválidos para gravação no Firestore: ${err?.message || ""}`;
  } else if (err?.message) {
    message = err.message;
  }

  const wrapped = new Error(message);
  wrapped.code = code;
  return wrapped;
}

/**
 * Converte Timestamp do Firestore ou string/Date em ISO string.
 * @param {any} value
 * @returns {string}
 */
function normalizeTimestamp(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value.toDate === "function") {
    try {
      return value.toDate().toISOString();
    } catch (_) {
      return "";
    }
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000).toISOString();
  }
  return "";
}

/**
 * Normaliza a lista de mídias para formato de array de objetos compatível com Firestore
 * (Firestore não permite arrays aninhados diretamente como [["i", url]]).
 *
 * @param {Array} mediaList
 * @returns {Array<{ type: 'i'|'v'|'w', url: string, poster?: string, scrollPct?: number }>}
 */
export function serializeMediaForFirestore(mediaList) {
  if (!Array.isArray(mediaList)) return [];

  return mediaList
    .map((item) => {
      if (Array.isArray(item)) {
        const type = item[0] || "i";
        const url = (item[1] || "").trim();
        if (!url) return null;
        if (type === "w") {
          return { type: "w", url, scrollPct: Number(item[2] || 50) };
        }
        if (type === "v") {
          return { type: "v", url, poster: (item[2] || "").trim() };
        }
        return { type: "i", url };
      }

      if (item && typeof item === "object") {
        const type = item.type || "i";
        const url = (item.url || "").trim();
        if (!url) return null;
        if (type === "w") {
          return { type: "w", url, scrollPct: Number(item.scrollPct || 50) };
        }
        if (type === "v") {
          return { type: "v", url, poster: (item.poster || "").trim() };
        }
        return { type: "i", url };
      }

      return null;
    })
    .filter(Boolean);
}

/**
 * Normaliza o objeto PROC para evitar arrays aninhados (ex: legado en: [[title, body]])
 * garantindo total compatibilidade com Firestore e com o renderizador do portfólio.
 *
 * @param {object | null | undefined} proc
 * @returns {object | null}
 */
export function serializeProcForFirestore(proc) {
  if (!proc || typeof proc !== "object") return null;

  const clean = {};

  if (Array.isArray(proc.blocks) && proc.blocks.length > 0) {
    clean.blocks = proc.blocks
      .filter((b) => b && (b.title_pt || b.body_pt || b.title_en || b.body_en))
      .map((b, idx) => ({
        id: b.id || `b_${idx + 1}`,
        title_pt: String(b.title_pt || ""),
        body_pt: String(b.body_pt || ""),
        title_en: String(b.title_en || ""),
        body_en: String(b.body_en || "")
      }));
  } else {
    // Converte formato legado en/pt/es (arrays aninhados) para blocks (array de objetos)
    const ptList = Array.isArray(proc.pt)
      ? proc.pt
      : Array.isArray(proc.es)
      ? proc.es
      : [];
    const enList = Array.isArray(proc.en) ? proc.en : [];
    const maxLen = Math.max(ptList.length, enList.length);
    if (maxLen > 0) {
      const converted = [];
      for (let i = 0; i < maxLen; i++) {
        const ptPair = Array.isArray(ptList[i]) ? ptList[i] : ["", ""];
        const enPair = Array.isArray(enList[i]) ? enList[i] : ["", ""];
        converted.push({
          id: `b_${i + 1}`,
          title_pt: String(ptPair[0] || enPair[0] || ""),
          body_pt: String(ptPair[1] || enPair[1] || ""),
          title_en: String(enPair[0] || ptPair[0] || ""),
          body_en: String(enPair[1] || ptPair[1] || "")
        });
      }
      clean.blocks = converted;
    } else if (proc.t && typeof proc.t === "object") {
      const keys = Object.keys(proc.t);
      const converted = [];
      for (let i = 0; i < keys.length; i += 2) {
        converted.push({
          id: `b_${converted.length + 1}`,
          title_pt: String(keys[i] || ""),
          body_pt: String(proc.t[keys[i]] || ""),
          title_en: String(keys[i + 1] || keys[i] || ""),
          body_en: String(proc.t[keys[i + 1]] || proc.t[keys[i]] || "")
        });
      }
      if (converted.length > 0) clean.blocks = converted;
    }
  }

  if (Array.isArray(proc.bb) && proc.bb.length > 0) {
    clean.bb = proc.bb.filter((u) => typeof u === "string" && u.trim()).map((u) => u.trim());
  }
  if (Array.isArray(proc.skip) && proc.skip.length > 0) {
    clean.skip = proc.skip.map(Number).filter((n) => !Number.isNaN(n));
  }
  if (Array.isArray(proc.order) && proc.order.length > 0) {
    clean.order = proc.order.map(Number).filter((n) => !Number.isNaN(n));
  }
  if (typeof proc.noig === "boolean") {
    clean.noig = proc.noig;
  }

  return Object.keys(clean).length > 0 ? clean : null;
}

/**
 * Converte um DocumentSnapshot do Firestore no formato esperado pela interface.
 * @param {import("firebase/firestore").QueryDocumentSnapshot} docSnap
 */
function mapProjectDoc(docSnap) {
  const data = docSnap.data() || {};
  return {
    id: docSnap.id,
    legacy_id: data.legacy_id ?? null,
    slug: String(data.slug || ""),
    name: String(data.name || ""),
    year: String(data.year ?? ""),
    place: String(data.place || ""),
    place_pt: String(data.place_pt || data.place || ""),
    place_en: String(data.place_en || data.place || ""),
    tags: Array.isArray(data.tags) ? data.tags : [],
    cover_url: String(data.cover_url || ""),
    caption_pt: String(data.caption_pt || ""),
    caption_en: String(data.caption_en || ""),
    web_url: String(data.web_url || ""),
    status: data.status === "draft" ? "draft" : "published",
    featured: Boolean(data.featured),
    featured_order: Number(data.featured_order ?? 0),
    display_order: Number(data.display_order ?? 0),
    media: Array.isArray(data.media) ? data.media : [],
    proc: data.proc && typeof data.proc === "object" ? data.proc : null,
    created_at: normalizeTimestamp(data.created_at),
    updated_at: normalizeTimestamp(data.updated_at)
  };
}

/**
 * Monta o payload padronizado de projeto para escrita no Firestore.
 * @param {object} projectData
 * @param {{ isNew?: boolean }} [options]
 */
function buildProjectPayload(projectData, { isNew = false } = {}) {
  const place = String(projectData.place || "").trim();
  const payload = {
    name: String(projectData.name || "").trim(),
    slug: String(projectData.slug || "").trim(),
    year: String(projectData.year ?? "").trim(),
    place,
    place_pt: String(projectData.place_pt || place).trim(),
    place_en: String(projectData.place_en || place).trim(),
    web_url: String(projectData.web_url || "").trim(),
    display_order: Number(projectData.display_order ?? 0) || 0,
    featured_order: Number(projectData.featured_order ?? 0) || 0,
    caption_pt: String(projectData.caption_pt || "").trim(),
    caption_en: String(projectData.caption_en || "").trim(),
    status: projectData.status === "draft" ? "draft" : "published",
    featured: Boolean(projectData.featured),
    tags: Array.isArray(projectData.tags) ? projectData.tags.filter(Boolean) : [],
    media: serializeMediaForFirestore(projectData.media),
    cover_url: String(projectData.cover_url || "").trim(),
    proc: serializeProcForFirestore(projectData.proc),
    updated_at: serverTimestamp()
  };

  if (projectData.legacy_id !== undefined && projectData.legacy_id !== null && projectData.legacy_id !== "") {
    const parsedLegacy = parseInt(projectData.legacy_id, 10);
    if (!Number.isNaN(parsedLegacy)) {
      payload.legacy_id = parsedLegacy;
    }
  } else if (isNew) {
    payload.legacy_id = null;
  }

  if (isNew) {
    payload.created_at = serverTimestamp();
  }

  return payload;
}

/**
 * Lista apenas projetos publicados para o portfólio público.
 * Utiliza filtro single-field (`where("status", "==", "published")`) e ordenação
 * em memória por `display_order`, compatível com regras de segurança e sem exigir
 * criação manual de índice composto.
 *
 * @returns {Promise<Array<object>>}
 */
export async function listPublishedProjects() {
  const firestore = requireDb();
  try {
    const q = query(
      collection(firestore, PROJECTS_COLLECTION),
      where("status", "==", "published")
    );
    const snapshot = await getDocs(q);
    const projects = snapshot.docs.map(mapProjectDoc);
    projects.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
    return projects;
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao carregar projetos publicados do Firestore.");
  }
}

/**
 * Lista todos os projetos (publicados e rascunhos) para o painel administrativo.
 * @returns {Promise<Array<object>>}
 */
export async function listAllProjects() {
  const firestore = requireDb();
  try {
    const q = query(
      collection(firestore, PROJECTS_COLLECTION),
      orderBy("display_order", "asc")
    );
    const snapshot = await getDocs(q);
    const projects = snapshot.docs.map(mapProjectDoc);
    projects.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
    return projects;
  } catch (err) {
    // Fallback caso algum documento importado ainda não possua display_order indexado
    try {
      const snapshot = await getDocs(collection(firestore, PROJECTS_COLLECTION));
      const projects = snapshot.docs.map(mapProjectDoc);
      projects.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
      return projects;
    } catch (fallbackErr) {
      throw formatFirestoreError(fallbackErr, "Erro ao listar projetos no Firestore.");
    }
  }
}

/**
 * Carrega em paralelo projetos e categorias em uma única rodada ao Firestore,
 * com deduplicação de requisições concorrentes e cache controlado em memória.
 * Os mesmos dados alimentam KPIs, gráficos, listagem e destaques sem leituras extras.
 *
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ projects: Array<object>, categories: Array<object>, fromCache: boolean }>}
 */
export async function loadAdminDataset({ force = false } = {}) {
  const now = Date.now();
  if (!force && adminDatasetCache && now - adminDatasetFetchedAt < ADMIN_CACHE_TTL_MS) {
    return { ...adminDatasetCache, fromCache: true };
  }

  if (!force && adminDatasetInFlight) {
    return adminDatasetInFlight;
  }

  adminDatasetInFlight = Promise.all([listAllProjects(), listCategories()])
    .then(([projects, categories]) => {
      adminDatasetCache = { projects, categories };
      adminDatasetFetchedAt = Date.now();
      return { projects, categories, fromCache: false };
    })
    .finally(() => {
      adminDatasetInFlight = null;
    });

  return adminDatasetInFlight;
}

/**
 * Cria um novo projeto no Firestore.
 * @param {object} projectData
 * @returns {Promise<object>}
 */
export async function createProject(projectData) {
  const firestore = requireDb();
  try {
    const payload = buildProjectPayload(projectData, { isNew: true });
    const docRef = await addDoc(collection(firestore, PROJECTS_COLLECTION), payload);
    invalidateAdminDatasetCache();
    const nowIso = new Date().toISOString();
    return {
      ...payload,
      id: docRef.id,
      created_at: nowIso,
      updated_at: nowIso
    };
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao criar projeto no Firestore.");
  }
}

/**
 * Atualiza um projeto existente no Firestore.
 * @param {string} projectId
 * @param {object} projectData
 * @returns {Promise<object>}
 */
export async function updateProject(projectId, projectData) {
  const firestore = requireDb();
  if (!projectId) {
    throw new Error("ID do projeto não informado para atualização.");
  }

  try {
    const payload = buildProjectPayload(projectData, { isNew: false });
    const docRef = doc(firestore, PROJECTS_COLLECTION, String(projectId));
    await updateDoc(docRef, payload);
    invalidateAdminDatasetCache();
    return {
      ...payload,
      id: String(projectId),
      updated_at: new Date().toISOString()
    };
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao atualizar projeto no Firestore.");
  }
}

/**
 * Atualiza apenas a ordem de destaque de múltiplos projetos.
 * @param {Array<{ id: string, featured_order: number }>} updates
 */
export async function updateFeaturedOrderBatch(updates) {
  const firestore = requireDb();
  try {
    await Promise.all(
      updates
        .filter((item) => item?.id)
        .map((item) =>
          updateDoc(doc(firestore, PROJECTS_COLLECTION, String(item.id)), {
            featured_order: Number(item.featured_order || 0),
            updated_at: serverTimestamp()
          })
        )
    );
    invalidateAdminDatasetCache();
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao salvar ordem dos destaques no Firestore.");
  }
}

/**
 * Exclui um projeto do Firestore pelo seu ID.
 * Atenção: a exclusão do documento não remove automaticamente imagens hospedadas no Cloudinary.
 * @param {string} projectId
 */
export async function deleteProjectById(projectId) {
  const firestore = requireDb();
  if (!projectId) {
    throw new Error("ID do projeto inválido para exclusão.");
  }

  try {
    const docRef = doc(firestore, PROJECTS_COLLECTION, String(projectId));
    await deleteDoc(docRef);
    invalidateAdminDatasetCache();
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao excluir projeto no Firestore.");
  }
}

/**
 * Lista categorias cadastradas no Firestore.
 * @returns {Promise<Array<{ slug: string, name: string, name_pt: string, name_en: string, display_order: number }>>}
 */
export async function listCategories() {
  const firestore = requireDb();
  try {
    const q = query(
      collection(firestore, CATEGORIES_COLLECTION),
      orderBy("display_order", "asc")
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => {
      const data = d.data() || {};
      return {
        slug: String(data.slug || d.id),
        name: String(data.name || data.name_pt || data.name_en || d.id),
        name_pt: String(data.name_pt || data.name || d.id),
        name_en: String(data.name_en || data.name || d.id),
        display_order: Number(data.display_order ?? 0)
      };
    });
  } catch (err) {
    console.warn("[ProjectService] Falha ao consultar coleção categories:", err?.message);
    return [];
  }
}

/**
 * Cria ou atualiza uma categoria de forma idempotente usando o slug como ID do documento.
 * @param {{ slug: string, name: string, name_pt?: string, name_en?: string, display_order?: number }} category
 */
export async function saveCategory(category) {
  const firestore = requireDb();
  const slug = String(category?.slug || "").trim().toLowerCase();
  if (!slug) {
    throw new Error("Slug da categoria inválido.");
  }

  try {
    const docRef = doc(firestore, CATEGORIES_COLLECTION, slug);
    await setDoc(
      docRef,
      {
        slug,
        name: String(category.name || slug).trim(),
        name_pt: String(category.name_pt || category.name || slug).trim(),
        name_en: String(category.name_en || category.name || slug).trim(),
        display_order: Number(category.display_order ?? 0),
        updated_at: serverTimestamp()
      },
      { merge: true }
    );
    invalidateAdminDatasetCache();
  } catch (err) {
    throw formatFirestoreError(err, "Erro ao salvar categoria no Firestore.");
  }
}

/**
 * Testa a conectividade de leitura com a coleção `projects` no Firestore.
 * @returns {Promise<{ ok: boolean, count: number }>}
 */
export async function testFirestoreConnection() {
  const firestore = requireDb();
  try {
    const snapshot = await getDocs(collection(firestore, PROJECTS_COLLECTION));
    return { ok: true, count: snapshot.size };
  } catch (err) {
    throw formatFirestoreError(err, "Falha ao conectar ao Firestore.");
  }
}

/**
 * Faz parsing seguro de texto CSV (incluindo campos entre aspas com quebras de linha e JSON).
 * Compatível com exportações diretas do Table Editor do Supabase.
 * @param {string} csvText
 * @returns {Array<Record<string, string>>}
 */
export function parseCsvRecords(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().replace(/^\uFEFF/, ""));
  const records = [];

  for (let r = 1; r < rows.length; r++) {
    const values = rows[r];
    if (values.every((v) => !v || !v.trim())) continue;
    const obj = {};
    headers.forEach((header, idx) => {
      obj[header] = values[idx] !== undefined ? values[idx] : "";
    });
    records.push(obj);
  }

  return records;
}

/**
 * Converte um registro bruto (JSON ou CSV do Supabase) para o formato de projeto do Firestore.
 * @param {Record<string, any>} raw
 * @param {number} index
 */
function normalizeImportedProject(raw, index) {
  const tryJson = (val, fallback) => {
    if (val === null || val === undefined || val === "") return fallback;
    if (typeof val !== "string") return val;
    try {
      return JSON.parse(val);
    } catch (_) {
      return fallback;
    }
  };

  let tags = [];
  if (Array.isArray(raw.tags)) {
    tags = raw.tags;
  } else if (typeof raw.tags === "string" && raw.tags.trim()) {
    const trimmed = raw.tags.trim();
    if (trimmed.startsWith("[")) {
      tags = tryJson(trimmed, []);
    } else if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      // Formato PostgreSQL array: {branding,"social media"}
      tags = trimmed
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^"|"$/g, ""))
        .filter(Boolean);
    } else {
      tags = trimmed.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

  const media = tryJson(raw.media, []);
  const proc = tryJson(raw.proc, null);
  const featured =
    typeof raw.featured === "boolean"
      ? raw.featured
      : String(raw.featured || "").toLowerCase() === "true";

  return {
    id: raw.id ? String(raw.id).trim() : "",
    legacy_id: raw.legacy_id !== "" && raw.legacy_id !== undefined && raw.legacy_id !== null
      ? parseInt(raw.legacy_id, 10)
      : null,
    slug: String(raw.slug || "").trim(),
    name: String(raw.name || "").trim(),
    year: String(raw.year ?? "").trim(),
    place: String(raw.place || "").trim(),
    place_pt: String(raw.place_pt || raw.place || "").trim(),
    place_en: String(raw.place_en || raw.place || "").trim(),
    tags,
    cover_url: String(raw.cover_url || "").trim(),
    caption_pt: String(raw.caption_pt || raw.caption || "").trim(),
    caption_en: String(raw.caption_en || "").trim(),
    web_url: String(raw.web_url || raw.web || "").trim(),
    status: String(raw.status || "published").trim() === "draft" ? "draft" : "published",
    featured,
    featured_order: parseInt(raw.featured_order, 10) || 0,
    display_order: parseInt(raw.display_order, 10) || index + 1,
    media: Array.isArray(media) ? media : [],
    proc: proc && typeof proc === "object" ? proc : null
  };
}

/**
 * Importa projetos (e opcionalmente categorias) para o Firestore de forma idempotente.
 * Se já existir um projeto com o mesmo `slug`, atualiza o documento existente em vez de duplicá-lo.
 * Preserva URLs de imagens existentes (Cloudinary, legadas ou antigas do Supabase).
 *
 * @param {Array<object>} rawProjects
 * @param {Array<string|object>} [rawCategories]
 * @returns {Promise<{ total: number, created: number, updated: number, skipped: number, categoriesSynced: number }>}
 */
export async function importProjectsIdempotent(rawProjects, rawCategories = []) {
  const firestore = requireDb();

  if (!Array.isArray(rawProjects) || rawProjects.length === 0) {
    throw new Error("Nenhum projeto encontrado no arquivo selecionado.");
  }

  try {
    // Mapeia projetos existentes por slug para garantir idempotência sem duplicação
    const existingSnap = await getDocs(collection(firestore, PROJECTS_COLLECTION));
    const slugToDocId = new Map();
    existingSnap.docs.forEach((d) => {
      const slug = d.data()?.slug;
      if (slug) slugToDocId.set(String(slug).trim(), d.id);
    });

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (let i = 0; i < rawProjects.length; i++) {
      const norm = normalizeImportedProject(rawProjects[i], i);
      if (!norm.slug || !norm.name) {
        skipped++;
        continue;
      }

      const existingId = slugToDocId.get(norm.slug);
      // Usa ID existente no Firestore, ou preserva o ID original válido (UUID), ou o próprio slug
      const safeOriginalId = norm.id && !norm.id.includes("/") ? norm.id : "";
      const targetDocId = existingId || safeOriginalId || norm.slug;
      const isNew = !existingId;

      const payload = buildProjectPayload(norm, { isNew });
      const docRef = doc(firestore, PROJECTS_COLLECTION, targetDocId);
      await setDoc(docRef, payload, { merge: true });

      slugToDocId.set(norm.slug, targetDocId);
      if (isNew) created++;
      else updated++;
    }

    let categoriesSynced = 0;
    if (Array.isArray(rawCategories) && rawCategories.length > 0) {
      for (let i = 0; i < rawCategories.length; i++) {
        const cat = rawCategories[i];
        if (typeof cat === "string" && cat.trim()) {
          const slug = cat
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9 -]/g, "")
            .trim()
            .replace(/\s+/g, "-");
          if (slug) {
            await saveCategory({ slug, name: cat.trim(), display_order: i + 1 });
            categoriesSynced++;
          }
        } else if (cat && typeof cat === "object" && (cat.slug || cat.name || cat.label)) {
          const label = String(cat.name || cat.label || cat.slug).trim();
          const slug = String(cat.slug || label)
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9 -]/g, "")
            .trim()
            .replace(/\s+/g, "-");
          if (slug) {
            await saveCategory({
              slug,
              name: label,
              name_pt: cat.name_pt || label,
              name_en: cat.name_en || label,
              display_order: Number(cat.display_order ?? i + 1)
            });
            categoriesSynced++;
          }
        }
      }
    }

    invalidateAdminDatasetCache();

    return {
      total: created + updated,
      created,
      updated,
      skipped,
      categoriesSynced
    };
  } catch (err) {
    throw formatFirestoreError(err, "Erro durante a importação de projetos para o Firestore.");
  }
}
