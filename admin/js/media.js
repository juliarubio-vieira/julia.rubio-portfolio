/**
 * Júlia Rubio Portfolio CMS — Gerenciador de Mídias (Cloudinary)
 * Realiza upload direto pelo navegador para o Cloudinary via Unsigned Upload Preset,
 * utiliza URLs transformadas para thumbnails no editor preservando URLs originais no Firestore,
 * e gerencia reordenação via SortableJS com event delegation.
 */

import {
  isCloudinaryConfigured,
  uploadMediaToCloudinary,
  resolveMediaPath,
  getOptimizedCloudinaryUrl
} from "../../assets/js/services/cloudinary-service.js";

export const ADMIN_IMG_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20120%20120%22%3E%3Crect%20width%3D%22120%22%20height%3D%22120%22%20fill%3D%22%23f5f4f1%22/%3E%3Cpath%20d%3D%22M42%2078l14-18%2011%2014%208-10%2013%2014H42z%22%20fill%3D%22%23d4d1ca%22/%3E%3Ccircle%20cx%3D%2250%22%20cy%3D%2246%22%20r%3D%226%22%20fill%3D%22%23d4d1ca%22/%3E%3C/svg%3E";

function normalizeUrlForCompare(u) {
  return (u || "")
    .trim()
    .replace(/^\.\.\//, "")
    .replace(/^\.\//, "")
    .replace(/^\//, "")
    .replace(/#t=.*$/, "");
}

const MediaManager = {
  items: [],
  currentSlug: "temp",
  sortableInstance: null,
  isUploading: false,
  eventsBound: false,

  init() {
    this.bindDropzone();
    this.bindGridDelegation();
  },

  setMedia(mediaList, coverUrl, projectSlug = "temp") {
    this.currentSlug = projectSlug || "temp";
    this.items = [];
    const normCover = normalizeUrlForCompare(coverUrl);

    if (Array.isArray(mediaList)) {
      mediaList.forEach((m) => {
        let type = "i";
        let url = "";
        let poster = "";
        let scrollPct = 50;

        if (Array.isArray(m)) {
          type = m[0];
          url = m[1] || "";
          if (type === "w") {
            scrollPct = m[2] || 50;
          } else if (type === "v") {
            poster = m[2] || "";
            if (!/\.(mp4|webm)$/i.test(url) && !url.startsWith("http")) {
              url = url + ".mp4";
            }
          }
        } else if (m && typeof m === "object") {
          type = m.type || "i";
          url = m.url || "";
          poster = m.poster || "";
          scrollPct = m.scrollPct || 50;
        }

        const cleanUrl = url.trim();
        if (!cleanUrl) return;

        const normUrl = normalizeUrlForCompare(cleanUrl);
        const normPoster = normalizeUrlForCompare(poster);
        const isCover = Boolean(
          normCover &&
            ((normUrl && normUrl === normCover && type !== "v") ||
              (normPoster && normPoster === normCover))
        );

        this.items.push({
          id: "m_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
          type,
          url: cleanUrl,
          poster,
          scrollPct,
          isCover
        });
      });
    }

    if (this.items.length > 0 && !this.items.some((it) => it.isCover)) {
      const firstImg = this.items.find((it) => it.type !== "v") || this.items[0];
      firstImg.isCover = true;
    }

    this.renderGrid();
  },

  getMedia() {
    return this.items.map((it) => {
      if (it.type === "w") {
        return { type: "w", url: it.url, scrollPct: Number(it.scrollPct || 50) };
      }
      if (it.type === "v") {
        const cleanVid = it.url.startsWith("http")
          ? it.url
          : it.url.replace(/\.mp4$/i, "");
        return { type: "v", url: cleanVid, poster: it.poster || "" };
      }
      return { type: "i", url: it.url };
    });
  },

  getCoverUrl() {
    const coverItem = this.items.find((it) => it.isCover);
    const target = coverItem || this.items.find((it) => it.type !== "v") || this.items[0];
    if (!target) return "";
    if (target.type === "v") {
      if (target.poster) return target.poster;
      if (!target.url.startsWith("http")) {
        return target.url.replace(/\.(mp4|webm)$/i, ".webp");
      }
    }
    return target.url;
  },

  bindDropzone() {
    if (this.eventsBound) return;
    const dropzone = document.getElementById("media-dropzone");
    const fileInput = document.getElementById("media-file-input");

    if (!dropzone || !fileInput) return;
    this.eventsBound = true;

    dropzone.addEventListener("click", () => {
      if (this.isUploading) return;
      fileInput.click();
    });

    fileInput.addEventListener("change", async (e) => {
      if (e.target.files && e.target.files.length > 0) {
        await this.handleFiles(Array.from(e.target.files));
        fileInput.value = "";
      }
    });

    ["dragenter", "dragover"].forEach((eventName) => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach((eventName) => {
      dropzone.addEventListener(eventName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove("dragover");
      });
    });

    dropzone.addEventListener("drop", async (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        await this.handleFiles(Array.from(e.dataTransfer.files));
      }
    });
  },

  bindGridDelegation() {
    const gridEl = document.getElementById("media-items-grid");
    if (!gridEl || gridEl.dataset.delegated === "1") return;
    gridEl.dataset.delegated = "1";

    gridEl.addEventListener("click", (e) => {
      const coverBtn = e.target.closest(".btn-make-cover");
      if (coverBtn) {
        e.stopPropagation();
        const idx = Number(coverBtn.dataset.index);
        if (!Number.isNaN(idx)) this.setCover(idx);
        return;
      }

      const deleteBtn = e.target.closest(".btn-delete-media");
      if (deleteBtn) {
        e.stopPropagation();
        const idx = Number(deleteBtn.dataset.index);
        if (!Number.isNaN(idx)) this.removeMedia(idx);
      }
    });
  },

  async handleFiles(files) {
    if (this.isUploading) {
      window.showToast("Aguarde o término do upload em andamento.", "info");
      return;
    }

    if (!isCloudinaryConfigured()) {
      window.showToast(
        "Cloudinary não configurado. Defina CLOUDINARY_CLOUD_NAME e CLOUDINARY_UPLOAD_PRESET em assets/js/services/cloudinary-service.js.",
        "error"
      );
      return;
    }

    this.isUploading = true;
    const progressContainer = document.getElementById("media-upload-progress");
    const progressFill = document.getElementById("upload-progress-fill");
    const progressText = document.getElementById("upload-pct-text");
    const statusText = document.getElementById("upload-status-text");

    if (progressContainer) progressContainer.style.display = "block";
    if (progressFill) progressFill.style.width = "0%";
    if (progressText) progressText.textContent = "0%";

    const total = files.length;
    let completed = 0;
    let failed = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
          if (statusText) {
            statusText.textContent = `Enviando ${file.name} para o Cloudinary (${i + 1}/${total})...`;
          }

          const uploadResult = await uploadMediaToCloudinary(file);

          const hasValidImageCover = this.items.some((it) => it.isCover && it.type !== "v");
          const shouldBeCover =
            uploadResult.type !== "v" ? !hasValidImageCover : this.items.length === 0;
          if (shouldBeCover) {
            this.items.forEach((it) => {
              it.isCover = false;
            });
          }

          this.items.push({
            id: "m_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
            type: uploadResult.type,
            url: uploadResult.url,
            isCover: shouldBeCover
          });

          completed++;
        } catch (err) {
          failed++;
          console.error("[MediaManager] Erro no upload Cloudinary:", err);
          window.showToast(err?.message || `Erro ao enviar "${file.name}".`, "error");
        }

        const pct = Math.round(((i + 1) / total) * 100);
        if (progressFill) progressFill.style.width = pct + "%";
        if (progressText) progressText.textContent = pct + "%";
      }
    } finally {
      this.isUploading = false;
      if (progressContainer) {
        setTimeout(() => {
          progressContainer.style.display = "none";
          if (progressFill) progressFill.style.width = "0%";
        }, 700);
      }
    }

    if (completed > 0) {
      window.showToast(
        `${completed} mídia(s) enviada(s) ao Cloudinary com sucesso.`,
        "success"
      );
      this.renderGrid();
    } else if (failed === 0) {
      this.renderGrid();
    }
  },

  renderGrid() {
    const gridEl = document.getElementById("media-items-grid");
    if (!gridEl) return;

    if (this.items.length === 0) {
      gridEl.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: var(--text-subtle); font-size: 13px;">
          Nenhuma mídia adicionada ainda. Arraste arquivos acima para adicionar à galeria deste projeto.
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();

    this.items.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = `media-item ${item.isCover ? "is-cover" : ""}`;
      card.dataset.index = index;
      card.dataset.id = item.id;

      const resolvedUrl = resolveMediaPath(item.url);
      const previewUrl =
        item.type === "v"
          ? resolvedUrl
          : getOptimizedCloudinaryUrl(resolvedUrl, { width: 320, height: 320, crop: "fill" });

      let mediaTag = "";
      if (item.type === "v") {
        const posterAttr = item.poster
          ? `poster="${getOptimizedCloudinaryUrl(resolveMediaPath(item.poster), { width: 320, height: 320 })}"`
          : "";
        mediaTag = `
          <video src="${previewUrl}" ${posterAttr} muted playsinline loop preload="metadata"></video>
          <div style="position: absolute; top: 6px; right: 6px; background: rgba(23,23,23,0.75); color: #fff; font-family: var(--font-mono); font-size: 9px; padding: 2px 6px; border-radius: 999px;">MP4</div>
        `;
      } else {
        mediaTag = `<img src="${previewUrl}" alt="Mídia ${index + 1}" width="160" height="160" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${ADMIN_IMG_PLACEHOLDER}'">`;
      }

      const canBeCover = item.type !== "v" || Boolean(item.poster) || !item.url.startsWith("http");

      card.innerHTML = `
        ${mediaTag}
        ${item.isCover ? '<span class="media-cover-badge">Capa</span>' : ""}
        <div class="media-actions">
          ${
            canBeCover
              ? `
          <button type="button" class="media-action-btn btn-make-cover" title="Definir como Imagem de Capa" data-index="${index}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="${item.isCover ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>
          </button>`
              : ""
          }
          <button type="button" class="media-action-btn btn-delete-media" title="Remover Mídia" data-index="${index}" style="color: var(--accent-red);">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      `;

      fragment.appendChild(card);
    });

    gridEl.innerHTML = "";
    gridEl.appendChild(fragment);

    if (window.Sortable && !this.sortableInstance) {
      this.sortableInstance = window.Sortable.create(gridEl, {
        animation: 180,
        ghostClass: "sortable-ghost",
        onEnd: (evt) => {
          const moved = this.items.splice(evt.oldIndex, 1)[0];
          this.items.splice(evt.newIndex, 0, moved);
          this.renderGrid();
        }
      });
    }
  },

  setCover(index) {
    const target = this.items[index];
    if (!target) return;
    if (target.type === "v" && !target.poster && target.url.startsWith("http")) {
      window.showToast("Escolha uma imagem estática para ser a capa do projeto.", "error");
      return;
    }
    this.items.forEach((it, i) => {
      it.isCover = i === index;
    });
    this.renderGrid();
    window.showToast(
      "Imagem de capa atualizada. Clique em 'Salvar Projeto' para confirmar.",
      "info"
    );
  },

  async removeMedia(index) {
    const item = this.items[index];
    if (!item) return;

    if (!confirm("Tem certeza que deseja remover esta mídia da galeria?")) {
      return;
    }

    const wasCover = item.isCover;
    this.items.splice(index, 1);

    if (wasCover && this.items.length > 0) {
      const nextImg = this.items.find((it) => it.type !== "v") || this.items[0];
      nextImg.isCover = true;
    }

    this.renderGrid();
    window.showToast("Mídia removida da galeria. Salve o projeto para confirmar.", "info");
  }
};

window.ADMIN_IMG_PLACEHOLDER = ADMIN_IMG_PLACEHOLDER;
window.MediaManager = MediaManager;

export { MediaManager };
