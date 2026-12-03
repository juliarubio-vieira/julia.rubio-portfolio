# Júlia Rubio — Portfolio & CMS

Portfólio profissional e editorial da designer gráfica **Júlia Rubio** (Sorocaba, SP — Brasil), acompanhado de um CMS estático integrado ao **Firebase (Firestore + Authentication)** e **Cloudinary**, pronto para deploy gratuito no **GitHub Pages**.

---

## Destaques do Projeto

- **Frontend Editorial de Alta Performance**: Desenvolvido em HTML5, CSS3 moderno e Vanilla JavaScript (ES Modules via CDN, sem bundlers ou build), com animações fluidas, mosaico de capa interativo, suporte bilíngue (Português / Inglês) e design responsivo.
- **CMS Integrado (`/admin/`)**: Painel administrativo minimalista para gerenciar projetos, fazer upload de mídias, editar blocos de processo criativo e reordenar destaques da página inicial.
- **Arquitetura Serverless com Firebase + Cloudinary**:
  - **Firebase Authentication**: Login administrativo por e-mail e senha sem cadastro público.
  - **Cloud Firestore**: Armazenamento de projetos e categorias com regras de segurança restritas ao UID administrativo.
  - **Cloudinary**: Upload direto de imagens e vídeos via Unsigned Upload Preset com entrega por CDN (`secure_url`).
- **Resiliência & Fallback Automático**: Caso o Firebase ainda não esteja configurado ou esteja offline, o portfólio público carrega automaticamente `data/legacy-projects.json`.

---

## Estrutura do Repositório

```text
julia.rubio-portfolio/
├── admin/                             # Painel Administrativo CMS
│   ├── css/
│   │   └── admin.css                  # Design system do painel
│   ├── js/
│   │   ├── admin.js                   # Entry point ES Module, router, destaques e configurações
│   │   ├── auth.js                    # Proteção de sessão com Firebase Authentication
│   │   ├── media.js                   # Upload Cloudinary, drag-and-drop e capa
│   │   └── projects.js                # CRUD completo de projetos e blocos PROC
│   └── index.html                     # Interface do painel administrativo
│
├── assets/
│   ├── css/                           # Fontes e estilos
│   ├── icons/                         # Favicons
│   ├── images/                        # Assets visuais auxiliares
│   └── js/
│       ├── config/
│       │   └── firebase-config.js     # Inicialização centralizada do Firebase (CDN Modular)
│       ├── services/
│       │   ├── auth-service.js        # signInWithEmailAndPassword, signOut, onAuthStateChanged
│       │   ├── project-service.js     # CRUD Firestore e importação idempotente JSON/CSV
│       │   └── cloudinary-service.js  # Upload direto Cloudinary (Unsigned Preset) e validação
│       └── portfolio-data.js          # Camada de dados pública (Firestore + cache + fallback)
│
├── data/
│   └── legacy-projects.json           # Backup normalizado de 36 projetos e 6 categorias
│
├── firestore.rules                    # Regras de segurança do Cloud Firestore
├── FIREBASE_CLOUDINARY_SETUP.md       # Guia passo a passo de configuração
├── index.html                         # Página principal do portfólio público
└── README.md                          # Documentação do projeto
```

---

## Como Executar Localmente

O projeto é 100% estático (HTML/CSS/JS com ES Modules). Por utilizar ES Modules, execute sempre via servidor HTTP local (não abra via `file://`):

```bash
# Com Node:
node .codex-local-preview.js . 8085

# Ou com Python:
python -m http.server 8085
```

Acesse no navegador:
- **Portfólio Público**: `http://127.0.0.1:8085/`
- **Painel Administrativo**: `http://127.0.0.1:8085/admin/`

---

## Configuração

Siga o guia completo em [`FIREBASE_CLOUDINARY_SETUP.md`](FIREBASE_CLOUDINARY_SETUP.md) para preencher:
1. `assets/js/config/firebase-config.js` (`firebaseConfig`)
2. `assets/js/services/cloudinary-service.js` (`CLOUDINARY_CLOUD_NAME` e `CLOUDINARY_UPLOAD_PRESET`)
3. `firestore.rules` (substituir `'UID_DO_ADMIN'` pelo UID administrativo no Firebase Console)
