/**
 * Júlia Rubio Portfolio CMS — Configuração Centralizada do Firebase
 * Utiliza o SDK Modular do Firebase via ES Modules (CDN oficial gstatic).
 * Nenhuma credencial privada ou chave administrativa deve ser inserida aqui.
 */

import {
  initializeApp,
  getApps,
  getApp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

export const FIREBASE_SDK_VERSION = "11.10.0";

/**
 * Credenciais públicas da aplicação Web do Firebase.
 * Substitua os placeholders pelos valores reais disponíveis em:
 * Firebase Console > Configurações do projeto > Seus aplicativos (Web).
 */
export const firebaseConfig = {
  apiKey: "AIzaSyDGCPr9W42ytnYQxrJkfvMlEAyBf5Er6ZE",
  authDomain: "juliarubio-portfolio.firebaseapp.com",
  projectId: "juliarubio-portfolio",
  storageBucket: "juliarubio-portfolio.firebasestorage.app",
  messagingSenderId: "984879993513",
  appId: "1:984879993513:web:6717fc868702159af18fb8"
};

const PLACEHOLDER_MARKERS = [
  "SUA_API_KEY",
  "SEU_PROJETO",
  "SEU_PROJECT_ID",
  "SEU_STORAGE_BUCKET",
  "SEU_MESSAGING_SENDER_ID",
  "SEU_APP_ID"
];

/**
 * Verifica se o firebaseConfig foi preenchido com credenciais reais.
 * @returns {boolean}
 */
export function isFirebaseConfigured() {
  const requiredFields = ["apiKey", "authDomain", "projectId", "appId"];
  return requiredFields.every((field) => {
    const val = (firebaseConfig[field] || "").trim();
    if (!val) return false;
    return !PLACEHOLDER_MARKERS.some((marker) => val.includes(marker));
  });
}

let app = null;
let auth = null;
let db = null;

if (isFirebaseConfigured()) {
  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (err) {
    console.error("[Firebase] Falha ao inicializar o aplicativo Firebase:", err);
  }
} else {
  console.warn(
    "[Firebase] Credenciais ainda estão com placeholders em assets/js/config/firebase-config.js."
  );
}

export { app, auth, db };
