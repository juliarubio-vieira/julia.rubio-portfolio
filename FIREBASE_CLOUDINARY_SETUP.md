# Guia de Configuração — Firebase + Cloudinary

Este projeto utiliza **Firebase (Cloud Firestore + Authentication)** para persistência e autenticação administrativa, e **Cloudinary** para upload e entrega de imagens/vídeos via CDN — 100% em JavaScript Vanilla com ES Modules (sem bundlers ou build).

---

## 1. Configuração do Firebase

1. Acesse o [Firebase Console](https://console.firebase.google.com/) e crie ou selecione o projeto.
2. Em **Configurações do projeto > Seus aplicativos**, registre um aplicativo **Web (`</>`)**.
3. Copie o objeto `firebaseConfig` e preencha o arquivo `assets/js/config/firebase-config.js`:

```javascript
export const firebaseConfig = {
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_PROJETO.firebaseapp.com",
  projectId: "SEU_PROJECT_ID",
  storageBucket: "SEU_STORAGE_BUCKET",
  messagingSenderId: "SEU_MESSAGING_SENDER_ID",
  appId: "SEU_APP_ID"
};
```

4. No menu lateral do Firebase Console, acesse **Build > Firestore Database** e crie o banco de dados em modo de produção.
5. Acesse **Build > Authentication > Sign-in method** e habilite o provedor **E-mail/senha**.
6. Em **Authentication > Users**, clique em **Add user** e crie manualmente a conta administrativa (não há cadastro público no painel).
7. Copie o **UID** gerado para a conta administrativa.
8. Em **Firestore Database > Rules**, cole o conteúdo do arquivo `firestore.rules`, substituindo `'UID_DO_ADMIN'` pelo UID real copiado no passo 7, e clique em **Publish**.

---

## 2. Configuração do Cloudinary

1. Acesse o [Cloudinary Console](https://console.cloudinary.com/).
2. No Dashboard, copie seu **Cloud Name**.
3. Acesse **Settings > Upload > Upload presets** e clique em **Add upload preset**.
4. Configure o preset:
   - **Signing Mode**: `Unsigned`
   - **Upload preset name**: defina um nome claro (ex: `portfolio_unsigned`)
   - **Folder** (opcional): `portfolio/projects`
   - Restrinja os formatos permitidos (`jpg`, `jpeg`, `png`, `webp`, `gif`, `avif`, `svg`, `mp4`, `webm`) e tamanho máximo conforme necessidade.
5. Salve o preset e preencha `assets/js/services/cloudinary-service.js`:

```javascript
export const CLOUDINARY_CLOUD_NAME = "SEU_CLOUD_NAME";
export const CLOUDINARY_UPLOAD_PRESET = "SEU_UPLOAD_PRESET";
```

> **Segurança:** nunca insira `API Secret` ou chaves privadas do Cloudinary no código frontend.
> **Exclusão de mídias:** remover uma imagem ou excluir um projeto no Firestore não remove automaticamente o arquivo armazenado no Cloudinary. Realize a limpeza de arquivos órfãos diretamente pelo painel Media Library do Cloudinary ou por uma futura função serverless autenticada.

---

## 3. Importação Idempotente de Dados Existentes

Caso possua dados exportados anteriormente (ex: CSV exportado do Table Editor do Supabase, backup JSON anterior ou o arquivo `data/legacy-projects.json`):

1. Faça login no painel administrativo (`/admin/`).
2. Acesse a aba **Configurações**.
3. Clique em **Importar JSON / CSV** e selecione o arquivo desejado.
4. A rotina verifica projetos existentes por `slug` e atualiza/insere sem gerar duplicidades, preservando todas as propriedades e URLs de imagens existentes.
