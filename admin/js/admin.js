/**
 * Júlia Rubio Portfolio CMS — Controlador Principal do Painel Administrativo
 * Orquestra roteamento hash, autenticação Firebase sem leituras duplicadas,
 * cabeçalho contextual, navegação mobile responsiva, destaques e configurações.
 */

import {
  firebaseConfig,
  isFirebaseConfigured
} from "../../assets/js/config/firebase-config.js";
import {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_UPLOAD_PRESET,
  isCloudinaryConfigured
} from "../../assets/js/services/cloudinary-service.js";
import {
  updateFeaturedOrderBatch,
  testFirestoreConnection,
  parseCsvRecords,
  importProjectsIdempotent
} from "../../assets/js/services/project-service.js";
import { AdminAuth } from "./auth.js";
import { MediaManager, ADMIN_IMG_PLACEHOLDER } from "./media.js";
import { ProjectsManager } from "./projects.js";

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;

  let iconSvg = "";
  if (type === "success") {
    iconSvg =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>';
  } else if (type === "error") {
    iconSvg =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  } else {
    iconSvg =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#60a5fa" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
  }

  toast.innerHTML = `${iconSvg}<span></span>`;
  toast.querySelector("span").textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(8px)";
    toast.style.transition = "opacity 0.25s ease, transform 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}
window.showToast = showToast;

const ROUTE_META = {
  dashboard: {
    title: "Dashboard",
    subtitle: "Visão analítica, acervo de mídias e curadoria do portfólio",
    actionHtml:
      '<a href="#project-new" class="btn btn-primary btn-sm"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>Novo Projeto</span></a>'
  },
  projects: {
    title: "Projetos",
    subtitle: "Catálogo completo, filtros por categoria e gerenciamento de publicação",
    actionHtml:
      '<a href="#project-new" class="btn btn-primary btn-sm"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>Novo Projeto</span></a>'
  },
  "project-new": {
    title: "Novo Projeto",
    subtitle: "Cadastre informações bilíngues, categorias e galeria no Cloudinary",
    actionHtml: '<a href="#projects" class="btn btn-sm">Voltar aos Projetos</a>'
  },
  "project-edit": {
    title: "Editar Projeto",
    subtitle: "Atualize conteúdo, ordem das mídias ou capa do projeto",
    actionHtml: '<a href="#projects" class="btn btn-sm">Voltar aos Projetos</a>'
  },
  featured: {
    title: "Destaques da Home",
    subtitle: "Reorganize a vitrine principal exibida na página inicial do portfólio",
    actionHtml: '<a href="../" target="_blank" rel="noopener" class="btn btn-sm">Ver Home</a>'
  },
  settings: {
    title: "Configurações",
    subtitle: "Status do Firebase e Cloudinary, backup JSON e importação idempotente",
    actionHtml: ""
  }
};

