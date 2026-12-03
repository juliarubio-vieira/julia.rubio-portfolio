/**
 * Júlia Rubio Portfolio CMS — Gerenciador de Projetos (Cloud Firestore)
 * Implementa listagem otimizada com cache controlado, skeleton loading, busca com debounce,
 * event delegation, prevenção contra envios duplicados, thumbnails Cloudinary e atualização
 * integrada do Dashboard analítico.
 */

import { isFirebaseConfigured } from "../../assets/js/config/firebase-config.js";
import {
  resolveMediaPath,
  getOptimizedCloudinaryUrl
} from "../../assets/js/services/cloudinary-service.js";
import {
  loadAdminDataset,
  createProject,
  updateProject,
  deleteProjectById,
  saveCategory
} from "../../assets/js/services/project-service.js";
import { AdminAuth } from "./auth.js";
import { MediaManager } from "./media.js";
import { computePortfolioAnalytics } from "./analytics.js";
import {
  renderDashboardSkeletons,
  renderTableRowsSkeleton,
  renderCategoryBarChart,
  renderTimelineChart,
  renderCompositionChart
} from "./charts.js";

const ADMIN_TABLE_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20120%20120%22%3E%3Crect%20width%3D%22120%22%20height%3D%22120%22%20fill%3D%22%23f5f4f1%22/%3E%3Cpath%20d%3D%22M42%2078l14-18%2011%2014%208-10%2013%2014H42z%22%20fill%3D%22%23d4d1ca%22/%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2246%22%20r%3D%226%22%20fill%3D%22%23d4d1ca%22/%3E%3C/svg%3E";

const PORTFOLIO_CACHE_KEYS = ["jr_portfolio_cache_v3", "jr_portfolio_cache_v2"];

function clearPortfolioCache() {
  PORTFOLIO_CACHE_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function debounce(fn, delayMs = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delayMs);
  };
}

function formatSyncTimestamp(iso) {
  if (!iso) return "Atualizado agora";
  try {
    const d = new Date(iso);
    return `Última edição: ${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit"
    })}`;
  } catch (_) {
    return "Sincronizado com Firestore";
  }
}

