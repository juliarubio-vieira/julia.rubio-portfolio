/**
 * Júlia Rubio Portfolio CMS — Visualização de Dados (SVG Nativo)
 * Renderiza gráficos leves, acessíveis, responsivos e alinhados à identidade
 * visual editorial do portfólio, sem dependências externas pesadas.
 */

let tooltipEl = null;

function ensureTooltip() {
  if (tooltipEl) return tooltipEl;
  tooltipEl = document.createElement("div");
  tooltipEl.className = "chart-tooltip";
  tooltipEl.setAttribute("role", "tooltip");
  tooltipEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(tooltipEl);
  return tooltipEl;
}

function showTooltip(event, title, detail) {
  const tip = ensureTooltip();
  tip.innerHTML = `<div class="chart-tooltip-title"></div><div class="chart-tooltip-detail"></div>`;
  tip.querySelector(".chart-tooltip-title").textContent = title;
  tip.querySelector(".chart-tooltip-detail").textContent = detail;
  tip.classList.add("visible");
  tip.setAttribute("aria-hidden", "false");
  positionTooltip(event);
}

function positionTooltip(event) {
  if (!tooltipEl || !tooltipEl.classList.contains("visible")) return;
  const pad = 12;
  const rect = tooltipEl.getBoundingClientRect();
  let x = (event.clientX || 0) + pad;
  let y = (event.clientY || 0) - rect.height - pad;

  if (x + rect.width > window.innerWidth - pad) {
    x = Math.max(pad, (event.clientX || 0) - rect.width - pad);
  }
  if (y < pad) {
    y = (event.clientY || 0) + pad;
  }

  tooltipEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
}

function hideTooltip() {
  if (!tooltipEl) return;
  tooltipEl.classList.remove("visible");
  tooltipEl.setAttribute("aria-hidden", "true");
}

function escapeText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderEmptyChart(container, title, subtitle) {
  container.innerHTML = `
    <div class="chart-empty">
      <div class="chart-empty-title">${escapeText(title)}</div>
      <p class="chart-empty-sub">${escapeText(subtitle)}</p>
    </div>
  `;
}

/**
 * Renderiza skeletons proporcionais em todos os painéis do Dashboard para evitar layout shift.
 */
export function renderDashboardSkeletons() {
  const kpiIds = [
    "stat-total-projects",
    "stat-published-projects",
    "stat-featured-projects",
    "stat-total-media"
  ];
  kpiIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.innerHTML = '<span class="skeleton skeleton-kpi" aria-hidden="true"></span>';
    }
  });

  const subIds = [
    "stat-total-sub",
    "stat-published-sub",
    "stat-featured-sub",
    "stat-media-sub"
  ];
  subIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.innerHTML = '<span class="skeleton skeleton-line-sm" aria-hidden="true"></span>';
    }
  });

  const catEl = document.getElementById("chart-categories");
  if (catEl) {
    catEl.innerHTML = `
      <div class="skeleton-bars" aria-busy="true" aria-label="Carregando gráfico de categorias">
        ${[88, 70, 66, 48, 36, 32]
          .map(
            (w) => `
          <div class="skeleton-bar-row">
            <span class="skeleton skeleton-label"></span>
            <span class="skeleton skeleton-bar" style="width:${w}%"></span>
          </div>`
          )
          .join("")}
      </div>
    `;
  }

  const timelineEl = document.getElementById("chart-timeline");
  if (timelineEl) {
    timelineEl.innerHTML = `
      <div class="skeleton-columns" aria-busy="true" aria-label="Carregando linha do tempo">
        ${[28, 34, 52, 92]
          .map((h) => `<span class="skeleton skeleton-col" style="height:${h}%"></span>`)
          .join("")}
      </div>
    `;
  }

  const compEl = document.getElementById("chart-composition");
  if (compEl) {
    compEl.innerHTML = `
      <div class="skeleton-donut-wrap" aria-busy="true" aria-label="Carregando composição do portfólio">
        <span class="skeleton skeleton-donut"></span>
        <div class="skeleton-donut-lines">
          <span class="skeleton skeleton-line"></span>
          <span class="skeleton skeleton-line"></span>
          <span class="skeleton skeleton-line-sm"></span>
        </div>
      </div>
    `;
  }

  const recentEl = document.getElementById("dashboard-recent-projects");
  if (recentEl) {
    recentEl.innerHTML = renderTableRowsSkeleton(4, true);
  }
}