const AdminApp = {
  featuredSortable: null,
  hasLoadedInitialData: false,
  isSavingFeatured: false,

  async init() {
    this.bindSettings();
    this.bindFeatured();
    this.bindMobileMenu();
    this.bindSidebarCollapse();

    MediaManager.init();
    ProjectsManager.init();

    // Única fonte de disparo para carregar/limpar dados conforme mudança de sessão (sem dupla leitura!)
    document.addEventListener("admin:auth-changed", async (e) => {
      const { isAuthenticated, changed } = e.detail || {};
      if (isAuthenticated && (changed || !this.hasLoadedInitialData)) {
        this.hasLoadedInitialData = true;
        this.handleRoute(); // Exibe view imediatamente com skeletons proporcionais
        await ProjectsManager.loadProjects();
        this.handleRoute(); // Atualiza view ativa com dados reais
      } else if (!isAuthenticated) {
        this.hasLoadedInitialData = false;
        ProjectsManager.clearState();
      }
    });

    window.addEventListener("hashchange", () => this.handleRoute());

    await AdminAuth.init();

    console.log("[AdminApp] Painel administrativo inicializado com Firebase + Cloudinary.");
  },

  handleRoute() {
    if (!AdminAuth.isAuthenticated()) {
      return;
    }

    const rawHash = window.location.hash.slice(1) || "dashboard";
    const [rawRoute, param] = rawHash.split("/");
    const route = ROUTE_META[rawRoute] ? rawRoute : "dashboard";

    document.querySelectorAll(".sidebar-nav .nav-item").forEach((item) => {
      const targetNav = item.getAttribute("data-nav");
      const isActive =
        targetNav === route ||
        (route === "project-edit" && targetNav === "projects");
      item.classList.toggle("active", isActive);
    });

    document.querySelectorAll(".content-view").forEach((v) => {
      v.style.display = "none";
    });

    this.closeMobileMenu();

    const meta = ROUTE_META[route] || ROUTE_META.dashboard;
    const headerTitle = document.getElementById("header-title");
    const headerSubtitle = document.getElementById("header-subtitle");
    const headerActions = document.getElementById("header-actions");

    if (headerTitle) headerTitle.textContent = meta.title;
    if (headerSubtitle) headerSubtitle.textContent = meta.subtitle;
    if (headerActions) headerActions.innerHTML = meta.actionHtml || "";

    switch (route) {
      case "dashboard":
        document.getElementById("view-dashboard").style.display = "block";
        ProjectsManager.updateDashboardMetrics();
        break;

      case "projects":
        document.getElementById("view-projects").style.display = "block";
        ProjectsManager.renderTable();
        break;

      case "project-new":
        document.getElementById("view-project-editor").style.display = "block";
        ProjectsManager.openEditor("new");
        break;

      case "project-edit":
        document.getElementById("view-project-editor").style.display = "block";
        ProjectsManager.openEditor(param);
        break;

      case "featured":
        document.getElementById("view-featured").style.display = "block";
        this.renderFeaturedList();
        break;

      case "settings":
        document.getElementById("view-settings").style.display = "block";
        this.renderSettingsView();
        break;

      default:
        document.getElementById("view-dashboard").style.display = "block";
        ProjectsManager.updateDashboardMetrics();
        break;
    }
  },

  openMobileMenu() {
    const sidebar = document.getElementById("admin-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (sidebar) sidebar.classList.add("open");
    if (backdrop) backdrop.classList.add("open");
  },

  closeMobileMenu() {
    const sidebar = document.getElementById("admin-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (sidebar) sidebar.classList.remove("open");
    if (backdrop) backdrop.classList.remove("open");
  },

  bindMobileMenu() {
    const toggleBtn = document.getElementById("btn-mobile-toggle");
    const sidebar = document.getElementById("admin-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");

    if (toggleBtn && sidebar) {
      toggleBtn.addEventListener("click", () => {
        if (sidebar.classList.contains("open")) {
          this.closeMobileMenu();
        } else {
          this.openMobileMenu();
        }
      });
    }

    if (backdrop) {
      backdrop.addEventListener("click", () => this.closeMobileMenu());
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.closeMobileMenu();
    });
  },

  bindSidebarCollapse() {
    const btn = document.getElementById("btn-sidebar-collapse");
    if (!btn) return;

    const STORAGE_KEY = "jr_admin_sidebar_collapsed";
    const applyState = (collapsed) => {
      document.body.classList.toggle("sidebar-collapsed", collapsed);
      const label = collapsed ? "Expandir menu lateral" : "Recolher menu lateral";
      btn.setAttribute("aria-expanded", String(!collapsed));
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    };

    try {
      applyState(localStorage.getItem(STORAGE_KEY) === "1");
    } catch (_) {
      applyState(false);
    }

    btn.addEventListener("click", () => {
      const nextCollapsed = !document.body.classList.contains("sidebar-collapsed");
      applyState(nextCollapsed);
      try {
        localStorage.setItem(STORAGE_KEY, nextCollapsed ? "1" : "0");
      } catch (_) {}
    });
  },

  renderFeaturedList() {
    const container = document.getElementById("featured-sortable-list");
    if (!container) return;

    const featuredProjects = ProjectsManager.allProjects
      .filter((p) => p.featured)
      .sort((a, b) => Number(a.featured_order || 0) - Number(b.featured_order || 0));

    if (featuredProjects.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px; color: var(--text-subtle);">
          Nenhum projeto marcado como destaque. Para adicionar um projeto aos destaques, edite-o e ative a opção "Destaque na Home".
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();

    featuredProjects.forEach((p, index) => {
      const card = document.createElement("div");
      card.className = "featured-sortable-item";
      card.dataset.id = p.id || p.slug;
      card.dataset.slug = p.slug;

      const coverUrl = ProjectsManager.getThumbUrl(p, 120);
      const catTags = (Array.isArray(p.tags) ? p.tags : [])
        .map((t) => ProjectsManager.getCategoryLabel(t))
        .join(" · ");
      const editKey = encodeURIComponent(p.id || p.slug);

      card.innerHTML = `
        <div style="display: flex; align-items: center; gap: 14px; min-width: 0;">
          <div class="mono-num" style="color: var(--text-subtle); font-weight: 600; width: 28px; flex-shrink: 0;">#${index + 1}</div>
          <img src="${coverUrl}" class="project-thumb" style="width: 44px; height: 44px;" width="44" height="44" loading="lazy" decoding="async" alt="" onerror="this.onerror=null;this.src='${ADMIN_IMG_PLACEHOLDER}'">
          <div style="min-width: 0;">
            <div class="feat-name" style="font-family: var(--font-display); font-weight: 600; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
            <div class="feat-tags" style="font-size: 11.5px; color: var(--text-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
          <a href="#project-edit/${editKey}" class="btn btn-sm">Editar</a>
          <div style="color: var(--text-subtle); cursor: grab;" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="8" y1="6" x2="16" y2="6"/>
              <line x1="8" y1="12" x2="16" y2="12"/>
              <line x1="8" y1="18" x2="16" y2="18"/>
            </svg>
          </div>
        </div>
      `;

      card.querySelector(".feat-name").textContent = p.name || "";
      card.querySelector(".feat-tags").textContent = catTags || p.slug || "";
      fragment.appendChild(card);
    });

    container.innerHTML = "";
    container.appendChild(fragment);

    if (window.Sortable && !this.featuredSortable) {
      this.featuredSortable = window.Sortable.create(container, {
        animation: 150,
        ghostClass: "sortable-ghost",
        handle: ".featured-sortable-item"
      });
    }
  },

  bindFeatured() {
    const saveBtn = document.getElementById("btn-save-featured-order");
    if (!saveBtn) return;

    saveBtn.addEventListener("click", async () => {
      if (this.isSavingFeatured) return;
      if (!AdminAuth.isAuthenticated()) {
        showToast("Sessão não autorizada. Faça login novamente.", "error");
        return;
      }

      this.isSavingFeatured = true;
      saveBtn.disabled = true;
      saveBtn.textContent = "Salvando ordem...";

      const items = document.querySelectorAll(
        "#featured-sortable-list .featured-sortable-item"
      );
      const updates = [];

      items.forEach((item, index) => {
        const idOrSlug = item.dataset.id;
        const proj = ProjectsManager.allProjects.find(
          (p) => String(p.id) === idOrSlug || p.slug === idOrSlug
        );
        if (proj) {
          proj.featured_order = index + 1;
          updates.push({ id: proj.id, featured_order: proj.featured_order });
        }
      });

      try {
        await updateFeaturedOrderBatch(updates);
        try {
          localStorage.removeItem("jr_portfolio_cache_v3");
        } catch (_) {}
        showToast("Ordem dos destaques salva no Firestore.", "success");
      } catch (err) {
        console.error("[AdminApp] Erro ao salvar ordem dos destaques:", err);
        showToast(`Erro ao salvar ordem: ${err.message}`, "error");
      } finally {
        this.isSavingFeatured = false;
        saveBtn.disabled = false;
        saveBtn.textContent = "Salvar Ordem dos Destaques";
        this.renderFeaturedList();
      }
    });
  },

  renderSettingsView() {
    const fbProjectEl = document.getElementById("settings-firebase-project-id");
    const fbAuthDomainEl = document.getElementById("settings-firebase-auth-domain");
    const fbBadge = document.getElementById("settings-firebase-badge");
    const cldCloudEl = document.getElementById("settings-cloudinary-cloud");
    const cldPresetEl = document.getElementById("settings-cloudinary-preset");
    const cldBadge = document.getElementById("settings-cloudinary-badge");
    const sourceBadge = document.getElementById("settings-data-source-badge");

    if (fbProjectEl) fbProjectEl.textContent = firebaseConfig.projectId || "—";
    if (fbAuthDomainEl) fbAuthDomainEl.textContent = firebaseConfig.authDomain || "—";

    if (fbBadge) {
      if (isFirebaseConfigured()) {
        fbBadge.className = "badge badge-published";
        fbBadge.textContent = "Configurado";
      } else {
        fbBadge.className = "badge badge-draft";
        fbBadge.textContent = "Pendente";
      }
    }

    if (cldCloudEl) cldCloudEl.textContent = CLOUDINARY_CLOUD_NAME || "—";
    if (cldPresetEl) cldPresetEl.textContent = CLOUDINARY_UPLOAD_PRESET || "—";

    if (cldBadge) {
      if (isCloudinaryConfigured()) {
        cldBadge.className = "badge badge-published";
        cldBadge.textContent = "Configurado";
      } else {
        cldBadge.className = "badge badge-draft";
        cldBadge.textContent = "Pendente";
      }
    }

    if (sourceBadge) {
      if (isFirebaseConfigured() && ProjectsManager.dataSource === "firestore") {
        sourceBadge.className = "badge badge-published";
        sourceBadge.textContent = "Cloud Firestore Conectado";
      } else if (isFirebaseConfigured()) {
        sourceBadge.className = "badge badge-featured";
        sourceBadge.textContent = "Firebase Configurado";
      } else {
        sourceBadge.className = "badge badge-draft";
        sourceBadge.textContent = "Aguardando credenciais";
      }
    }
  },

  bindSettings() {
    const testBtn = document.getElementById("btn-test-connection");
    const exportBtn = document.getElementById("btn-export-backup");
    const importFileInput = document.getElementById("import-backup-file");
    const importBtn = document.getElementById("btn-import-backup");
    const statusBox = document.getElementById("settings-connection-status");

    if (testBtn) {
      testBtn.addEventListener("click", async () => {
        testBtn.disabled = true;
        testBtn.textContent = "Testando...";
        if (statusBox) statusBox.style.display = "none";

        try {
          const result = await testFirestoreConnection();
          this.showStatusResult(
            true,
            `Conexão com o Cloud Firestore validada (${result.count} projeto(s) na coleção "projects").`
          );
          showToast("Conexão com o Firestore validada com sucesso.", "success");
        } catch (err) {
          console.error("[AdminApp] Falha no teste de conexão Firestore:", err);
          this.showStatusResult(false, `Falha na conexão: ${err.message}`);
          showToast("Erro ao conectar ao Firestore.", "error");
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = "Testar Conexão Firestore";
        }
      });
    }

    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const dataStr =
          "data:text/json;charset=utf-8," +
          encodeURIComponent(
            JSON.stringify(
              {
                exported_at: new Date().toISOString(),
                source: "firestore",
                projects: ProjectsManager.allProjects,
                categories: ProjectsManager.categories
              },
              null,
              2
            )
          );

        const downloadAnchor = document.createElement("a");
        downloadAnchor.setAttribute("href", dataStr);
        downloadAnchor.setAttribute(
          "download",
          `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json`
        );
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
        showToast("Backup JSON exportado com sucesso.", "success");
      });
    }

    if (importBtn && importFileInput) {
      importBtn.addEventListener("click", () => {
        importFileInput.click();
      });

      importFileInput.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        importFileInput.value = "";
        if (!file) return;

        await this.handleImportBackupFile(file);
      });
    }
  },

  async handleImportBackupFile(file) {
    if (!AdminAuth.isAuthenticated()) {
      showToast("Faça login como administradora para importar dados.", "error");
      return;
    }

    const importBtn = document.getElementById("btn-import-backup");
    const statusBox = document.getElementById("settings-import-status");

    if (importBtn) {
      importBtn.disabled = true;
      importBtn.textContent = "Importando...";
    }
    if (statusBox) {
      statusBox.style.display = "none";
    }

    try {
      const text = await file.text();
      let rawProjects = [];
      let rawCategories = [];

      if (file.name.toLowerCase().endsWith(".csv")) {
        rawProjects = parseCsvRecords(text);
      } else {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          rawProjects = parsed;
        } else if (parsed && Array.isArray(parsed.projects)) {
          rawProjects = parsed.projects;
          rawCategories = Array.isArray(parsed.categories) ? parsed.categories : [];
        } else {
          throw new Error(
            "Formato JSON inválido. Utilize um array de projetos ou um objeto contendo a propriedade 'projects'."
          );
        }
      }

      const summary = await importProjectsIdempotent(rawProjects, rawCategories);
      try {
        localStorage.removeItem("jr_portfolio_cache_v3");
      } catch (_) {}

      await ProjectsManager.loadProjects({ force: true });

      const msg = `Importação concluída: ${summary.total} projeto(s) processado(s) (${summary.created} criado(s), ${summary.updated} atualizado(s), ${summary.skipped} ignorado(s)) e ${summary.categoriesSynced} categoria(s) sincronizada(s).`;
      if (statusBox) {
        statusBox.style.display = "block";
        statusBox.style.background = "var(--accent-green-bg)";
        statusBox.style.color = "var(--accent-green)";
        statusBox.style.border = "1px solid var(--accent-green-border)";
        statusBox.textContent = msg;
      }
      showToast("Importação para o Firestore concluída com sucesso.", "success");
    } catch (err) {
      console.error("[AdminApp] Erro na importação:", err);
      if (statusBox) {
        statusBox.style.display = "block";
        statusBox.style.background = "var(--accent-red-bg)";
        statusBox.style.color = "var(--accent-red)";
        statusBox.style.border = "1px solid var(--accent-red-border)";
        statusBox.textContent = `Erro na importação: ${err.message}`;
      }
      showToast(`Erro ao importar backup: ${err.message}`, "error");
    } finally {
      if (importBtn) {
        importBtn.disabled = false;
        importBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          <span>Importar JSON / CSV</span>
        `;
      }
    }
  },

  showStatusResult(success, message) {
    const statusBox = document.getElementById("settings-connection-status");
    if (!statusBox) return;

    statusBox.style.display = "block";
    if (success) {
      statusBox.style.background = "var(--accent-green-bg)";
      statusBox.style.color = "var(--accent-green)";
      statusBox.style.border = "1px solid var(--accent-green-border)";
    } else {
      statusBox.style.background = "var(--accent-red-bg)";
      statusBox.style.color = "var(--accent-red)";
      statusBox.style.border = "1px solid var(--accent-red-border)";
    }
    statusBox.textContent = message;
  }
};

document.addEventListener("DOMContentLoaded", () => {
  AdminApp.init();
});

window.AdminApp = AdminApp;

export { AdminApp };
