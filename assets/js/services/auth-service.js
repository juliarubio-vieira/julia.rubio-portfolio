/**
 * Júlia Rubio Portfolio CMS — Serviço de Autenticação (Firebase Authentication)
 * Centraliza login por e-mail/senha, logout e observação de estado da sessão.
 * Não possui cadastro público: contas administrativas devem ser criadas no Firebase Console.
 */

import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { auth, isFirebaseConfigured } from "../config/firebase-config.js";

/**
 * Traduz códigos de erro do Firebase Auth para mensagens amigáveis em português.
 * @param {Error & { code?: string }} err
 * @returns {string}
 */
export function mapAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "E-mail ou senha inválidos. Verifique suas credenciais e tente novamente.";
    case "auth/invalid-email":
      return "O formato do e-mail informado é inválido.";
    case "auth/user-disabled":
      return "Esta conta administrativa está desativada no Firebase Authentication.";
    case "auth/too-many-requests":
      return "Muitas tentativas de login. Aguarde alguns minutos e tente novamente.";
    case "auth/network-request-failed":
      return "Falha de conexão com o Firebase. Verifique sua internet.";
    case "auth/operation-not-allowed":
      return "O login por e-mail e senha não está habilitado no Firebase Authentication.";
    case "auth/invalid-api-key":
    case "auth/configuration-not-found":
      return "Configuração do Firebase inválida. Revise assets/js/config/firebase-config.js.";
    default:
      return err?.message || "Não foi possível autenticar. Tente novamente.";
  }
}

/**
 * Autentica a conta administrativa por e-mail e senha.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<import("firebase/auth").User>}
 */
export async function loginWithEmail(email, password) {
  if (!isFirebaseConfigured() || !auth) {
    throw new Error(
      "Firebase não configurado. Insira as credenciais reais em assets/js/config/firebase-config.js."
    );
  }

  const cleanEmail = (email || "").trim();
  if (!cleanEmail || !password) {
    throw new Error("Informe seu e-mail e sua senha para continuar.");
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return credential.user;
  } catch (err) {
    const friendly = new Error(mapAuthError(err));
    friendly.code = err?.code || "auth/unknown";
    throw friendly;
  }
}

/**
 * Encerra a sessão administrativa atual.
 * @returns {Promise<void>}
 */
export async function logoutUser() {
  if (!auth) return;
  await signOut(auth);
}

/**
 * Observa alterações no estado de autenticação (login, logout, renovação de sessão).
 * @param {(user: import("firebase/auth").User | null) => void} onChange
 * @param {(error: Error) => void} [onError]
 * @returns {() => void} função para cancelar a inscrição
 */
export function observeAuthState(onChange, onError) {
  if (!isFirebaseConfigured() || !auth) {
    if (typeof onChange === "function") {
      onChange(null);
    }
    return () => {};
  }

  return onAuthStateChanged(
    auth,
    (user) => {
      if (typeof onChange === "function") {
        onChange(user);
      }
    },
    (err) => {
      console.error("[AuthService] Erro no observer de autenticação:", err);
      if (typeof onError === "function") {
        onError(err);
      }
      if (typeof onChange === "function") {
        onChange(null);
      }
    }
  );
}

/**
 * Retorna o usuário autenticado atual, caso exista.
 */
export function getCurrentUser() {
  return auth ? auth.currentUser : null;
}
