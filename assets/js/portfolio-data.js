/**
 * Júlia Rubio Portfolio CMS — Camada de Dados do Portfólio Público
 * Carrega projetos publicados a partir do Cloud Firestore (Firebase),
 * com cache local instantâneo e fallback automático para data/legacy-projects.json.
 */

import { isFirebaseConfigured } from "./config/firebase-config.js";
import { listPublishedProjects } from "./services/project-service.js";
import {
  resolveMediaPath,
  getOptimizedCloudinaryUrl
} from "./services/cloudinary-service.js";

const CACHE_KEY = "jr_portfolio_cache_v3";
const LEGACY_CACHE_KEY = "jr_portfolio_cache_v2";

// Limpa cache antigo do Supabase se existir
try {
  localStorage.removeItem(LEGACY_CACHE_KEY);
} catch (_) {}

const PortfolioData = {
  projects: [],
  procMap: {},
  featuredSlugs: [],
  categories: [],
  isLoaded: false,
  source: "initial", // "firestore" | "cache" | "legacy-json" | "inline"

  /**
   * Tenta carregar projetos em cache no localStorage para renderização instantânea.
   */
  loadFromCache() {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.processProjects(parsed);
          this.source = "cache";
          this.isLoaded = true;
          return true;
        }
      }
    } catch (e) {
      console.warn("[CMS] Erro ao ler cache local:", e);
    }
    return false;
  },

  /**
   * Inicializa a busca de dados publicados.
   * Prioridade: 1) Cache instantâneo -> 2) Cloud Firestore -> 3) data/legacy-projects.json -> 4) Backup inline.
   *
   * @param {(data: typeof PortfolioData) => void} [onReady]
   */
  async init(onReady) {
    let loaded = false;

    // 0. Renderização instantânea via cache local, caso exista
    if (!this.isLoaded && this.loadFromCache()) {
      document.dispatchEvent(
        new CustomEvent("cms:data-loaded", {
          detail: {
            source: this.source,
            projectsCount: this.projects.length,
            featuredCount: this.featuredSlugs.length
          }
        })
      );
    }

    // 1. Busca dados publicados diretamente do Cloud Firestore
    if (isFirebaseConfigured()) {
      try {
        const dbProjects = await listPublishedProjects();
        if (Array.isArray(dbProjects) && dbProjects.length > 0) {
          this.processProjects(dbProjects);
          this.source = "firestore";
          this.isLoaded = true;
          loaded = true;
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(dbProjects));
          } catch (_) {}
          console.log(`[CMS] ${dbProjects.length} projeto(s) carregado(s) do Cloud Firestore.`);
        }
      } catch (err) {
        console.warn("[CMS] Falha ao consultar Firestore:", err?.message || err);
      }
    }

    // 2. Fallback automático para JSON local caso Firestore não esteja configurado ou retorne vazio
    if (!loaded && !this.isLoaded) {
      try {
        const isInAdmin = window.location.pathname.includes("/admin");
        const jsonPath = isInAdmin ? "../data/legacy-projects.json" : "data/legacy-projects.json";
        const response = await fetch(jsonPath);
        if (response.ok) {
          const legacy = await response.json();
          if (legacy && Array.isArray(legacy.projects)) {
            this.processProjects(legacy.projects);
            this.categories = legacy.categories || [];
            this.source = "legacy-json";
            this.isLoaded = true;
            loaded = true;
            console.log(
              `[CMS] ${legacy.projects.length} projeto(s) carregado(s) do fallback JSON local.`
            );
          }
        }
      } catch (err) {
        console.warn("[CMS] Falha ao carregar fallback JSON local:", err?.message || err);
      }
    }

    // 3. Fallback inline de emergência, caso exista
    if (!loaded && !this.isLoaded && window.__INLINE_PROJECTS__) {
      this.projects = window.__INLINE_PROJECTS__;
      this.procMap = window.__INLINE_PROC__ || {};
      this.featuredSlugs = window.__INLINE_FEATURED__ || [];
      this.source = "inline";
      this.isLoaded = true;
      console.log("[CMS] Carregado a partir do backup inline.");
    }

    if (typeof onReady === "function") {
      onReady(this);
    }

    document.dispatchEvent(
      new CustomEvent("cms:data-loaded", {
        detail: {
          source: this.source,
          projectsCount: this.projects.length,
          featuredCount: this.featuredSlugs.length
        }
      })
    );

    return this;
  },

  /**
   * Normaliza registros do Firestore ou JSON para a estrutura esperada pelo renderizador do portfólio.
   * Mantém compatibilidade integral com `index.html`.
   */
  processProjects(rawList) {
    this.projects = [];
    this.procMap = {};
    const featuredItems = [];

    rawList.forEach((raw, index) => {
      // Normaliza array de mídias (suporta objetos do Firestore e tuplas legadas)
      const mediaTuples = [];
      if (Array.isArray(raw.media)) {
        raw.media.forEach((m) => {
          if (Array.isArray(m)) {
            const resolvedUrl = resolveMediaPath(m[1]);
            const resolvedExtra = m[0] === "v" && m[2] ? resolveMediaPath(m[2]) : m[2];
            mediaTuples.push([m[0], resolvedUrl, resolvedExtra]);
          } else if (m && typeof m === "object") {
            const resolvedUrl = resolveMediaPath(m.url);
            if (!resolvedUrl) return;
            if (m.type === "w") {
              mediaTuples.push(["w", resolvedUrl, m.scrollPct || 50]);
            } else if (m.type === "v") {
              const videoUrl = resolvedUrl.startsWith("http")
                ? resolvedUrl
                : resolvedUrl.replace(/\.mp4$/i, "");
              mediaTuples.push(["v", videoUrl, m.poster ? resolveMediaPath(m.poster) : ""]);
            } else {
              mediaTuples.push(["i", resolvedUrl]);
            }
          }
        });
      }

      // Determina URL de capa (sempre evita stream de vídeo direto em <img>)
      let coverResolved = "";
      const isVideoUrl = (u) => /\.(mp4|webm)(\?.*)?$/i.test(u || "");
      if (raw.cover_url && !isVideoUrl(raw.cover_url)) {
        coverResolved = resolveMediaPath(raw.cover_url);
      } else if (mediaTuples.length > 0) {
        const firstImg = mediaTuples.find((m) => (m[0] === "i" || m[0] === "w") && m[1]);
        if (firstImg) {
          coverResolved = firstImg[1];
        } else {
          const firstVid = mediaTuples.find((m) => m[0] === "v");
          if (firstVid) {
            coverResolved =
              firstVid[2] ||
              (firstVid[1] && !firstVid[1].startsWith("http")
                ? firstVid[1].replace(/\.mp4$/i, "") + ".webp"
                : "");
          }
        }
      }

      const idVal = raw.legacy_id || null;
      const hasExplicitFeaturedOrder =
        raw.featured_order !== null &&
        raw.featured_order !== undefined &&
        raw.featured_order !== "";
      const featuredOrderVal = hasExplicitFeaturedOrder ? Number(raw.featured_order) : 999;

      let coverIdx = 0;
      if (coverResolved && mediaTuples.length > 0) {
        const found = mediaTuples.findIndex(
          (m) => m[1] === coverResolved || (m[0] === "v" && m[2] === coverResolved)
        );
        if (found >= 0) coverIdx = found;
      }

      const proj = {
        id: idVal,
        uuid: raw.id || null,
        slug: raw.slug,
        name: raw.name,
        year: String(raw.year || ""),
        place: raw.place || "",
        place_es: raw.place_pt || raw.place || "",
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        media: mediaTuples,
        cover: coverIdx,
        cover_url: coverResolved,
        caption: raw.caption_pt || raw.caption_en || "",
        caption_pt: raw.caption_pt || "",
        caption_en: raw.caption_en || "",
        web: raw.web_url || "",
        featured: Boolean(raw.featured),
        featured_order: featuredOrderVal,
        display_order: Number(raw.display_order || index + 1)
      };

      this.projects.push(proj);

      if (proj.featured) {
        featuredItems.push({
          slug: proj.slug,
          order: featuredOrderVal
        });
      }

      if (raw.proc && typeof raw.proc === "object") {
        const procItem = { ...raw.proc };
        if (Array.isArray(procItem.bb)) {
          procItem.bb = procItem.bb.filter(Boolean).map((b) => resolveMediaPath(b));
        }
        const hasBlocks = Array.isArray(procItem.blocks) && procItem.blocks.length > 0;
        const hasBb = Array.isArray(procItem.bb) && procItem.bb.length > 0;
        const hasLegacyText = Boolean(procItem.en || procItem.pt || procItem.es);
        if (hasBlocks || hasBb || hasLegacyText) {
          this.procMap[raw.slug] = procItem;
        }
      }
    });

    featuredItems.sort((a, b) => a.order - b.order);
    this.featuredSlugs = featuredItems.map((f) => f.slug);
  },

  getBySlug(slug) {
    return this.projects.find((p) => p.slug === slug) || null;
  },

  getFeatured() {
    return this.featuredSlugs.map((s) => this.getBySlug(s)).filter(Boolean);
  },

  getHeroProjects() {
    return this.projects;
  }
};

// Expõe no escopo global para integração com index.html
window.resolveMediaPath = resolveMediaPath;
window.getOptimizedCloudinaryUrl = getOptimizedCloudinaryUrl;
window.PortfolioData = PortfolioData;

// Auto-inicializa no portfólio público assim que o módulo carregar
if (!window.location.pathname.includes("/admin")) {
  PortfolioData.init();
}

export { PortfolioData, CACHE_KEY };