/**
 * Gera skeleton para a tabela de projetos (ou tabela resumida do dashboard).
 * @param {number} count
 * @param {boolean} compact
 * @returns {string}
 */
export function renderTableRowsSkeleton(count = 5, compact = false) {
  if (compact) {
    const rows = Array.from({ length: count })
      .map(
        () => `
        <tr>
          <td style="width: 52px;"><span class="skeleton skeleton-thumb"></span></td>
          <td>
            <span class="skeleton skeleton-line" style="width: 140px; margin-bottom: 6px;"></span>
            <span class="skeleton skeleton-line-sm" style="width: 96px;"></span>
          </td>
          <td><span class="skeleton skeleton-pill"></span></td>
          <td style="text-align: right;"><span class="skeleton skeleton-btn"></span></td>
        </tr>`
      )
      .join("");
    return `<table class="projects-table" aria-busy="true"><tbody>${rows}</tbody></table>`;
  }

  return Array.from({ length: count })
    .map(
      () => `
      <tr aria-busy="true">
        <td><span class="skeleton skeleton-thumb"></span></td>
        <td>
          <span class="skeleton skeleton-line" style="width: 150px; margin-bottom: 6px;"></span>
          <span class="skeleton skeleton-line-sm" style="width: 100px;"></span>
        </td>
        <td>
          <div style="display:flex; gap:6px;">
            <span class="skeleton skeleton-pill"></span>
            <span class="skeleton skeleton-pill" style="width: 68px;"></span>
          </div>
        </td>
        <td><span class="skeleton skeleton-line-sm" style="width: 38px;"></span></td>
        <td><span class="skeleton skeleton-pill"></span></td>
        <td><span class="skeleton skeleton-pill" style="width: 72px;"></span></td>
        <td style="text-align: right;"><span class="skeleton skeleton-btn"></span></td>
      </tr>`
    )
    .join("");
}

/**
 * Gráfico 1: Distribuição de projetos por categoria (barras horizontais editoriais).
 * @param {HTMLElement} container
 * @param {Array<{ slug: string, label: string, count: number, sharePct: number }>} data
 * @param {number} totalProjects
 */
