/**
 * Júlia Rubio Portfolio CMS — Módulo de Analytics (Cálculo Puro)
 * Calcula KPIs, distribuições e indicadores de curadoria estritamente a partir
 * dos documentos reais retornados pelo Cloud Firestore (sem métricas simuladas).
 */

const CATEGORY_LABELS = {
  branding: "Branding",
  packaging: "Embalagens",
  web: "Web",
  illustration: "Ilustração",
  editorial: "Editorial",
  social: "Social Media",
  impressos: "Impressos",
  "edicao-de-video": "Edição de Vídeo",
  fotografia: "Fotografia"
};

/**
 * Resolve o rótulo legível para um slug de categoria.
 * @param {string} slug
 * @param {Array<{ slug: string, label?: string, name?: string }>} categories
 * @returns {string}
 */
export function resolveCategoryLabel(slug, categories = []) {
  const clean = String(slug || "").trim().toLowerCase();
  if (!clean) return "Sem categoria";

  const match = categories.find(
    (c) => String(c.slug || "").toLowerCase() === clean
  );
  if (match && (match.label || match.name)) {
    return match.label || match.name;
  }
  if (CATEGORY_LABELS[clean]) {
    return CATEGORY_LABELS[clean];
  }
  return clean
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Extrai a URL e tipo normalizados de um item de mídia (objeto Firestore ou tupla legada).
 * @param {any} item
 * @returns {{ type: string, url: string }}
 */
function parseMediaEntry(item) {
  if (Array.isArray(item)) {
    return { type: String(item[0] || "i"), url: String(item[1] || "") };
  }
  if (item && typeof item === "object") {
    return { type: String(item.type || "i"), url: String(item.url || "") };
  }
  return { type: "i", url: "" };
}

/**
 * Calcula todos os indicadores analíticos reais do portfólio a partir de uma única
 * coleção de projetos em memória (zero leituras adicionais ao Firestore).
 *
 * @param {Array<object>} projects
 * @param {Array<{ slug: string, label?: string, name?: string }>} [categories]
 */
export function computePortfolioAnalytics(projects = [], categories = []) {
  const list = Array.isArray(projects) ? projects : [];
  const totalProjects = list.length;

  let publishedProjects = 0;
  let draftProjects = 0;
  let featuredProjects = 0;
  let totalMedia = 0;
  let totalImages = 0;
  let totalVideos = 0;
  let cloudinaryMediaCount = 0;
  let legacyMediaCount = 0;
  let bilingualReadyCount = 0;
  let withExternalLinkCount = 0;
  let unspecifiedYearCount = 0;

  const categoryCounts = new Map();
  const yearMap = new Map();
  const placeCounts = new Map();
  let latestUpdateTime = 0;

  for (const project of list) {
    const status = project.status === "draft" ? "draft" : "published";
    if (status === "published") publishedProjects++;
    else draftProjects++;

    const isFeatured = Boolean(project.featured);
    if (isFeatured) featuredProjects++;

    // Cobertura bilíngue (PT + EN) e links externos
    const hasPt = Boolean((project.caption_pt || "").trim());
    const hasEn = Boolean((project.caption_en || "").trim());
    if (hasPt && hasEn) bilingualReadyCount++;
    if ((project.web_url || project.web || "").trim()) withExternalLinkCount++;

    // Categorias (tags multi-valor)
    const tags = Array.isArray(project.tags) ? project.tags : [];
    const seenTags = new Set();
    for (const rawTag of tags) {
      const slug = String(rawTag || "").trim().toLowerCase();
      if (!slug || seenTags.has(slug)) continue;
      seenTags.add(slug);
      categoryCounts.set(slug, (categoryCounts.get(slug) || 0) + 1);
    }

    // Ano real do projeto
    const yearStr = String(project.year ?? "").trim();
    if (/^\d{4}$/.test(yearStr)) {
      const bucket = yearMap.get(yearStr) || { year: yearStr, count: 0, featuredCount: 0 };
      bucket.count++;
      if (isFeatured) bucket.featuredCount++;
      yearMap.set(yearStr, bucket);
    } else {
      unspecifiedYearCount++;
    }

    // Localidade
    const placeName = String(project.place || project.place_pt || "").trim();
    if (placeName) {
      placeCounts.set(placeName, (placeCounts.get(placeName) || 0) + 1);
    }

    // Acervo de mídias e origem de hospedagem
    const mediaList = Array.isArray(project.media) ? project.media : [];
    totalMedia += mediaList.length;
    for (const entry of mediaList) {
      const { type, url } = parseMediaEntry(entry);
      if (type === "v" || /\.(mp4|webm)(\?.*)?$/i.test(url)) {
        totalVideos++;
      } else {
        totalImages++;
      }
      if (url.includes("res.cloudinary.com")) {
        cloudinaryMediaCount++;
      } else if (url.includes("supabase.co")) {
        legacyMediaCount++;
      }
    }

    // Última atualização real
    if (project.updated_at) {
      const ts = new Date(project.updated_at).getTime();
      if (!Number.isNaN(ts) && ts > latestUpdateTime) {
        latestUpdateTime = ts;
      }
    }
  }

  const regularProjects = Math.max(0, totalProjects - featuredProjects);
  const activeCategoriesCount = categoryCounts.size;

  // Distribuição por categoria (ordenada por concentração desc)
  const byCategory = Array.from(categoryCounts.entries())
    .map(([slug, count]) => ({
      slug,
      label: resolveCategoryLabel(slug, categories),
      count,
      sharePct: totalProjects > 0 ? Math.round((count / totalProjects) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Evolução temporal por ano (ordem cronológica)
  const byYear = Array.from(yearMap.values()).sort(
    (a, b) => Number(a.year) - Number(b.year)
  );

  // Distribuição geográfica (auxiliar)
  const byPlace = Array.from(placeCounts.entries())
    .map(([place, count]) => ({ place, count }))
    .sort((a, b) => b.count - a.count);

  const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

  return {
    kpis: {
      totalProjects,
      publishedProjects,
      draftProjects,
      featuredProjects,
      regularProjects,
      activeCategoriesCount,
      totalMedia,
      totalImages,
      totalVideos,
      avgMediaPerProject: totalProjects > 0 ? Number((totalMedia / totalProjects).toFixed(1)) : 0,
      cloudinaryMediaCount,
      legacyMediaCount,
      bilingualReadyCount,
      withExternalLinkCount
    },
    byCategory,
    byYear,
    unspecifiedYearCount,
    byPlace,
    composition: {
      featuredPct: pct(featuredProjects, totalProjects),
      publishedPct: pct(publishedProjects, totalProjects),
      bilingualPct: pct(bilingualReadyCount, totalProjects),
      cloudinaryPct: pct(cloudinaryMediaCount, totalMedia),
      externalLinkPct: pct(withExternalLinkCount, totalProjects)
    },
    latestUpdatedAt: latestUpdateTime > 0 ? new Date(latestUpdateTime).toISOString() : ""
  };
}