const ProjectsManager = {
  allProjects: [],
  lastAnalytics: null,
  dataSource: "none", // "firestore" | "none"
  isLoading: false,
  isSaving: false,
  deletingIds: new Set(),
  categories: [
    { slug: "branding", label: "Branding" },
    { slug: "packaging", label: "Embalagens" },
    { slug: "web", label: "Web" },
    { slug: "illustration", label: "Ilustração" },
    { slug: "editorial", label: "Editorial" },
    { slug: "social", label: "Social Media" },
    { slug: "impressos", label: "Impressos" },
    { slug: "edicao-de-video", label: "Edição de Vídeo" },
    { slug: "fotografia", label: "Fotografia" }
  ],
  currentProject: null,
  procBlocks: [],
  eventsBound: false,

  /**
   * Resolve uma miniatura otimizada (Cloudinary w_120,h_120,f_auto,q_auto) sem alterar a URL salva.
   */
  getThumbUrl(p, size = 120) {
    if (!p) return ADMIN_TABLE_PLACEHOLDER;
    let url = p.cover_url || "";
    if (!url || /\.(mp4|webm)(\?.*)?$/i.test(url)) {
      if (Array.isArray(p.media)) {
        const imgItem = p.media.find((m) => {
          const ty = Array.isArray(m) ? m[0] : m?.type;
          const u = Array.isArray(m) ? m[1] : m?.url;
          return (ty === "i" || ty === "w") && u;
        });
        if (imgItem) {
          url = Array.isArray(imgItem) ? imgItem[1] : imgItem.url;
        } else {
          const vidItem = p.media.find((m) => (Array.isArray(m) ? m[0] : m?.type) === "v");
          if (vidItem) {
            const vUrl = Array.isArray(vidItem) ? vidItem[1] : vidItem.url;
            const vPoster = Array.isArray(vidItem) ? vidItem[2] : vidItem.poster;
            url =
              vPoster ||
              (vUrl && !vUrl.startsWith("http")
                ? vUrl.replace(/\.(mp4|webm)$/i, "") + ".webp"
                : "");
          }
        }
      }
    }
    if (!url) return ADMIN_TABLE_PLACEHOLDER;
    const resolved = resolveMediaPath(url);
    return getOptimizedCloudinaryUrl(resolved, { width: size, height: size, crop: "fill" });
  },

  getCategoryLabel(tag) {
    const tLow = (tag || "").toLowerCase();
    const found = this.categories.find(
      (c) => c.slug.toLowerCase() === tLow || c.label.toLowerCase() === tLow
    );
    return found ? found.label : tag;
  },

  init() {
    this.bindEvents();
  },

  clearState() {
    this.allProjects = [];
    this.lastAnalytics = null;
    this.currentProject = null;
    this.procBlocks = [];
    this.dataSource = "none";
    this.isLoading = false;
    this.renderTable();
    this.updateDashboardMetrics();
  },

  showLoadingSkeletons() {
    renderDashboardSkeletons();
    const tbody = document.getElementById("projects-table-body");
    if (tbody) {
      tbody.innerHTML = renderTableRowsSkeleton(6, false);
    }
    const syncEl = document.getElementById("dashboard-last-sync");
    if (syncEl) syncEl.textContent = "Carregando do Firestore...";
  },

  bindEvents() {
    if (this.eventsBound) return;
    this.eventsBound = true;

    // Busca com debounce de 180ms para evitar re-renderizações por tecla
    const searchInput = document.getElementById("project-search-input");
    if (searchInput) {
      const debouncedRender = debounce(() => this.renderTable(), 180);
      searchInput.addEventListener("input", debouncedRender);
    }

    const catSelect = document.getElementById("filter-category-select");
    if (catSelect) {
      catSelect.addEventListener("change", () => this.renderTable());
    }

    const statusSelect = document.getElementById("filter-status-select");
    if (statusSelect) {
      statusSelect.addEventListener("change", () => this.renderTable());
    }

    const sortSelect = document.getElementById("filter-sort-select");
    if (sortSelect) {
      sortSelect.addEventListener("change", () => this.renderTable());
    }

    // Event delegation na tabela de projetos (1 único listener em vez de N listeners)
    const tbody = document.getElementById("projects-table-body");
    if (tbody) {
      tbody.addEventListener("click", (e) => {
        const delBtn = e.target.closest(".btn-delete-row");
        if (!delBtn) return;
        e.stopPropagation();
        const targetId = delBtn.dataset.id;
        const proj = this.allProjects.find(
          (p) => String(p.id) === String(targetId) || p.slug === targetId
        );
        if (proj) {
          this.deleteProject(proj);
        }
      });
    }

    const nameInput = document.getElementById("field-name");
    const slugInput = document.getElementById("field-slug");
    if (nameInput && slugInput) {
      nameInput.addEventListener("input", () => {
        if (!this.currentProject || !this.currentProject.id) {
          slugInput.value = this.slugify(nameInput.value);
        }
      });
    }

    const statusSwitch = document.getElementById("field-status");
    const statusLabel = document.getElementById("status-label-text");
    if (statusSwitch && statusLabel) {
      statusSwitch.addEventListener("change", () => {
        if (statusSwitch.checked) {
          statusLabel.textContent = "Publicado no site";
          statusLabel.style.color = "var(--accent-green)";
        } else {
          statusLabel.textContent = "Rascunho (Oculto)";
          statusLabel.style.color = "var(--accent-amber)";
        }
      });
    }

    const addCatBtn = document.getElementById("btn-add-category");
    const newCatInput = document.getElementById("input-new-category");
    if (addCatBtn && newCatInput) {
      addCatBtn.addEventListener("click", async () => {
        const val = newCatInput.value.trim();
        if (!val) return;
        const slug = this.slugify(val);
        if (!slug) return;

        if (this.categories.some((c) => c.slug === slug)) {
          window.showToast(`A categoria "${val}" já existe.`, "info");
          return;
        }

        this.categories.push({ slug, label: val });
        const selected = [...this.getSelectedCategories(), slug];
        this.renderCategoriesList(selected);
        this.populateCategoryFilter();
        newCatInput.value = "";

        if (isFirebaseConfigured() && AdminAuth.isAuthenticated()) {
          try {
            await saveCategory({
              slug,
              name: val,
              name_pt: val,
              name_en: val,
              display_order: this.categories.length
            });
            window.showToast(`Categoria "${val}" salva no Firestore.`, "success");
          } catch (e) {
            console.warn("[ProjectsManager] Aviso ao salvar categoria:", e);
            window.showToast(
              `Categoria adicionada no formulário, mas falhou ao gravar no Firestore: ${e.message}`,
              "error"
            );
          }
        } else {
          window.showToast(`Categoria "${val}" adicionada.`, "info");
        }
      });
    }

    const addProcBtn = document.getElementById("btn-add-proc-block");
    if (addProcBtn) {
      addProcBtn.addEventListener("click", () => {
        this.addProcBlock("", "", "", "");
      });
    }

    const saveBtn = document.getElementById("btn-save-project");
    if (saveBtn) {
      saveBtn.addEventListener("click", () => this.saveProject());
    }
  },

  slugify(text) {
    return (text || "")
      .toString()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9 -]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-");
  },

  /**
   * Carrega projetos e categorias em paralelo com deduplicação e skeleton loading.
   * @param {{ force?: boolean }} [options]
   */
  async loadProjects({ force = false } = {}) {
    if (!AdminAuth.isAuthenticated()) {
      this.clearState();
      return [];
    }

    this.isLoading = true;
    // Mostra skeletons somente quando ainda não há dados em tela (preserva dados em refresh)
    if (this.allProjects.length === 0) {
      this.showLoadingSkeletons();
    }

    let loaded = false;

    if (isFirebaseConfigured()) {
      try {
        const { projects, categories } = await loadAdminDataset({ force });
        this.allProjects = projects;
        this.dataSource = "firestore";
        loaded = true;

        if (Array.isArray(categories) && categories.length > 0) {
          categories.forEach((c) => {
            const s = (c.slug || this.slugify(c.name_en || c.name_pt || c.name)).toLowerCase();
            const lbl = c.name || c.name_pt || c.name_en || s;
            if (s && !this.categories.some((existing) => existing.slug === s)) {
              this.categories.push({ slug: s, label: lbl });
            }
          });
        }

        // Também descobre categorias presentes em tags dos projetos
        projects.forEach((p) => {
          (Array.isArray(p.tags) ? p.tags : []).forEach((tg) => {
            const s = String(tg || "").trim().toLowerCase();
            if (s && !this.categories.some((existing) => existing.slug === s)) {
              this.categories.push({
                slug: s,
                label: s
                  .split("-")
                  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                  .join(" ")
              });
            }
          });
        });
      } catch (err) {
        console.error("[ProjectsManager] Falha ao consultar Firestore:", err);
        window.showToast(
          err?.message || "Erro ao carregar projetos do Firestore.",
          "error"
        );
      }
    }

    this.isLoading = false;

    if (!loaded && this.allProjects.length === 0) {
      this.dataSource = "none";
    }

    this.populateCategoryFilter();
    this.renderTable();
    this.updateDashboardMetrics();
    return this.allProjects;
  },

  populateCategoryFilter() {
    const select = document.getElementById("filter-category-select");
    if (!select) return;

    const currentVal = select.value;
    select.innerHTML = '<option value="">Todas as Categorias</option>';

    this.categories.forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat.slug;
      opt.textContent = cat.label;
      select.appendChild(opt);
    });

    select.value = currentVal;
  },

  renderTable() {
    const tbody = document.getElementById("projects-table-body");
    if (!tbody) return;

    if (this.isLoading && this.allProjects.length === 0) {
      tbody.innerHTML = renderTableRowsSkeleton(6, false);
      return;
    }

    const queryText = (document.getElementById("project-search-input")?.value || "")
      .toLowerCase()
      .trim();
    const catFilter = document.getElementById("filter-category-select")?.value || "";
    const statusFilter = document.getElementById("filter-status-select")?.value || "";
    const sortBy = document.getElementById("filter-sort-select")?.value || "order-asc";

    const filtered = this.allProjects.filter((p) => {
      const nameMatch = (p.name || "").toLowerCase().includes(queryText);
      const slugMatch = (p.slug || "").toLowerCase().includes(queryText);
      if (queryText && !nameMatch && !slugMatch) return false;

      if (catFilter) {
        const tags = Array.isArray(p.tags) ? p.tags : [];
        if (!tags.includes(catFilter)) return false;
      }

      if (statusFilter) {
        const st = p.status || "published";
        if (st !== statusFilter) return false;
      }

      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === "name-asc") {
        return (a.name || "").localeCompare(b.name || "");
      }
      if (sortBy === "year-desc") {
        return Number(b.year || 0) - Number(a.year || 0);
      }
      if (sortBy === "updated-desc") {
        return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
      }
      return Number(a.display_order || 0) - Number(b.display_order || 0);
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align: center; padding: 42px 20px; color: var(--text-subtle);">
            ${
              this.allProjects.length === 0
                ? "Nenhum projeto cadastrado no Firestore. Crie seu primeiro projeto ou importe um backup em Configurações."
                : "Nenhum projeto encontrado para os filtros selecionados."
            }
          </td>
        </tr>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();

    filtered.forEach((p) => {
      const tr = document.createElement("tr");
      const resolvedCover = this.getThumbUrl(p, 120);
      const tagsList = Array.isArray(p.tags) ? p.tags : [];
      const tagsHtml = tagsList
        .map((t) => `<span class="tag-pill">${escapeHtml(this.getCategoryLabel(t))}</span>`)
        .join(" ");

      const isPublished = (p.status || "published") === "published";
      const statusBadge = isPublished
        ? '<span class="badge badge-published">Publicado</span>'
        : '<span class="badge badge-draft">Rascunho</span>';

      const featuredBadge = p.featured
        ? `<span class="badge badge-featured">Home #${p.featured_order || 0}</span>`
        : '<span style="color: var(--text-subtle); font-size: 11px;">—</span>';

      const editKey = encodeURIComponent(p.id || p.slug);

      tr.innerHTML = `
        <td>
          <img src="${resolvedCover}" class="project-thumb" alt="${escapeHtml(p.name)}" width="48" height="48" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${ADMIN_TABLE_PLACEHOLDER}'">
        </td>
        <td>
          <div class="project-info">
            <div class="title">${escapeHtml(p.name)}</div>
            <div class="slug">/${escapeHtml(p.slug)}</div>
          </div>
        </td>
        <td>
          <div style="display: flex; flex-wrap: wrap; gap: 4px;">
            ${tagsHtml || '<span style="color: var(--text-subtle); font-size: 11px;">Sem categoria</span>'}
          </div>
        </td>
        <td>
          <span class="mono-num" style="font-size: 12px;">${escapeHtml(p.year || "—")}</span>
        </td>
        <td>${statusBadge}</td>
        <td>${featuredBadge}</td>
        <td style="text-align: right;">
          <div style="display: inline-flex; gap: 6px;">
            <a href="#project-edit/${editKey}" class="btn btn-sm" title="Editar Projeto">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 20h9"/>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
              </svg>
              <span>Editar</span>
            </a>
            <button type="button" class="btn btn-sm btn-danger btn-delete-row" data-id="${escapeHtml(p.id || p.slug)}" title="Excluir Projeto">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
              </svg>
            </button>
          </div>
        </td>
      `;

      fragment.appendChild(tr);
    });

    tbody.innerHTML = "";
    tbody.appendChild(fragment);
  },

  openEditor(idOrSlug) {
    const decoded = idOrSlug ? decodeURIComponent(idOrSlug) : "";
    const isNew = !decoded || decoded === "new";
    let proj = null;

    if (!isNew) {
      proj = this.allProjects.find(
        (p) => String(p.id) === String(decoded) || p.slug === decoded
      );
    }

    this.currentProject = proj || null;

    document.getElementById("edit-project-id").value = proj ? proj.id || "" : "";
    document.getElementById("edit-project-legacy-id").value = proj ? proj.legacy_id ?? "" : "";
    document.getElementById("field-name").value = proj ? proj.name || "" : "";
    document.getElementById("field-slug").value = proj ? proj.slug || "" : "";
    document.getElementById("field-web-url").value = proj ? proj.web_url || proj.web || "" : "";
    document.getElementById("field-year").value = proj
      ? proj.year || new Date().getFullYear()
      : new Date().getFullYear();
    document.getElementById("field-place").value = proj ? proj.place || "" : "Sorocaba";
    document.getElementById("field-display-order").value = proj
      ? proj.display_order ?? this.allProjects.length + 1
      : this.allProjects.length + 1;
    document.getElementById("field-featured-order").value = proj ? proj.featured_order ?? 0 : 0;
    document.getElementById("field-caption-pt").value = proj
      ? proj.caption_pt || proj.caption || ""
      : "";
    document.getElementById("field-caption-en").value = proj ? proj.caption_en || "" : "";

    const isPublished = proj ? proj.status === "published" || !proj.status : true;
    const statusSwitch = document.getElementById("field-status");
    const statusLabel = document.getElementById("status-label-text");
    if (statusSwitch) {
      statusSwitch.checked = isPublished;
      if (statusLabel) {
        statusLabel.textContent = isPublished ? "Publicado no site" : "Rascunho (Oculto)";
        statusLabel.style.color = isPublished ? "var(--accent-green)" : "var(--accent-amber)";
      }
    }

    const featuredSwitch = document.getElementById("field-featured");
    if (featuredSwitch) {
      featuredSwitch.checked = Boolean(proj && proj.featured);
    }

    const mediaList = proj ? proj.media || [] : [];
    const coverUrl = proj ? proj.cover_url || "" : "";
    MediaManager.setMedia(mediaList, coverUrl, proj ? proj.slug : "temp");

    this.renderCategoriesList(proj ? proj.tags || [] : []);

    this.procBlocks = [];
    if (proj && proj.proc) {
      if (Array.isArray(proj.proc.blocks)) {
        this.procBlocks = proj.proc.blocks.map((b) => ({ ...b }));
      } else if (proj.proc.t) {
        const tObj = proj.proc.t;
        const keys = Object.keys(tObj);
        for (let i = 0; i < keys.length; i += 2) {
          this.procBlocks.push({
            title_pt: keys[i] || "Conceito",
            body_pt: tObj[keys[i]] || "",
            title_en: keys[i + 1] || "Concept",
            body_en: tObj[keys[i + 1]] || ""
          });
        }
      }
    }
    this.renderProcBlocks();
  },

  renderCategoriesList(selectedTags = []) {
    const container = document.getElementById("categories-checkbox-list");
    if (!container) return;

    const normSelected = (selectedTags || []).map((t) =>
      typeof t === "string" ? t.toLowerCase() : (t?.slug || "").toLowerCase()
    );

    const fragment = document.createDocumentFragment();
    this.categories.forEach((cat) => {
      const isChecked =
        normSelected.includes(cat.slug.toLowerCase()) ||
        normSelected.includes(cat.label.toLowerCase());
      const label = document.createElement("label");
      label.className = `cat-chip ${isChecked ? "selected" : ""}`;
      label.innerHTML = `
        <input type="checkbox" value="${escapeHtml(cat.slug)}" ${isChecked ? "checked" : ""}>
        <span>${escapeHtml(cat.label)}</span>
      `;

      label.addEventListener("change", () => {
        const input = label.querySelector("input");
        label.classList.toggle("selected", Boolean(input.checked));
      });

      fragment.appendChild(label);
    });

    container.innerHTML = "";
    container.appendChild(fragment);
  },

  getSelectedCategories() {
    const checked = document.querySelectorAll(
      "#categories-checkbox-list input[type='checkbox']:checked"
    );
    return Array.from(checked).map((c) => c.value);
  },

  addProcBlock(titlePt = "O Conceito", bodyPt = "", titleEn = "The Concept", bodyEn = "") {
    this.procBlocks.push({
      id: "b_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      title_pt: titlePt,
      body_pt: bodyPt,
      title_en: titleEn,
      body_en: bodyEn
    });
    this.renderProcBlocks();
  },

  renderProcBlocks() {
    const container = document.getElementById("proc-blocks-container");
    if (!container) return;

    if (this.procBlocks.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 18px; border: 1px dashed var(--border-medium); border-radius: var(--radius-md); font-size: 12px; color: var(--text-subtle);">
          Nenhum bloco de processo criativo cadastrado. Clique em "Adicionar Seção" acima caso deseje incluir texto detalhado na página individual deste projeto.
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();

    this.procBlocks.forEach((block, index) => {
      const blockEl = document.createElement("div");
      blockEl.className = "proc-block";
      blockEl.innerHTML = `
        <div class="proc-block-header">
          <span style="font-weight: 700; font-size: 13px;">Seção #${index + 1}</span>
          <button type="button" class="btn btn-sm btn-danger btn-del-proc" data-index="${index}" title="Remover Bloco">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
            <span>Remover</span>
          </button>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label style="font-size: 11px;">Título (Português)</label>
            <input type="text" class="form-control proc-title-pt" value="${escapeHtml(block.title_pt || "")}" placeholder="ex: O Desafio">
          </div>
          <div class="form-group">
            <label style="font-size: 11px;">Título (Inglês)</label>
            <input type="text" class="form-control proc-title-en" value="${escapeHtml(block.title_en || "")}" placeholder="ex: The Challenge">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label style="font-size: 11px;">Conteúdo (Português)</label>
            <textarea class="form-control proc-body-pt" rows="2" placeholder="Descrição do processo em português...">${escapeHtml(block.body_pt || "")}</textarea>
          </div>
          <div class="form-group">
            <label style="font-size: 11px;">Conteúdo (Inglês)</label>
            <textarea class="form-control proc-body-en" rows="2" placeholder="Process description in English...">${escapeHtml(block.body_en || "")}</textarea>
          </div>
        </div>
      `;

      blockEl.querySelector(".proc-title-pt").addEventListener("input", (e) => {
        block.title_pt = e.target.value;
      });
      blockEl.querySelector(".proc-title-en").addEventListener("input", (e) => {
        block.title_en = e.target.value;
      });
      blockEl.querySelector(".proc-body-pt").addEventListener("input", (e) => {
        block.body_pt = e.target.value;
      });
      blockEl.querySelector(".proc-body-en").addEventListener("input", (e) => {
        block.body_en = e.target.value;
      });

      blockEl.querySelector(".btn-del-proc").addEventListener("click", () => {
        this.procBlocks.splice(index, 1);
        this.renderProcBlocks();
      });

      fragment.appendChild(blockEl);
    });

    container.innerHTML = "";
    container.appendChild(fragment);
  },

  async saveProject() {
    if (this.isSaving) return;

    if (!AdminAuth.isAuthenticated()) {
      window.showToast("Sessão expirada ou não autorizada. Faça login novamente.", "error");
      AdminAuth.setUser(null);
      return;
    }

    if (!isFirebaseConfigured()) {
      window.showToast(
        "Firebase não configurado. Preencha assets/js/config/firebase-config.js antes de salvar.",
        "error"
      );
      return;
    }

    const saveBtn = document.getElementById("btn-save-project");
    const name = document.getElementById("field-name").value.trim();
    let slug = document.getElementById("field-slug").value.trim();

    if (!name) {
      window.showToast("Por favor, informe o nome do projeto.", "error");
      document.getElementById("field-name").focus();
      return;
    }

    slug = this.slugify(slug || name);
    document.getElementById("field-slug").value = slug;

    const currentId = document.getElementById("edit-project-id").value.trim();
    const slugCollision = this.allProjects.find(
      (p) => p.slug === slug && String(p.id) !== String(currentId)
    );
    if (slugCollision) {
      window.showToast(
        `O slug "${slug}" já está em uso pelo projeto "${slugCollision.name}". Escolha outro slug.`,
        "error"
      );
      document.getElementById("field-slug").focus();
      return;
    }

    this.isSaving = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = "Salvando...";
    }

    const legacyId = document.getElementById("edit-project-legacy-id").value.trim();
    const webUrl = document.getElementById("field-web-url").value.trim();
    const year = document.getElementById("field-year").value.trim();
    const place = document.getElementById("field-place").value.trim();
    const displayOrder = parseInt(document.getElementById("field-display-order").value, 10) || 0;
    const featuredOrder = parseInt(document.getElementById("field-featured-order").value, 10) || 0;
    const captionPt = document.getElementById("field-caption-pt").value.trim();
    const captionEn = document.getElementById("field-caption-en").value.trim();
    const status = document.getElementById("field-status").checked ? "published" : "draft";
    const featured = document.getElementById("field-featured").checked;
    const tags = this.getSelectedCategories();
    const media = MediaManager.getMedia();
    const coverUrl = MediaManager.getCoverUrl();

    const existingProc =
      this.currentProject && this.currentProject.proc && typeof this.currentProject.proc === "object"
        ? { ...this.currentProject.proc }
        : {};
    const validBlocks = this.procBlocks.filter(
      (b) => b.title_pt || b.body_pt || b.title_en || b.body_en
    );
    const procData = {
      ...existingProc,
      blocks: validBlocks
    };

    const payload = {
      name,
      slug,
      year,
      place,
      place_pt: place,
      place_en: place,
      web_url: webUrl,
      display_order: displayOrder,
      featured_order: featuredOrder,
      caption_pt: captionPt,
      caption_en: captionEn,
      status,
      featured,
      tags,
      media,
      cover_url: coverUrl,
      proc: procData
    };

    if (legacyId) {
      payload.legacy_id = parseInt(legacyId, 10);
    } else if (this.currentProject && this.currentProject.legacy_id !== undefined) {
      payload.legacy_id = this.currentProject.legacy_id;
    }

    let success = false;

    try {
      let savedProject;
      if (currentId) {
        savedProject = await updateProject(currentId, payload);
        const existingIdx = this.allProjects.findIndex(
          (p) => String(p.id) === String(currentId)
        );
        if (existingIdx >= 0) {
          this.allProjects[existingIdx] = {
            ...this.allProjects[existingIdx],
            ...savedProject
          };
        } else {
          this.allProjects.unshift(savedProject);
        }
      } else {
        savedProject = await createProject(payload);
        this.allProjects.unshift(savedProject);
      }
      success = true;
    } catch (err) {
      console.error("[ProjectsManager] Erro ao salvar projeto no Firestore:", err);
      window.showToast(`Erro ao salvar no Firestore: ${err.message}`, "error");
    } finally {
      this.isSaving = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
            <polyline points="17 21 17 13 7 13 7 21"/>
            <polyline points="7 3 7 8 15 8"/>
          </svg>
          <span>Salvar Projeto</span>
        `;
      }
    }

    if (success) {
      clearPortfolioCache();
      window.showToast("Projeto salvo com sucesso no Firestore.", "success");
      this.renderTable();
      this.updateDashboardMetrics();
      window.location.hash = "#projects";
    }
  },

  async deleteProject(proj) {
    if (!proj || this.deletingIds.has(String(proj.id))) return;

    if (!AdminAuth.isAuthenticated()) {
      window.showToast("Sessão expirada ou não autorizada. Faça login novamente.", "error");
      AdminAuth.setUser(null);
      return;
    }

    if (
      !confirm(
        `Tem certeza que deseja excluir permanentemente o projeto "${proj.name}"?\n\nNota: as imagens hospedadas no Cloudinary permanecem disponíveis na sua conta Cloudinary para limpeza manual segura.`
      )
    ) {
      return;
    }

    this.deletingIds.add(String(proj.id));
    try {
      await deleteProjectById(proj.id);
      clearPortfolioCache();
      this.allProjects = this.allProjects.filter(
        (p) => String(p.id) !== String(proj.id)
      );
      this.renderTable();
      this.updateDashboardMetrics();
      window.showToast(`Projeto "${proj.name}" excluído do Firestore.`, "info");
    } catch (err) {
      console.error("[ProjectsManager] Erro ao excluir projeto:", err);
      window.showToast(`Erro ao excluir projeto: ${err.message}`, "error");
    } finally {
      this.deletingIds.delete(String(proj.id));
    }
  },

  /**
   * Atualiza KPIs, gráficos analíticos e tabela de projetos recentes usando
   * exclusivamente os dados já carregados em memória (zero consultas extras).
   */
  updateDashboardMetrics() {
    if (this.isLoading && this.allProjects.length === 0) {
      renderDashboardSkeletons();
      return;
    }

    const analytics = computePortfolioAnalytics(this.allProjects, this.categories);
    this.lastAnalytics = analytics;
    const { kpis, byCategory, byYear } = analytics;

    // 1. KPI Cards
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    setText("stat-total-projects", kpis.totalProjects);
    setText(
      "stat-total-sub",
      kpis.activeCategoriesCount > 0
        ? `Distribuídos em ${kpis.activeCategoriesCount} ${kpis.activeCategoriesCount === 1 ? "categoria" : "categorias"}`
        : "Nenhuma categoria atribuída"
    );

    setText("stat-published-projects", kpis.publishedProjects);
    setText(
      "stat-published-sub",
      kpis.draftProjects > 0
        ? `${kpis.draftProjects} ${kpis.draftProjects === 1 ? "rascunho oculto" : "rascunhos ocultos"}`
        : "100% visíveis no portfólio público"
    );

    setText("stat-featured-projects", kpis.featuredProjects);
    setText(
      "stat-featured-sub",
      kpis.totalProjects > 0
        ? `${analytics.composition.featuredPct}% do catálogo na vitrine inicial`
        : "Nenhum projeto em destaque"
    );

    setText("stat-total-media", kpis.totalMedia);
    setText(
      "stat-media-sub",
      kpis.totalMedia > 0
        ? `${kpis.totalImages} imagens · ${kpis.totalVideos} ${kpis.totalVideos === 1 ? "vídeo" : "vídeos"} (média ${kpis.avgMediaPerProject}/proj.)`
        : "Nenhuma mídia vinculada"
    );

    // Timestamp de sincronização
    const syncEl = document.getElementById("dashboard-last-sync");
    if (syncEl) {
      syncEl.textContent =
        kpis.totalProjects > 0
          ? formatSyncTimestamp(analytics.latestUpdatedAt)
          : "Firestore pronto (coleção vazia)";
    }

    // 2. Badges contextuais dos gráficos
    setText(
      "chart-categories-badge",
      `${kpis.activeCategoriesCount} ${kpis.activeCategoriesCount === 1 ? "categoria" : "categorias"}`
    );
    if (byYear.length > 0) {
      const firstY = byYear[0].year;
      const lastY = byYear[byYear.length - 1].year;
      setText("chart-timeline-badge", firstY === lastY ? firstY : `${firstY} – ${lastY}`);
    } else {
      setText("chart-timeline-badge", "Sem período");
    }
    setText(
      "chart-composition-badge",
      `${kpis.cloudinaryMediaCount}/${kpis.totalMedia} Cloudinary`
    );

    // 3. Renderiza os 3 gráficos SVG nativos
    renderCategoryBarChart(
      document.getElementById("chart-categories"),
      byCategory,
      kpis.totalProjects
    );
    renderTimelineChart(document.getElementById("chart-timeline"), byYear);
    renderCompositionChart(document.getElementById("chart-composition"), analytics);

    // 4. Tabela de Projetos Recentes (ordenados por última atualização ou ordem de exibição)
    const recentContainer = document.getElementById("dashboard-recent-projects");
    if (recentContainer) {
      const recents = [...this.allProjects]
        .sort((a, b) => {
          const tb = new Date(b.updated_at || 0).getTime();
          const ta = new Date(a.updated_at || 0).getTime();
          if (tb !== ta) return tb - ta;
          return Number(a.display_order || 0) - Number(b.display_order || 0);
        })
        .slice(0, 5);

      if (recents.length === 0) {
        recentContainer.innerHTML = `
          <div style="text-align: center; padding: 32px 20px; color: var(--text-subtle); font-size: 13px;">
            Nenhum projeto cadastrado no Firestore ainda. Crie um novo projeto ou importe seu backup em Configurações.
          </div>
        `;
        return;
      }

      let html = '<table class="projects-table"><tbody>';
      recents.forEach((p) => {
        const cover = this.getThumbUrl(p, 120);
        const editKey = encodeURIComponent(p.id || p.slug);
        const mediaCount = Array.isArray(p.media) ? p.media.length : 0;
        const isPub = (p.status || "published") === "published";
        html += `
          <tr>
            <td style="width: 56px;"><img src="${cover}" class="project-thumb" alt="${escapeHtml(p.name)}" width="48" height="48" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${ADMIN_TABLE_PLACEHOLDER}'"></td>
            <td>
              <div class="project-info">
                <div class="title">${escapeHtml(p.name)}</div>
                <div class="slug">/${escapeHtml(p.slug)} · ${escapeHtml(p.year || "—")} · ${mediaCount} ${mediaCount === 1 ? "mídia" : "mídias"}</div>
              </div>
            </td>
            <td><span class="badge ${isPub ? "badge-published" : "badge-draft"}">${isPub ? "Publicado" : "Rascunho"}</span></td>
            <td style="text-align: right;"><a href="#project-edit/${editKey}" class="btn btn-sm">Editar</a></td>
          </tr>
        `;
      });
      html += "</tbody></table>";
      recentContainer.innerHTML = html;
    }
  }
};

window.ProjectsManager = ProjectsManager;

export { ProjectsManager };
