/**
 * Júlia Rubio Portfolio CMS — Módulo de Autenticação do Painel Administrativo
 * Utiliza Firebase Authentication (signInWithEmailAndPassword, signOut, onAuthStateChanged).
 * Protege a interface mantendo o conteúdo administrativo oculto até a verificação real da sessão.
 */

import { isFirebaseConfigured } from "../../assets/js/config/firebase-config.js";
import {
  loginWithEmail,
  logoutUser,
  observeAuthState
} from "../../assets/js/services/auth-service.js";
import { invalidateAdminDatasetCache } from "../../assets/js/services/project-service.js";

const AdminAuth = {
  currentUser: null,
  isInitialized: false,
  unsubscribeAuth: null,
  eventsBound: false,

  /**
   * Inicializa o observer de sessão do Firebase e aguarda a primeira resolução
   * antes de liberar o painel ou exibir a tela de login.
   *
   * @returns {Promise<boolean>}
   */
  init() {
    this.bindEvents();

    // Garante que o conteúdo administrativo permaneça oculto durante a verificação inicial
    this.hideAppShell();
    this.showAuthLoading();

    if (!isFirebaseConfigured()) {
      console.warn(
        "[AdminAuth] Firebase não configurado em assets/js/config/firebase-config.js."
      );
      this.hideAuthLoading();
      this.isInitialized = true;
      this.setUser(null, {
        warningMsg:
          "Firebase não configurado. Preencha o firebaseConfig em assets/js/config/firebase-config.js para habilitar o login administrativo."
      });
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      let resolvedFirstState = false;

      if (this.unsubscribeAuth) {
        this.unsubscribeAuth();
      }

      this.unsubscribeAuth = observeAuthState(
        (user) => {
          this.hideAuthLoading();
          this.isInitialized = true;
          this.setUser(user);

          if (!resolvedFirstState) {
            resolvedFirstState = true;
            resolve(Boolean(user));
          }
        },
        (err) => {
          this.hideAuthLoading();
          this.isInitialized = true;
          this.setUser(null, {
            warningMsg:
              err?.message || "Erro ao verificar sessão de autenticação. Faça login novamente."
          });

          if (!resolvedFirstState) {
            resolvedFirstState = true;
            resolve(false);
          }
        }
      );
    });
  },

  /**
   * Vincula os eventos de login e logout na interface.
   */
  bindEvents() {
    if (this.eventsBound) return;
    this.eventsBound = true;

    const loginForm = document.getElementById("form-login");
    const logoutBtn = document.getElementById("btn-logout");

    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = (document.getElementById("login-email")?.value || "").trim();
        const password = document.getElementById("login-password")?.value || "";
        await this.login(email, password);
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        await this.logout();
      });
    }
  },

  /**
   * Atualiza o estado interno do usuário e controla visibilidade entre Login e Painel.
   */
  setUser(user, options = {}) {
    const previousUid = this.currentUser?.uid || null;
    const nextUid = user?.uid || null;
    this.currentUser = user || null;

    if (this.currentUser) {
      this.hideLoginView();
      this.showAppShell();
      this.updateUserUI(this.currentUser);
    } else {
      this.hideAppShell();
      this.showLoginView(options.warningMsg);
    }

    // Dispara evento global para recarregar/limpar dados conforme mudança real de sessão
    document.dispatchEvent(
      new CustomEvent("admin:auth-changed", {
        detail: {
          isAuthenticated: Boolean(this.currentUser),
          user: this.currentUser,
          changed: previousUid !== nextUid
        }
      })
    );
  },

  /**
   * Executa autenticação por e-mail e senha no Firebase Authentication.
   */
  async login(email, password) {
    const errorEl = document.getElementById("login-error");
    const submitBtn = document.getElementById("btn-login-submit");

    if (errorEl) {
      errorEl.textContent = "";
      errorEl.style.display = "none";
    }

    if (!email || !password) {
      this.showLoginError("Preencha seu e-mail e sua senha para entrar.");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = "<span>Autenticando...</span>";
    }

    try {
      const user = await loginWithEmail(email, password);
      if (user) {
        const passInput = document.getElementById("login-password");
        if (passInput) passInput.value = "";
        if (!window.location.hash || window.location.hash === "#login") {
          window.location.hash = "#dashboard";
        }
        if (typeof window.showToast === "function") {
          window.showToast("Login realizado com sucesso!", "success");
        }
      }
    } catch (err) {
      console.error("[AdminAuth] Erro no login:", err);
      this.showLoginError(
        err?.message || "Credenciais inválidas. Verifique seu e-mail e senha."
      );
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = "<span>Entrar no Painel</span>";
      }
    }
  },

  /**
   * Encerra a sessão no Firebase Authentication e redireciona para a tela de login.
   */
  async logout() {
    try {
      await logoutUser();
    } catch (err) {
      console.warn("[AdminAuth] Erro ao encerrar sessão:", err);
      if (typeof window.showToast === "function") {
        window.showToast("Erro ao sair da sessão. Tente novamente.", "error");
      }
      return;
    }

    invalidateAdminDatasetCache();
    this.setUser(null);
    if (typeof window.showToast === "function") {
      window.showToast("Você saiu do painel.", "info");
    }
  },

  showAuthLoading() {
    const loader = document.getElementById("view-auth-loading");
    if (loader) loader.style.display = "flex";
  },

  hideAuthLoading() {
    const loader = document.getElementById("view-auth-loading");
    if (loader) loader.style.display = "none";
  },

  showAppShell() {
    const appEl = document.getElementById("app");
    if (appEl) appEl.style.display = "flex";
  },

  hideAppShell() {
    const appEl = document.getElementById("app");
    if (appEl) appEl.style.display = "none";
  },

  showLoginView(warningMsg) {
    const view = document.getElementById("view-login");
    const errorEl = document.getElementById("login-error");
    if (view) view.style.display = "flex";
    if (warningMsg && errorEl) {
      errorEl.textContent = warningMsg;
      errorEl.style.display = "block";
    }
  },

  hideLoginView() {
    const view = document.getElementById("view-login");
    if (view) view.style.display = "none";
  },

  showLoginError(msg) {
    const errorEl = document.getElementById("login-error");
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.style.display = "block";
    }
  },

  updateUserUI(user) {
    const nameEl = document.getElementById("user-display-name");
    const emailEl = document.getElementById("user-email-display");
    const avatarEl = document.getElementById("user-avatar");

    const email = user.email || "admin@juliarubio.com";
    const name = user.displayName || email.split("@")[0] || "Administradora";

    if (nameEl) nameEl.textContent = name;
    if (emailEl) emailEl.textContent = email;
    if (avatarEl) {
      avatarEl.textContent = name.slice(0, 2).toUpperCase();
    }
  },

  isAuthenticated() {
    return Boolean(this.currentUser);
  }
};

window.AdminAuth = AdminAuth;

export { AdminAuth };
