/**
 * Júlia Rubio Portfolio CMS — Serviço Cloudinary
 * Responsável pelo upload direto de mídias pelo navegador utilizando
 * Unsigned Upload Preset (sem expor API Secret ou credenciais privadas).
 */

export const CLOUDINARY_CLOUD_NAME = "rk9xptlv";
export const CLOUDINARY_UPLOAD_PRESET = "juliarubio-portfolio";

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml"
];

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm"
];

export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

/**
 * Verifica se as configurações públicas do Cloudinary foram preenchidas.
 * @returns {boolean}
 */
export function isCloudinaryConfigured() {
  const cloud = (CLOUDINARY_CLOUD_NAME || "").trim();
  const preset = (CLOUDINARY_UPLOAD_PRESET || "").trim();
  return Boolean(
    cloud &&
    preset &&
    !cloud.includes("SEU_CLOUD_NAME") &&
    !preset.includes("SEU_UPLOAD_PRESET")
  );
}

/**
 * Retorna o endpoint oficial de upload de imagens do Cloudinary.
 * @returns {string}
 */
export function getCloudinaryImageEndpoint() {
  return `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME.trim()}/image/upload`;
}

/**
 * Retorna o endpoint oficial de upload de vídeos do Cloudinary.
 * @returns {string}
 */
export function getCloudinaryVideoEndpoint() {
  return `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME.trim()}/video/upload`;
}

/**
 * Valida um arquivo de imagem antes do envio ao Cloudinary.
 * @param {File} file
 */
export function validateImageFile(file) {
  if (!(file instanceof File)) {
    throw new Error("Arquivo inválido. Selecione uma imagem válida.");
  }

  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const validExt = ["jpg", "jpeg", "jfif", "png", "webp", "gif", "avif", "svg"].includes(ext);

  if (!ALLOWED_IMAGE_TYPES.includes(mime) && !validExt) {
    throw new Error(
      `Formato de imagem não suportado (${file.name}). Utilize JPG, PNG, WebP, GIF, AVIF ou SVG.`
    );
  }

  if (file.size <= 0) {
    throw new Error(`O arquivo "${file.name}" está vazio.`);
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    const maxMb = Math.round(MAX_IMAGE_SIZE_BYTES / (1024 * 1024));
    const currentMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `A imagem "${file.name}" (${currentMb} MB) excede o limite máximo permitido de ${maxMb} MB.`
    );
  }
}

/**
 * Valida um arquivo de vídeo antes do envio ao Cloudinary.
 * @param {File} file
 */
export function validateVideoFile(file) {
  if (!(file instanceof File)) {
    throw new Error("Arquivo de vídeo inválido.");
  }

  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const validExt = ["mp4", "webm"].includes(ext);

  if (!ALLOWED_VIDEO_TYPES.includes(mime) && !validExt) {
    throw new Error(
      `Formato de vídeo não suportado (${file.name}). Utilize MP4 ou WebM.`
    );
  }

  if (file.size <= 0) {
    throw new Error(`O arquivo "${file.name}" está vazio.`);
  }

  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    const maxMb = Math.round(MAX_VIDEO_SIZE_BYTES / (1024 * 1024));
    const currentMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `O vídeo "${file.name}" (${currentMb} MB) excede o limite máximo permitido de ${maxMb} MB.`
    );
  }
}

/**
 * Executa a requisição HTTP POST para o endpoint do Cloudinary usando FormData.
 * @param {string} endpoint
 * @param {File} file
 * @returns {Promise<string>} secure_url retornada pelo Cloudinary
 */