export function renderCategoryBarChart(container, data, totalProjects) {
  if (!container) return;

  if (!Array.isArray(data) || data.length === 0 || totalProjects === 0) {
    renderEmptyChart(
      container,
      "Sem categorias registradas",
      "Associe categorias aos projetos para visualizar a distribuição do portfólio."
    );
    return;
  }

  const maxCount = Math.max(...data.map((d) => d.count), 1);

  const rowsHtml = data
    .map((item, idx) => {
      const widthPct = Math.max(6, Math.round((item.count / maxCount) * 100));
      const isLeader = idx === 0;
      return `
        <div class="hbar-row" tabindex="0"
             data-tip-title="${escapeText(item.label)}"
             data-tip-detail="${item.count} ${item.count === 1 ? "projeto" : "projetos"} (${item.sharePct}% do portfólio)">
          <div class="hbar-meta">
            <span class="hbar-label">${escapeText(item.label)}</span>
            <span class="hbar-value mono-num">
              <strong>${item.count}</strong>
              <span class="hbar-pct">${item.sharePct}%</span>
            </span>
          </div>
          <div class="hbar-track" aria-hidden="true">
            <div class="hbar-fill ${isLeader ? "is-primary" : ""}" style="--bar-w: ${widthPct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");

  container.innerHTML = `<div class="hbar-list" role="list">${rowsHtml}</div>`;

  // Event delegation para tooltip sem múltiplos listeners
  container.onmousemove = (e) => {
    const row = e.target.closest(".hbar-row");
    if (!row) {
      hideTooltip();
      return;
    }
    showTooltip(e, row.dataset.tipTitle, row.dataset.tipDetail);
  };
  container.onmouseleave = hideTooltip;
}

/**
 * Gráfico 2: Evolução de projetos por ano (SVG responsivo com barras + linha de tendência).
 * @param {HTMLElement} container
 * @param {Array<{ year: string, count: number, featuredCount: number }>} data
 */
export function renderTimelineChart(container, data) {
  if (!container) return;

  if (!Array.isArray(data) || data.length === 0) {
    renderEmptyChart(
      container,
      "Sem dados anuais disponíveis",
      "Preencha o campo Ano (ex: 2026) nos projetos para acompanhar a linha do tempo."
    );
    return;
  }

  const width = 460;
  const height = 224;
  const padTop = 26;
  const padRight = 18;
  const padBottom = 34;
  const padLeft = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(...data.map((d) => d.count), 1);
  const niceMax = maxVal <= 4 ? maxVal : Math.ceil(maxVal / 2) * 2;
  const gridSteps = Math.min(4, niceMax);

  const gridLines = [];
  for (let i = 0; i <= gridSteps; i++) {
    const val = Math.round((niceMax / gridSteps) * i);
    const y = padTop + chartH - (val / niceMax) * chartH;
    gridLines.push(`
      <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" class="svg-grid-line" />
      <text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" class="svg-axis-label">${val}</text>
    `);
  }

  const slotW = chartW / data.length;
  const barW = Math.min(44, Math.max(20, slotW * 0.44));

  const points = [];
  const bars = data.map((d, idx) => {
    const cx = padLeft + slotW * idx + slotW / 2;
    const barH = Math.max(4, (d.count / niceMax) * chartH);
    const x = cx - barW / 2;
    const y = padTop + chartH - barH;
    const isLatest = idx === data.length - 1;
    points.push(`${cx.toFixed(1)},${y.toFixed(1)}`);

    const detail = `${d.count} ${d.count === 1 ? "projeto" : "projetos"}${
      d.featuredCount > 0
        ? ` · ${d.featuredCount} ${d.featuredCount === 1 ? "destaque" : "destaques"}`
        : ""
    }`;

    return `
      <g class="svg-bar-group" tabindex="0"
         data-tip-title="Ano ${escapeText(d.year)}"
         data-tip-detail="${escapeText(detail)}">
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}"
              rx="6" class="svg-bar ${isLatest ? "is-primary" : ""}" />
        <text x="${cx.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" class="svg-value-label">${d.count}</text>
        <text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" class="svg-x-label">${escapeText(d.year)}</text>
      </g>
    `;
  });

  const trendLine =
    data.length > 1
      ? `<polyline points="${points.join(" ")}" fill="none" class="svg-trend-line" />`
      : "";

  container.innerHTML = `
    <div class="svg-chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="timeline-svg" role="img" aria-label="Evolução de projetos por ano">
        ${gridLines.join("")}
        ${bars.join("")}
        ${trendLine}
      </svg>
    </div>
  `;

  container.onmousemove = (e) => {
    const grp = e.target.closest(".svg-bar-group");
    if (!grp) {
      hideTooltip();
      return;
    }
    showTooltip(e, grp.dataset.tipTitle, grp.dataset.tipDetail);
  };
  container.onmouseleave = hideTooltip;
}

/**
 * Gráfico 3: Composição do Portfólio (Donut SVG Destaques vs. Catálogo) +
 * Barras reais de curadoria (Bilíngue PT/EN, Mídias no Cloudinary e Links externos).
 *
 * @param {HTMLElement} container
 * @param {ReturnType<import("./analytics.js").computePortfolioAnalytics>} analytics
 */
export function renderCompositionChart(container, analytics) {
  if (!container) return;

  const { kpis, composition } = analytics;
  if (!kpis || kpis.totalProjects === 0) {
    renderEmptyChart(
      container,
      "Sem projetos para compor indicadores",
      "Cadastre ou importe projetos para acompanhar a curadoria e proporções."
    );
    return;
  }

  const r = 46;
  const cx = 60;
  const cy = 60;
  const circumference = 2 * Math.PI * r;
  const featuredRatio = kpis.totalProjects > 0 ? kpis.featuredProjects / kpis.totalProjects : 0;
  const dashFeatured = circumference * featuredRatio;
  const dashRemaining = Math.max(0, circumference - dashFeatured);

  container.innerHTML = `
    <div class="composition-grid">
      <div class="donut-block">
        <div class="donut-wrap" tabindex="0"
             data-tip-title="Destaques na Home"
             data-tip-detail="${kpis.featuredProjects} em destaque (${composition.featuredPct}%) · ${kpis.regularProjects} no catálogo geral">
          <svg viewBox="0 0 120 120" class="donut-svg" role="img" aria-label="Proporção de projetos em destaque">
            <circle cx="${cx}" cy="${cy}" r="${r}" class="donut-track" />
            <circle cx="${cx}" cy="${cy}" r="${r}" class="donut-segment"
                    stroke-dasharray="${dashFeatured.toFixed(2)} ${dashRemaining.toFixed(2)}"
                    transform="rotate(-90 ${cx} ${cy})" />
          </svg>
          <div class="donut-center">
            <span class="donut-pct">${composition.featuredPct}%</span>
            <span class="donut-sub">Home</span>
          </div>
        </div>
        <div class="donut-legend">
          <div class="legend-item">
            <span class="legend-dot is-primary"></span>
            <span class="legend-text">Destaques na Home</span>
            <strong class="mono-num">${kpis.featuredProjects}</strong>
          </div>
          <div class="legend-item">
            <span class="legend-dot is-neutral"></span>
            <span class="legend-text">Catálogo geral</span>
            <strong class="mono-num">${kpis.regularProjects}</strong>
          </div>
          <div class="legend-item">
            <span class="legend-dot is-status"></span>
            <span class="legend-text">Publicados / Rascunhos</span>
            <strong class="mono-num">${kpis.publishedProjects}/${kpis.draftProjects}</strong>
          </div>
        </div>
      </div>

      <div class="health-metrics">
        <div class="health-row" tabindex="0"
             data-tip-title="Descrições Bilíngues (PT / EN)"
             data-tip-detail="${kpis.bilingualReadyCount} de ${kpis.totalProjects} projetos possuem texto em Português e Inglês">
          <div class="health-meta">
            <span>Cobertura bilíngue (PT/EN)</span>
            <strong class="mono-num">${kpis.bilingualReadyCount}/${kpis.totalProjects} (${composition.bilingualPct}%)</strong>
          </div>
          <div class="health-track"><div class="health-fill is-ink" style="--bar-w:${composition.bilingualPct}%"></div></div>
        </div>

        <div class="health-row" tabindex="0"
             data-tip-title="Mídias no Cloudinary"
             data-tip-detail="${kpis.cloudinaryMediaCount} mídias no Cloudinary${kpis.legacyMediaCount > 0 ? ` · ${kpis.legacyMediaCount} URLs legadas pendentes` : ""}">
          <div class="health-meta">
            <span>Mídias migradas (Cloudinary)</span>
            <strong class="mono-num">${kpis.cloudinaryMediaCount}/${kpis.totalMedia} (${composition.cloudinaryPct}%)</strong>
          </div>
          <div class="health-track"><div class="health-fill is-primary" style="--bar-w:${composition.cloudinaryPct}%"></div></div>
        </div>

        <div class="health-row" tabindex="0"
             data-tip-title="Cases com Link Externo"
             data-tip-detail="${kpis.withExternalLinkCount} de ${kpis.totalProjects} projetos possuem link externo (Behance, site ou galeria)">
          <div class="health-meta">
            <span>Projetos com link externo</span>
            <strong class="mono-num">${kpis.withExternalLinkCount}/${kpis.totalProjects} (${composition.externalLinkPct}%)</strong>
          </div>
          <div class="health-track"><div class="health-fill is-secondary" style="--bar-w:${composition.externalLinkPct}%"></div></div>
        </div>
      </div>
    </div>
  `;

  container.onmousemove = (e) => {
    const target = e.target.closest("[data-tip-title]");
    if (!target) {
      hideTooltip();
      return;
    }
    showTooltip(e, target.dataset.tipTitle, target.dataset.tipDetail);
  };
  container.onmouseleave = hideTooltip;
}