async function postToCloudinary(endpoint, file) {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      "Cloudinary não configurado. Defina CLOUDINARY_CLOUD_NAME e CLOUDINARY_UPLOAD_PRESET em assets/js/services/cloudinary-service.js."
    );
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET.trim());

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      body: formData
    });
  } catch (networkErr) {
    console.error("[Cloudinary] Erro de rede no upload:", networkErr);
    throw new Error(
      "Falha de conexão com o Cloudinary. Verifique sua internet e tente novamente."
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  if (!response.ok) {
    const remoteMsg = data?.error?.message || `Erro HTTP ${response.status}`;
    console.error("[Cloudinary] Erro na resposta HTTP:", response.status, data);
    throw new Error(`Erro no upload para o Cloudinary: ${remoteMsg}`);
  }

  if (!data || !data.secure_url) {
    throw new Error("O Cloudinary não retornou a URL segura (secure_url) da mídia.");
  }

  return data.secure_url;
}

/**
 * Faz upload de uma imagem para o Cloudinary via Unsigned Upload Preset.
 *
 * @param {File} file - Objeto File selecionado pelo usuário
 * @returns {Promise<string>} URL segura (secure_url) da imagem na CDN do Cloudinary
 */
export async function uploadImageToCloudinary(file) {
  validateImageFile(file);
  const endpoint = getCloudinaryImageEndpoint();
  return postToCloudinary(endpoint, file);
}

/**
 * Faz upload de uma mídia (imagem ou vídeo MP4/WebM) para o Cloudinary.
 * Imagens utilizam uploadImageToCloudinary; vídeos utilizam o endpoint /video/upload.
 *
 * Nota sobre exclusão: a exclusão de documentos no Firestore não remove automaticamente
 * arquivos no Cloudinary por segurança (não expomos API Secret no navegador).
 * A limpeza de arquivos órfãos deve ser feita pelo painel do Cloudinary ou por uma
 * função serverless autenticada futuramente.
 *
 * @param {File} file
 * @returns {Promise<{ url: string, type: 'i' | 'v', name: string }>}
 */
export async function uploadMediaToCloudinary(file) {
  if (!(file instanceof File)) {
    throw new Error("Arquivo inválido.");
  }

  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const isVideo = mime.startsWith("video/") || ext === "mp4" || ext === "webm";

  if (isVideo) {
    validateVideoFile(file);
    const secureUrl = await postToCloudinary(getCloudinaryVideoEndpoint(), file);
    return {
      url: secureUrl,
      type: "v",
      name: file.name
    };
  }

  const secureUrl = await uploadImageToCloudinary(file);
  return {
    url: secureUrl,
    type: "i",
    name: file.name
  };
}

/**
 * Resolve caminhos de mídia para URLs absolutas (Cloudinary, URLs legadas preservadas)
 * e caminhos relativos locais (assets/...), considerando se a página atual está em /admin/.
 *
 * @param {string} path
 * @param {string} [prefix]
 * @returns {string}
 */
export function resolveMediaPath(path, prefix) {
  if (!path || typeof path !== "string") return "";

  const trimmed = path.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }

  const cleanPath = trimmed
    .replace(/^\.\.\//, "")
    .replace(/^\.\//, "")
    .replace(/^\//, "");

  const isInAdmin = window.location.pathname.includes("/admin");
  const defaultPrefix = isInAdmin ? "../" : "";
  const appliedPrefix = typeof prefix === "string" ? prefix : defaultPrefix;

  return appliedPrefix + cleanPath;
}

/**
 * Gera uma URL otimizada em tempo de exibição para imagens hospedadas no Cloudinary
 * utilizando transformações de URL (`f_auto`, `q_auto`, dimensões e recorte),
 * sem modificar as URLs originais persistidas no Firestore.
 *
 * URLs externas de outros provedores, vídeos, SVGs ou URLs já transformadas são
 * retornadas intactas.
 *
 * @param {string} url
 * @param {{ width?: number, height?: number, crop?: string, quality?: string, format?: string }} [options]
 * @returns {string}
 */
export function getOptimizedCloudinaryUrl(url, options = {}) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();

  if (!trimmed.includes("res.cloudinary.com") || !trimmed.includes("/image/upload/")) {
    return trimmed;
  }

  if (/\.svg(\?.*)?$/i.test(trimmed)) {
    return trimmed;
  }

  // Evita duplicar transformações caso a URL já contenha diretivas após /image/upload/
  const parts = trimmed.split("/image/upload/");
  if (parts.length !== 2) return trimmed;
  const [prefix, rest] = parts;
  if (/^(f_|q_|w_|h_|c_)/.test(rest)) {
    return trimmed;
  }

  const transforms = [
    `f_${options.format || "auto"}`,
    `q_${options.quality || "auto"}`
  ];
  if (options.width) transforms.push(`w_${Math.round(options.width)}`);
  if (options.height) transforms.push(`h_${Math.round(options.height)}`);
  if (options.width || options.height) {
    transforms.push(`c_${options.crop || "fill"}`);
  }

  return `${prefix}/image/upload/${transforms.join(",")}/${rest}`;
}
