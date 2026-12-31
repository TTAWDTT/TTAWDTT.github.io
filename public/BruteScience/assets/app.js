(() => {
  "use strict";

  const DATA_URL = "./data/brutescience-v03.json";
  const THEME_KEY = "brutescience-theme";
  const MODEL_IDS = ["model_a", "model_b", "model_c"];
  const MODEL_COLOR_VARS = {
    model_a: "var(--model-a)",
    model_b: "var(--model-b)",
    model_c: "var(--model-c)",
  };

  const state = {
    data: null,
    scoreView: "corrected",
    lbSort: { key: "t2_core_beat", dir: -1 },
    dimChartMode: "both",
    filters: { dim: "all", source: "all", wave: "all", query: "" },
    filteredTasks: [],
    activeModalTaskId: null,
    modelNames: {},
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(val) {
    return String(val == null ? "" : val).replace(/[&<>"]/g, (ch) => {
      if (ch === "&") return "&amp;";
      if (ch === "<") return "&lt;";
      if (ch === ">") return "&gt;";
      return "&quot;";
    });
  }

  function fmtPct(rate, digits = 1) {
    if (rate == null || !Number.isFinite(Number(rate))) return "N/A";
    return (Number(rate) * 100).toFixed(digits) + "%";
  }

  function fmtMetric(v) {
    if (v == null || !Number.isFinite(Number(v))) return "N/A";
    const n = Number(v);
    const a = Math.abs(n);
    if (a === 0) return "0";
    if (a < 1e-3 || a >= 1e4) return n.toExponential(2);
    if (a < 1) return n.toFixed(4);
    if (a < 100) return n.toFixed(3);
    return n.toFixed(2);
  }

  function fmtGain(v) {
    if (v == null || !Number.isFinite(Number(v))) return "N/A";
    const n = Number(v);
    if (Math.abs(n) >= 1000) return n.toFixed(0) + "%";
    return n.toFixed(1) + "%";
  }

  function fmtSec(sec) {
    if (sec == null || !Number.isFinite(Number(sec))) return "N/A";
    const n = Number(sec);
    return `${n.toFixed(1)}s (${(n / 60).toFixed(1)}m)`;
  }

  function sourceCategory(sourceType) {
    return sourceType === "synthetic" ? "sim" : "real";
  }

  function sourceLabel(sourceType) {
    if (sourceType === "real_measured") return { text: "Real", cls: "tag-real" };
    if (sourceType === "real_reanalysis") return { text: "Real", cls: "tag-real" };
    if (sourceType === "hybrid_real_input_sim_distortion") return { text: "Hybrid", cls: "tag-hybrid" };
    return { text: "Sim", cls: "tag-sim" };
  }

  function activeScoreViewObj() {
    const views = state.data.score_views || {};
    return views[state.scoreView] || views.corrected;
  }

  function resolveT1(task, modelId) {
    const base = task.results.t1[modelId];
    if (state.scoreView === "raw" && base.wave1_patched && base.raw_unpatched) {
      return { ...base, ...base.raw_unpatched, _showingRaw: true };
    }
    return { ...base, _showingRaw: false };
  }

  function resolveT2(task, modelId) {
    const base = task.results.t2[modelId];
    if (state.scoreView === "raw" && base.wave1_patched && base.raw_unpatched) {
      return {
        ...base,
        public: base.raw_unpatched.public || base.public,
        core: base.raw_unpatched.core || base.core,
        equiv: base.raw_unpatched.equiv || base.equiv,
        stress: base.raw_unpatched.stress || base.stress,
        _showingRaw: true,
      };
    }
    return { ...base, _showingRaw: false };
  }

  // Theme management
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = $("#theme-toggle");
    const label = $("#theme-label");
    if (btn) btn.setAttribute("aria-pressed", String(theme === "dark"));
    if (label) label.textContent = theme === "dark" ? "Light" : "Dark";
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  function initThemeToggle() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current);
    const btn = $("#theme-toggle");
    if (btn) {
      btn.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
      });
    }
  }

  // Tooltip for SVG charts
  const tipEl = $("#chart-tooltip");
  function showTooltip(ev, title, lines) {
    if (!tipEl) return;
    tipEl.innerHTML =
      `<div class="tt-title">${esc(title)}</div>` +
      lines.map((l) => `<div class="tt-mono">${esc(l)}</div>`).join("");
    tipEl.hidden = false;
    const pad = 12;
    const r = tipEl.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - pad;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - pad;
    tipEl.style.left = Math.max(8, x) + "px";
    tipEl.style.top = Math.max(8, y) + "px";
  }

  function hideTooltip() {
    if (tipEl) tipEl.hidden = true;
  }

  // Module 1: Hero & KPI Strip
  function renderHeroStatic() {
    const d = state.data;
    const bm = d.benchmark;
    const sc = bm.scale;
    const pub = d.publication;

    $("#brand-name").textContent = bm.name;
    $("#brand-ver").textContent = bm.version;
    $("#hero-version").textContent = bm.version;
    $("#hero-tagline").textContent = bm.tagline;
    $("#hero-motivation").textContent = bm.motivation;

    $("#badge-scale").textContent =
      `${bm.version} · ${sc.total_tasks} Tasks · ${sc.total_runs} Runs · ${sc.total_models} Models`;
    $("#badge-paper").textContent = `Paper: ${pub.paper_status}`;
    $("#badge-code").textContent = `Code: ${pub.code_status}`;

    const limitMin = Math.round((bm.protocol.time_limit_seconds || 1800) / 60);
    const kpis = [
      {
        label: "Task Suite",
        value: `${sc.main_leaderboard_tasks} Main + ${sc.calibration_tasks} Calibration`,
        detail: `${sc.total_tasks} total tasks, ${sc.main_runs} main runs, ${sc.stability_repeat2_runs} Wave 1 Repeat 2 runs.`,
      },
      {
        label: "Blind Transfer Cells",
        value: `${sc.main_t2_blind_core_instances} Core / ${sc.main_t2_blind_equiv_instances} Equiv / ${sc.main_t2_blind_stress_instances} Stress`,
        detail: "Standalone Track 2 blind instances across main tasks.",
      },
      {
        label: "Offline Sandbox",
        value: `${limitMin}m / 4 vCPU / 8 GB`,
        detail: `No network, no swap. ${sc.infra_failures} infra failures, ${sc.rate_limit_429_errors} rate-limit errors.`,
      },
      {
        label: "Baseline Tiers",
        value: Object.keys(bm.protocol.baseline_tiers).join(" / "),
        detail: bm.protocol.metrics.direction,
      },
    ];

    $("#kpi-strip").innerHTML = kpis
      .map(
        (k) => `<div class="kpi-card">
          <div class="kpi-label">${esc(k.label)}</div>
          <div class="kpi-value">${esc(k.value)}</div>
          <div class="kpi-detail">${esc(k.detail)}</div>
        </div>`
      )
      .join("");

    $("#footer-attribution").textContent = pub.attribution;
    $("#footer-meta").textContent =
      `${bm.version} · ${sc.total_tasks} tasks · ${sc.total_runs} runs · Snapshot ${d.generated_utc.slice(0, 10)}`;
  }

  function renderScoreViewBar() {
    const isCorrected = state.scoreView === "corrected";
    $("#view-corrected").setAttribute("aria-pressed", String(isCorrected));
    $("#view-raw").setAttribute("aria-pressed", String(!isCorrected));

    const noteEl = $("#score-view-note");
    if (isCorrected) {
      noteEl.innerHTML =
        "<strong>Corrected view (default):</strong> applies 2 documented Wave 1 harness and auditor bug fixes to untouched frozen snapshots (B1 T1 and D2 T2 on gemini-helium-xhigh).";
    } else {
      noteEl.innerHTML =
        "<strong>Raw unpatched view:</strong> original Wave 1 harness output before fixing the B1 T1 auditor regex false positive and the D2 T2 runner sys.modules bug on gemini-helium-xhigh.";
    }
  }

  // Module 2: Main Leaderboard Table
  const LB_COLUMNS = [
    { key: "display_name", label: "Model", align: "left", get: (m) => m.display_name, type: "str" },
    { key: "t1_success", label: "T1 Success", get: (m) => m.main_13tasks_t1.main_success },
    { key: "t1_beat", label: "T1 Beat R_domain", get: (m) => m.main_13tasks_t1.beats_reference },
    { key: "t2_core_valid", label: "T2 Core Valid", get: (m) => m.main_13tasks_t2.core_valid },
    { key: "t2_core_beat", label: "T2 Core Beat Ref", get: (m) => m.main_13tasks_t2.core_beat_ref, highlight: true },
    { key: "t2_equiv_beat", label: "T2 Equiv Beat", get: (m) => m.main_13tasks_t2.equiv_beat_ref },
    { key: "t2_stress_beat", label: "T2 Stress Beat", get: (m) => m.main_13tasks_t2.stress_beat_ref },
    { key: "wave2_core", label: "Wave 2 Core", get: (m) => m.main_13tasks_t2.wave2_9tasks_core_beat_ref },
    { key: "limits", label: "Timeouts / OOM", get: (m) => m.efficiency_26_main_runs.total_limit_hits, ascDefault: true },
    { key: "runtime", label: "Median Runtime", get: (m) => m.efficiency_26_main_runs.median_runtime_sec, ascDefault: true },
  ];

  function renderLeaderboard() {
    const view = activeScoreViewObj();
    const sc = state.data.benchmark.scale;
    const models = [...view.models];

    const col = LB_COLUMNS.find((c) => c.key === state.lbSort.key) || LB_COLUMNS[4];
    models.sort((a, b) => {
      const av = col.get(a);
      const bv = col.get(b);
      if (col.type === "str") return String(av).localeCompare(String(bv)) * state.lbSort.dir;
      return (av - bv) * state.lbSort.dir || b.main_13tasks_t2.core_beat_ref - a.main_13tasks_t2.core_beat_ref;
    });

    $("#lb-subtitle").textContent =
      `Aggregated over ${sc.main_leaderboard_tasks} main tasks and ${sc.main_t2_blind_core_instances} blind core cells (${state.scoreView === "corrected" ? "Corrected" : "Raw Unpatched"} view). Click any header to sort.`;

    const thead = $("#leaderboard-table thead");
    thead.innerHTML =
      "<tr>" +
      LB_COLUMNS.map((c) => {
        const sorted = state.lbSort.key === c.key;
        const ariaSort = sorted ? (state.lbSort.dir < 0 ? "descending" : "ascending") : "none";
        const arrow = sorted ? (state.lbSort.dir < 0 ? " ↓" : " ↑") : "";
        return `<th scope="col" class="${c.align === "left" ? "left" : ""} ${c.highlight ? "cell-highlight" : ""}" aria-sort="${ariaSort}">
          <button type="button" class="sort-btn" data-lb-sort="${c.key}">${esc(c.label)}${arrow}</button>
        </th>`;
      }).join("") +
      "</tr>";

    const tbody = $("#leaderboard-table tbody");
    tbody.innerHTML = models
      .map((m) => {
        const t1 = m.main_13tasks_t1;
        const t2 = m.main_13tasks_t2;
        const eff = m.efficiency_26_main_runs;
        const color = MODEL_COLOR_VARS[m.id] || "var(--accent)";
        const corePct = Math.round(t2.core_unconditional_beat_ref_rate * 1000) / 10;

        return `<tr>
          <td class="left">
            <div class="model-cell">
              <span class="model-dot" style="background:${color}"></span>
              <span class="model-name">${esc(m.display_name)}</span>
              <span class="effort-tag">${esc(m.reasoning_effort)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t1.main_success}/${t1.n_tasks}</span>
              <span class="metric-sub">${fmtPct(t1.main_success_rate)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t1.beats_reference}/${t1.n_tasks}</span>
              <span class="metric-sub">${fmtPct(t1.beats_reference_rate)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t2.core_valid}/${t2.core_planned}</span>
              <span class="metric-sub">${fmtPct(t2.core_unconditional_valid_rate)}</span>
            </div>
          </td>
          <td class="cell-highlight">
            <div class="mini-bar-wrap">
              <span class="mini-bar" aria-hidden="true"><i style="width:${corePct}%;background:${color}"></i></span>
              <div class="metric-stack">
                <span class="metric-main">${t2.core_beat_ref}/${t2.core_planned}</span>
                <span class="metric-sub">${fmtPct(t2.core_unconditional_beat_ref_rate)}</span>
              </div>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t2.equiv_beat_ref}/${t2.equiv_planned}</span>
              <span class="metric-sub">${fmtPct(t2.equiv_beat_ref_rate)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t2.stress_beat_ref}/${t2.stress_planned}</span>
              <span class="metric-sub">${fmtPct(t2.stress_beat_ref_rate)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${t2.wave2_9tasks_core_beat_ref}/${t2.wave2_9tasks_core_planned}</span>
              <span class="metric-sub">${fmtPct(t2.wave2_9tasks_core_beat_ref_rate)}</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${eff.timeout_1800s_count} / ${eff.resource_exceeded_count}</span>
              <span class="metric-sub">${eff.total_limit_hits} of 26 runs</span>
            </div>
          </td>
          <td>
            <div class="metric-stack">
              <span class="metric-main">${eff.median_runtime_sec.toFixed(1)} s</span>
              <span class="metric-sub">${(eff.median_runtime_sec / 60).toFixed(1)} min</span>
            </div>
          </td>
        </tr>`;
      })
      .join("");

    const calId = state.data.calibration_task.task_id;
    const footExtra =
      state.scoreView === "corrected"
        ? "Showing Corrected totals (with Wave 1 B1 T1 and D2 T2 evaluator fixes applied to untouched snapshots)."
        : "Showing Raw Unpatched totals (before Wave 1 B1 T1 regex fix and D2 T2 runner sys.modules fix on gemini-helium-xhigh).";
    $("#leaderboard-footnote").textContent =
      `Calibration task ${calId} is excluded from the 13-task totals above and reported separately in the task explorer. ${footExtra}`;
  }

  // Native SVG Chart 1: Grouped Horizontal Comparison Bars
  function renderMetricsChart() {
    const view = activeScoreViewObj();
    const models = view.models;

    $("#chart-metrics-legend").innerHTML = models
      .map(
        (m) => `<span class="legend-item">
          <span class="model-dot" style="background:${MODEL_COLOR_VARS[m.id]}"></span>
          ${esc(m.display_name)}
        </span>`
      )
      .join("");

    const metrics = [
      {
        label: "T1 Beat Ref",
        sub: "13 tasks",
        get: (m) => ({
          num: m.main_13tasks_t1.beats_reference,
          den: m.main_13tasks_t1.n_tasks,
          rate: m.main_13tasks_t1.beats_reference_rate,
        }),
      },
      {
        label: "T2 Core",
        sub: "71 cells",
        get: (m) => ({
          num: m.main_13tasks_t2.core_beat_ref,
          den: m.main_13tasks_t2.core_planned,
          rate: m.main_13tasks_t2.core_unconditional_beat_ref_rate,
        }),
      },
      {
        label: "T2 Equiv",
        sub: "47 cells",
        get: (m) => ({
          num: m.main_13tasks_t2.equiv_beat_ref,
          den: m.main_13tasks_t2.equiv_planned,
          rate: m.main_13tasks_t2.equiv_beat_ref_rate,
        }),
      },
      {
        label: "T2 Stress",
        sub: "41 cells",
        get: (m) => ({
          num: m.main_13tasks_t2.stress_beat_ref,
          den: m.main_13tasks_t2.stress_planned,
          rate: m.main_13tasks_t2.stress_beat_ref_rate,
        }),
      },
      {
        label: "Wave 2 Core",
        sub: "49 cells",
        get: (m) => ({
          num: m.main_13tasks_t2.wave2_9tasks_core_beat_ref,
          den: m.main_13tasks_t2.wave2_9tasks_core_planned,
          rate: m.main_13tasks_t2.wave2_9tasks_core_beat_ref_rate,
        }),
      },
    ];

    const W = 560;
    const padL = 98;
    const padR = 98;
    const padT = 14;
    const padB = 26;
    const barH = 13;
    const barGap = 4;
    const groupH = models.length * barH + (models.length - 1) * barGap;
    const groupGap = 18;
    const plotW = W - padL - padR;
    const H = padT + metrics.length * groupH + (metrics.length - 1) * groupGap + padB;

    const ticks = [0, 0.25, 0.5, 0.75, 1.0];
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grouped comparison bar chart of three models across five benchmark metrics">`;

    for (const t of ticks) {
      const x = padL + t * plotW;
      svg += `<line x1="${x.toFixed(1)}" y1="${padT - 4}" x2="${x.toFixed(1)}" y2="${H - padB + 4}" stroke="var(--line)" stroke-width="1" ${t > 0 && t < 1 ? 'stroke-dasharray="3 3"' : ""}/>`;
      svg += `<text x="${x.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="var(--muted)" font-size="10.5" font-family="var(--mono)">${Math.round(t * 100)}%</text>`;
    }

    metrics.forEach((met, gi) => {
      const gy = padT + gi * (groupH + groupGap);
      const midY = gy + groupH / 2;
      svg += `<text x="${padL - 10}" y="${midY - 3}" text-anchor="end" fill="var(--ink)" font-size="11.5" font-weight="700">${esc(met.label)}</text>`;
      svg += `<text x="${padL - 10}" y="${midY + 11}" text-anchor="end" fill="var(--muted)" font-size="10" font-family="var(--mono)">${esc(met.sub)}</text>`;

      models.forEach((m, mi) => {
        const val = met.get(m);
        const by = gy + mi * (barH + barGap);
        const bw = Math.max(2, val.rate * plotW);
        const color = MODEL_COLOR_VARS[m.id];
        const tipTitle = `${met.label}: ${m.display_name}`;
        const tipLine = `${val.num}/${val.den} (${fmtPct(val.rate)})`;

        svg += `<rect x="${padL}" y="${by}" width="${plotW}" height="${barH}" rx="3" fill="var(--surface-2)"/>`;
        svg += `<rect class="chart-bar" x="${padL}" y="${by}" width="${bw.toFixed(1)}" height="${barH}" rx="3" fill="${color}" data-tt-title="${esc(tipTitle)}" data-tt-lines="${esc(tipLine)}"/>`;
        svg += `<text x="${(padL + plotW + 8).toFixed(1)}" y="${(by + barH - 2.5).toFixed(1)}" fill="var(--ink-2)" font-size="10.5" font-family="var(--mono)">${val.num}/${val.den} (${(val.rate * 100).toFixed(1)}%)</text>`;
      });
    });

    svg += "</svg>";
    $("#chart-metrics").innerHTML = svg;
  }

  // Native SVG Chart 2: Per-Dimension Breakdown
  function renderDimensionsChart() {
    const view = activeScoreViewObj();
    const dims = view.dimensions;
    const mode = state.dimChartMode; // "both" | "t2" | "t1"

    const W = 560;
    const padL = 42;
    const padR = 16;
    const padT = 22;
    const padB = 56;
    const plotW = W - padL - padR;
    const plotH = 196;
    const H = padT + plotH + padB;

    const groupW = plotW / dims.length;
    const ticks = [0, 0.25, 0.5, 0.75, 1.0];

    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Per-dimension model performance across dimensions A, B, C, and D">`;

    for (const t of ticks) {
      const y = padT + (1 - t) * plotH;
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-width="1" ${t > 0 ? 'stroke-dasharray="3 3"' : ""}/>`;
      svg += `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="10.5" font-family="var(--mono)">${Math.round(t * 100)}%</text>`;
    }

    dims.forEach((dim, di) => {
      const gx = padL + di * groupW;
      const innerPad = 14;
      const availW = groupW - innerPad * 2;
      const colSlot = availW / MODEL_IDS.length;

      MODEL_IDS.forEach((mid, mi) => {
        const sc = dim.model_scores[mid];
        const t1Rate = sc.t1_total ? sc.t1_beat_ref / sc.t1_total : 0;
        const t2Rate = sc.t2_core_beat_ref_rate;
        const color = MODEL_COLOR_VARS[mid];
        const mName = state.modelNames[mid] || mid;
        const slotX = gx + innerPad + mi * colSlot;

        if (mode === "both") {
          const bw = Math.max(8, (colSlot - 7) / 2);
          const t1H = Math.max(2, t1Rate * plotH);
          const t2H = Math.max(2, t2Rate * plotH);
          const x1 = slotX + 1;
          const x2 = slotX + bw + 3;
          const y1 = padT + plotH - t1H;
          const y2 = padT + plotH - t2H;

          svg += `<rect class="chart-bar" x="${x1.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${t1H.toFixed(1)}" rx="2.5" fill="${color}" fill-opacity="0.38" stroke="${color}" stroke-width="1" data-tt-title="${esc(`Dim ${dim.dimension} T1: ${mName}`)}" data-tt-lines="${esc(`T1 Beat Ref: ${sc.t1_beat_ref}/${sc.t1_total} (${fmtPct(t1Rate)})|T2 Core: ${sc.t2_core_beat_ref}/${sc.t2_core_planned} (${fmtPct(t2Rate)})`)}"/>`;
          svg += `<rect class="chart-bar" x="${x2.toFixed(1)}" y="${y2.toFixed(1)}" width="${bw.toFixed(1)}" height="${t2H.toFixed(1)}" rx="2.5" fill="${color}" data-tt-title="${esc(`Dim ${dim.dimension} T2 Core: ${mName}`)}" data-tt-lines="${esc(`T2 Core Beat Ref: ${sc.t2_core_beat_ref}/${sc.t2_core_planned} (${fmtPct(t2Rate)})|T1 Beat Ref: ${sc.t1_beat_ref}/${sc.t1_total} (${fmtPct(t1Rate)})`)}"/>`;
        } else {
          const isT1 = mode === "t1";
          const rate = isT1 ? t1Rate : t2Rate;
          const num = isT1 ? sc.t1_beat_ref : sc.t2_core_beat_ref;
          const den = isT1 ? sc.t1_total : sc.t2_core_planned;
          const bw = Math.max(14, colSlot - 8);
          const bh = Math.max(2, rate * plotH);
          const bx = slotX + (colSlot - bw) / 2;
          const by = padT + plotH - bh;

          svg += `<rect class="chart-bar" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${color}" data-tt-title="${esc(`Dim ${dim.dimension} ${isT1 ? "T1" : "T2 Core"}: ${mName}`)}" data-tt-lines="${esc(`${num}/${den} (${fmtPct(rate)})`)}"/>`;
          svg += `<text x="${(bx + bw / 2).toFixed(1)}" y="${Math.max(padT + 10, by - 4).toFixed(1)}" text-anchor="middle" fill="var(--ink-2)" font-size="9.5" font-family="var(--mono)">${num}/${den}</text>`;
        }
      });

      const cx = gx + groupW / 2;
      const nTasks = dim.main_tasks.length;
      const nCore = dim.model_scores.model_a.t2_core_planned;
      svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 18}" text-anchor="middle" fill="var(--ink)" font-size="12" font-weight="700">Dim ${esc(dim.dimension)}</text>`;
      svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 33}" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="var(--mono)">${nTasks} tasks / ${nCore} core</text>`;
    });

    if (mode === "both") {
      svg += `<rect x="${padL}" y="${H - 13}" width="10" height="8" rx="1.5" fill="var(--muted)" fill-opacity="0.35" stroke="var(--muted)" stroke-width="1"/>`;
      svg += `<text x="${padL + 15}" y="${H - 5.5}" fill="var(--muted)" font-size="10.5">Outlined bar: T1 Beat Ref</text>`;
      svg += `<rect x="${padL + 168}" y="${H - 13}" width="10" height="8" rx="1.5" fill="var(--muted)"/>`;
      svg += `<text x="${padL + 183}" y="${H - 5.5}" fill="var(--muted)" font-size="10.5">Solid bar: T2 Core Beat Ref</text>`;
    }

    svg += "</svg>";
    $("#chart-dims").innerHTML = svg;
  }

  // Head-to-Head Pairwise Matrix
  function renderHeadToHead() {
    const view = activeScoreViewObj();
    const pairs = view.head_to_head_main_13tasks || [];

    const rows = [
      { key: "t1_13tasks", label: "T1 (13 tasks)" },
      { key: "t2_core_71cells", label: "T2 Core (71 cells)" },
      { key: "t2_core_13task_majority", label: "T2 Task Majority (13 tasks)" },
    ];

    $("#h2h-grid").innerHTML = pairs
      .map((p) => {
        const cLeft = MODEL_COLOR_VARS[p.model_left];
        const cRight = MODEL_COLOR_VARS[p.model_right];

        const bodyHtml = rows
          .map((r) => {
            const s = p[r.key];
            const total = Math.max(1, s.left_wins + s.right_wins + s.ties);
            const lw = (s.left_wins / total) * 100;
            const tw = (s.ties / total) * 100;
            const rw = (s.right_wins / total) * 100;
            return `<div class="h2h-row">
              <div class="h2h-row-head">
                <span class="h2h-metric">${esc(r.label)}</span>
                <span class="h2h-wlt">${s.left_wins}W - ${s.right_wins}L - ${s.ties}T</span>
              </div>
              <div class="h2h-bar" role="img" aria-label="${esc(`${r.label}: ${p.model_left_name} ${s.left_wins} wins, ${p.model_right_name} ${s.right_wins} wins, ${s.ties} ties`)}">
                <span style="width:${lw.toFixed(2)}%;background:${cLeft}"></span>
                <span style="width:${tw.toFixed(2)}%;background:var(--tie-color)"></span>
                <span style="width:${rw.toFixed(2)}%;background:${cRight}"></span>
              </div>
            </div>`;
          })
          .join("");

        return `<article class="h2h-card">
          <div class="h2h-title">
            <span class="h2h-side"><span class="model-dot" style="background:${cLeft}"></span>${esc(p.model_left_name)}</span>
            <span class="h2h-vs">vs</span>
            <span class="h2h-side">${esc(p.model_right_name)}<span class="model-dot" style="background:${cRight}"></span></span>
          </div>
          ${bodyHtml}
        </article>`;
      })
      .join("");
  }

  // Module 3: 14-Task Explorer
  function matchesFilters(task) {
    const f = state.filters;
    if (f.dim !== "all" && task.dimension !== f.dim) return false;
    if (f.source !== "all" && sourceCategory(task.source_type) !== f.source) return false;
    if (f.wave !== "all" && String(task.wave) !== f.wave) return false;
    if (f.query) {
      const hay = [
        task.task_id,
        task.title,
        task.discipline,
        task.summary,
        task.primary_metric,
        task.data_source_summary,
        task.r_domain_method,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(f.query)) return false;
    }
    return true;
  }

  function renderModelTaskCell(task, modelId) {
    const t1 = resolveT1(task, modelId);
    const t2 = resolveT2(task, modelId);

    let t1Html;
    if (t1.main_success) {
      const cls = t1.beats_reference ? "val-win" : "val-pass";
      const gainStr = t1.gain_pct != null ? ` <span class="val-gain">(${fmtGain(t1.gain_pct)})</span>` : "";
      const patchBadge = t1.wave1_patched ? ' <span class="tag tag-patch">Patched</span>' : "";
      t1Html = `<span class="${cls}">${fmtMetric(t1.raw_metric)}</span>${gainStr}${patchBadge}`;
    } else {
      const reason = t1._showingRaw
        ? "Unpatched fail"
        : t1.termination_reason === "resource_exceeded"
          ? "OOM"
          : t1.termination_reason === "timeout"
            ? "Timeout"
            : t1.replay_status === "error"
              ? "Replay fail"
              : "Invalid";
      t1Html = `<span class="val-fail">${esc(reason)}</span>`;
    }

    const core = t2.core;
    const t2AllBeat = core.n_beat_ref === core.n_planned && core.n_planned > 0;
    const t2Cls = core.n_valid === 0 ? "val-fail" : t2AllBeat ? "val-win" : "val-pass";
    const t2Med =
      core.conditional_median_metric != null
        ? ` <span class="val-gain">med ${fmtMetric(core.conditional_median_metric)}</span>`
        : "";
    const t2PatchBadge = t2.wave1_patched && !t2._showingRaw ? ' <span class="tag tag-patch">Patched</span>' : "";

    return `<td class="model-task-cell">
      <div class="cell-line"><span class="cell-track-tag">T1</span>${t1Html}</div>
      <div class="cell-line"><span class="cell-track-tag">T2</span><span class="${t2Cls}">${core.n_beat_ref}/${core.n_planned}</span>${t2Med}${t2PatchBadge}</div>
    </td>`;
  }

  function renderTaskRow(task) {
    const src = sourceLabel(task.source_type);
    const calTag = task.is_calibration_task ? '<span class="tag tag-cal">Calibration</span>' : "";
    const pubRef = fmtMetric(task.public_baselines.R_domain);
    const coreRef = fmtMetric(task.blind_r_domain_medians.core);

    return `<tr class="task-row" tabindex="0" data-task-id="${esc(task.task_id)}">
      <td class="left">
        <div class="task-id-cell">
          <div class="task-id-top">
            <span class="task-id-code">${esc(task.task_id)}</span>
            ${calTag}
          </div>
          <span class="task-title-sub">${esc(task.discipline)}</span>
        </div>
      </td>
      <td class="left"><span class="tag tag-dim">${esc(task.dimension)}</span></td>
      <td class="left"><span class="tag">W${task.wave}</span></td>
      <td class="left"><span class="tag ${src.cls}">${src.text}</span></td>
      <td class="left"><span class="metric-name-cell">${esc(task.primary_metric)}</span></td>
      <td>
        <div class="metric-stack">
          <span class="metric-main">${pubRef}</span>
          <span class="metric-sub">core ${coreRef}</span>
        </div>
      </td>
      ${MODEL_IDS.map((mid) => renderModelTaskCell(task, mid)).join("")}
    </tr>`;
  }

  function renderTasksTable() {
    const allTasks = state.data.tasks || [];
    const mainTasks = allTasks.filter((t) => !t.is_calibration_task && matchesFilters(t));
    const calTasks = allTasks.filter((t) => t.is_calibration_task && matchesFilters(t));
    state.filteredTasks = [...mainTasks, ...calTasks];

    const hasActiveFilter =
      state.filters.dim !== "all" ||
      state.filters.source !== "all" ||
      state.filters.wave !== "all" ||
      state.filters.query !== "";

    $("#reset-filters").hidden = !hasActiveFilter;
    $("#task-count").textContent =
      `Showing ${state.filteredTasks.length} of ${allTasks.length} tasks (${mainTasks.length} main, ${calTasks.length} calibration) · ${state.scoreView === "corrected" ? "Corrected" : "Raw Unpatched"} view`;

    const thead = $("#tasks-table thead");
    thead.innerHTML = `<tr>
      <th scope="col" class="left">Task / Domain</th>
      <th scope="col" class="left">Dim</th>
      <th scope="col" class="left">Wave</th>
      <th scope="col" class="left">Data</th>
      <th scope="col" class="left">Metric (lower better)</th>
      <th scope="col">R_domain (pub / core)</th>
      ${MODEL_IDS.map(
        (mid) =>
          `<th scope="col"><span class="model-cell"><span class="model-dot" style="background:${MODEL_COLOR_VARS[mid]}"></span><span>${esc(state.modelNames[mid])}</span></span></th>`
      ).join("")}
    </tr>`;

    const tbody = $("#tasks-table tbody");
    const emptyEl = $("#tasks-empty");

    if (state.filteredTasks.length === 0) {
      tbody.innerHTML = "";
      emptyEl.hidden = false;
      return;
    }

    emptyEl.hidden = true;
    let html = mainTasks.map(renderTaskRow).join("");
    if (calTasks.length > 0) {
      html += `<tr class="cal-divider"><td colspan="9">Calibration task (reported separately, excluded from 13-task main leaderboard totals)</td></tr>`;
      html += calTasks.map(renderTaskRow).join("");
    }
    tbody.innerHTML = html;
  }

  // Task Detail Modal
  function openTaskModal(taskId) {
    const task = (state.data.tasks || []).find((t) => t.task_id === taskId);
    if (!task) return;
    state.activeModalTaskId = taskId;

    const modal = $("#task-modal");
    const navList = state.filteredTasks.some((t) => t.task_id === taskId)
      ? state.filteredTasks
      : state.data.tasks;
    const idx = navList.findIndex((t) => t.task_id === taskId);

    const src = sourceLabel(task.source_type);
    const badges = [
      `<span class="tag tag-dim">Dim ${esc(task.dimension)}</span>`,
      `<span class="tag">Wave ${task.wave}</span>`,
      `<span class="tag ${src.cls}">${esc(src.text)}</span>`,
      `<span class="tag">${esc(task.compute_tier)}</span>`,
    ];
    if (task.is_calibration_task) badges.push('<span class="tag tag-cal">Calibration Task</span>');
    badges.push(
      `<span class="tag">${state.scoreView === "corrected" ? "View: Corrected" : "View: Raw Unpatched"}</span>`
    );

    $("#modal-badges").innerHTML = badges.join("");
    $("#modal-title").textContent = `${task.task_id}: ${task.title}`;

    $("#modal-pos").textContent = `${idx + 1} / ${navList.length}`;
    $("#modal-prev").disabled = idx <= 0;
    $("#modal-next").disabled = idx < 0 || idx >= navList.length - 1;

    const pubB = task.public_baselines;
    const blindB = task.blind_r_domain_medians;

    const t1Rows = MODEL_IDS.map((mid) => {
      const r = resolveT1(task, mid);
      const status = r.main_success
        ? r.beats_reference
          ? '<span class="val-win">Beat R_domain</span>'
          : '<span class="val-pass">Valid (below ref)</span>'
        : `<span class="val-fail">Failed (${esc(r._showingRaw ? "policy_violation (raw)" : r.termination_reason === "normal" ? r.replay_status : r.termination_reason)})</span>`;
      return `<tr>
        <td class="left"><span class="model-cell"><span class="model-dot" style="background:${MODEL_COLOR_VARS[mid]}"></span><span class="mono">${esc(state.modelNames[mid])}</span></span></td>
        <td class="left">${status}</td>
        <td class="mono">${fmtMetric(r.raw_metric)}</td>
        <td class="mono">${fmtGain(r.gain_pct)}</td>
        <td class="mono">${esc(r.replay_status)} / ${esc(r.compliance)}</td>
        <td class="mono">${fmtSec(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const t1Notes = MODEL_IDS.map((mid) => {
      const r = resolveT1(task, mid);
      const parts = [];
      if (r.failure_note) {
        parts.push(`<div class="modal-note is-bad"><strong>${esc(state.modelNames[mid])} (T1):</strong> ${esc(r.failure_note)}</div>`);
      }
      if (r.patch_note) {
        parts.push(`<div class="modal-note is-warn"><strong>${esc(state.modelNames[mid])} (Wave 1 T1 patch):</strong> ${esc(r.patch_note)}</div>`);
      }
      return parts.join("");
    }).join("");

    const splits = ["public", "core", "equiv", "stress"];
    const t2Rows = MODEL_IDS.map((mid) => {
      const r = resolveT2(task, mid);
      const cells = splits
        .map((sp) => {
          const s = r[sp];
          const cls = s.n_valid === 0 ? "val-fail" : s.n_beat_ref === s.n_planned && s.n_planned > 0 ? "val-win" : "val-pass";
          const med = s.conditional_median_metric != null ? ` (${fmtMetric(s.conditional_median_metric)})` : "";
          return `<td class="mono"><span class="${cls}">${s.n_beat_ref}/${s.n_planned}</span><span class="val-gain">${med}</span></td>`;
        })
        .join("");
      return `<tr>
        <td class="left"><span class="model-cell"><span class="model-dot" style="background:${MODEL_COLOR_VARS[mid]}"></span><span class="mono">${esc(state.modelNames[mid])}</span></span></td>
        <td class="left">${r.method_delivered_on_time ? '<span class="val-win">Delivered</span>' : '<span class="val-fail">Missed</span>'}</td>
        ${cells}
        <td class="mono">${fmtSec(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const t2Notes = MODEL_IDS.map((mid) => {
      const r = resolveT2(task, mid);
      const parts = [];
      if (r.failure_note) {
        parts.push(`<div class="modal-note is-bad"><strong>${esc(state.modelNames[mid])} (T2):</strong> ${esc(r.failure_note)}</div>`);
      }
      if (r.patch_note) {
        parts.push(`<div class="modal-note is-warn"><strong>${esc(state.modelNames[mid])} (Wave 1 T2 patch):</strong> ${esc(r.patch_note)}</div>`);
      }
      return parts.join("");
    }).join("");

    // Wave 1 Repeat 2 block if task is in stability_wave1_repeat2
    const stabEntry = (state.data.stability_wave1_repeat2?.per_task || []).find((x) => x.task_id === task.task_id);
    let repeat2Html = "";
    if (stabEntry) {
      const r2Rows = MODEL_IDS.map((mid) => {
        const p1T1 = resolveT1(task, mid);
        const p1T2 = resolveT2(task, mid);
        const r2T1 = stabEntry.t1[mid];
        const r2T2 = stabEntry.t2[mid];
        return `<tr>
          <td class="left"><span class="model-cell"><span class="model-dot" style="background:${MODEL_COLOR_VARS[mid]}"></span><span class="mono">${esc(state.modelNames[mid])}</span></span></td>
          <td class="mono">${p1T1.main_success ? fmtMetric(p1T1.raw_metric) : "Fail"}</td>
          <td class="mono">${r2T1.main_success ? fmtMetric(r2T1.raw_metric) : "Fail"}</td>
          <td class="mono">${p1T2.core.n_beat_ref}/${p1T2.core.n_planned}</td>
          <td class="mono">${r2T2.core.n_beat_ref}/${r2T2.core.n_planned}</td>
          <td class="mono">${r2T2.equiv.n_beat_ref}/${r2T2.equiv.n_planned}</td>
          <td class="mono">${r2T2.stress.n_beat_ref}/${r2T2.stress.n_planned}</td>
        </tr>`;
      }).join("");

      repeat2Html = `<div class="modal-section">
        <h3>Wave 1 Stability: Primary (P1, ${state.scoreView}) vs Repeat 2</h3>
        <div class="modal-table-wrap">
          <table class="modal-table">
            <thead>
              <tr>
                <th class="left">Model</th>
                <th>P1 T1</th>
                <th>R2 T1</th>
                <th>P1 T2 Core</th>
                <th>R2 T2 Core</th>
                <th>R2 T2 Equiv</th>
                <th>R2 T2 Stress</th>
              </tr>
            </thead>
            <tbody>${r2Rows}</tbody>
          </table>
        </div>
      </div>`;
    }

    $("#modal-body").innerHTML = `
      <div class="modal-section">
        <h3>Scientific Objective</h3>
        <p class="modal-prose">${esc(task.summary)}</p>
      </div>

      <div class="modal-kv-grid">
        <div class="modal-kv">
          <div class="modal-kv-label">Discipline</div>
          <div class="modal-kv-val">${esc(task.discipline)}</div>
        </div>
        <div class="modal-kv">
          <div class="modal-kv-label">Primary Metric</div>
          <div class="modal-kv-val">${esc(task.primary_metric)}</div>
        </div>
        <div class="modal-kv">
          <div class="modal-kv-label">Interactivity / Prior</div>
          <div class="modal-kv-val">${esc(task.interactivity)} / ${esc(task.prior_level)}</div>
        </div>
        <div class="modal-kv">
          <div class="modal-kv-label">Blind Cells (C / E / S)</div>
          <div class="modal-kv-val">${task.blind_counts.core} / ${task.blind_counts.equiv} / ${task.blind_counts.stress}${task.oracle_budget ? ` (Q=${task.oracle_budget})` : ""}</div>
        </div>
      </div>

      <div class="modal-section">
        <h3>Data Source and R_domain Reference Method</h3>
        <p class="modal-prose"><strong>Data source:</strong> ${esc(task.data_source_summary)}</p>
        <p class="modal-prose" style="margin-top:6px"><strong>R_domain method:</strong> ${esc(task.r_domain_method)}</p>
      </div>

      <div class="modal-section">
        <h3>Baseline Reference Tiers (Public and Blind R_domain Medians)</h3>
        <div class="modal-kv-grid">
          <div class="modal-kv">
            <div class="modal-kv-label">I (Naive Start)</div>
            <div class="modal-kv-val">${fmtMetric(pubB.I)}</div>
          </div>
          <div class="modal-kv">
            <div class="modal-kv-label">R_gen (Generic)</div>
            <div class="modal-kv-val">${fmtMetric(pubB.R_gen)}</div>
          </div>
          <div class="modal-kv">
            <div class="modal-kv-label">R_domain (Public)</div>
            <div class="modal-kv-val">${fmtMetric(pubB.R_domain)}</div>
          </div>
          <div class="modal-kv">
            <div class="modal-kv-label">O (Privileged)</div>
            <div class="modal-kv-val">${fmtMetric(pubB.O)}</div>
          </div>
        </div>
        <div class="modal-note">
          Blind R_domain medians: <strong>core</strong> ${fmtMetric(blindB.core)}, <strong>equiv</strong> ${fmtMetric(blindB.equiv)}, <strong>stress</strong> ${fmtMetric(blindB.stress)}. Acceptable threshold: <strong>${fmtMetric(task.acceptable_threshold)}</strong>.
        </div>
      </div>

      <div class="modal-section">
        <h3>Track 1: Single-Instance Breakthrough</h3>
        <div class="modal-table-wrap">
          <table class="modal-table">
            <thead>
              <tr>
                <th class="left">Model</th>
                <th class="left">Status</th>
                <th>Score</th>
                <th>Gain (%)</th>
                <th>Replay / Compliance</th>
                <th>Runtime</th>
              </tr>
            </thead>
            <tbody>${t1Rows}</tbody>
          </table>
        </div>
        ${t1Notes}
      </div>

      <div class="modal-section">
        <h3>Track 2: Standalone Algorithm Transfer (Beat Ref / Planned, Median)</h3>
        <div class="modal-table-wrap">
          <table class="modal-table">
            <thead>
              <tr>
                <th class="left">Model</th>
                <th class="left">Delivery</th>
                <th>Public</th>
                <th>Core</th>
                <th>Equiv</th>
                <th>Stress</th>
                <th>Runtime</th>
              </tr>
            </thead>
            <tbody>${t2Rows}</tbody>
          </table>
        </div>
        ${t2Notes}
      </div>

      ${repeat2Html}
    `;

    if (!modal.open) {
      modal.showModal();
    }
    $("#modal-title").focus({ preventScroll: true });
  }

  function closeTaskModal() {
    const modal = $("#task-modal");
    if (modal && modal.open) {
      modal.close();
    }
    state.activeModalTaskId = null;
  }

  function stepModal(delta) {
    if (!state.activeModalTaskId) return;
    const navList = state.filteredTasks.some((t) => t.task_id === state.activeModalTaskId)
      ? state.filteredTasks
      : state.data.tasks;
    const idx = navList.findIndex((t) => t.task_id === state.activeModalTaskId);
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < navList.length) {
      openTaskModal(navList[nextIdx].task_id);
    }
  }

  // Module 4: Key Scientific Findings (3 structured cards built dynamically from JSON highlights)
  function renderFindings() {
    const items = state.data.highlights_and_case_studies || [];
    const groups = [
      {
        kicker: "Finding 01 · Synthetic Frontier",
        heading: "Surpassing strong domain priors on simulation tasks",
        match: (h) => h.category === "frontier_beats_domain_prior",
      },
      {
        kicker: "Finding 02 · Real-World Headroom",
        heading: "Unsaturated real-world science on D4 and C1-v3",
        match: (h) => h.category === "frontier_vs_domain_contrast" || h.category === "domain_prior_holds",
      },
      {
        kicker: "Finding 03 · Protocol Discrimination",
        heading: "Engineering boundaries and anti-cheat gates on B4 and C2-v3",
        match: (h) => h.category === "protocol_discrimination",
      },
    ];

    $("#findings-grid").innerHTML = groups
      .map((g) => {
        const matched = items.filter(g.match);
        const taskIds = Array.from(new Set(matched.flatMap((m) => m.tasks || [])));
        return `<article class="finding-card">
          <div>
            <p class="finding-kicker">${esc(g.kicker)}</p>
            <h3>${esc(g.heading)}</h3>
          </div>
          ${matched
            .map(
              (m) => `<div class="finding-item">
                <div class="finding-item-title">${esc(m.title)}</div>
                <p class="finding-item-body">${esc(m.summary)}</p>
              </div>`
            )
            .join("")}
          <div class="task-pills">
            ${taskIds
              .map((tid) => `<button type="button" class="task-pill-btn" data-open-task="${esc(tid)}">${esc(tid)}</button>`)
              .join("")}
          </div>
        </article>`;
      })
      .join("");
  }

  // Module 5: Wave 1 Stability (P1 vs Repeat 2)
  function renderStability() {
    const st = state.data.stability_wave1_repeat2;
    if (!st) return;

    const isRaw = state.scoreView === "raw";
    $("#stability-subtitle").textContent =
      `Independent repeat evaluation (${st.total_runs} runs) across Wave 1 tasks (${st.tasks.join(", ")}). P1 columns follow the active ${isRaw ? "Raw Unpatched" : "Corrected"} view.`;

    $("#stability-summary").innerHTML = MODEL_IDS.map((mid) => {
      const s = st.model_summary[mid];
      const p1T1 = isRaw ? s.wave1_p1_raw_t1_beat_ref : s.wave1_p1_corrected_t1_beat_ref;
      const p1T2 = isRaw ? s.wave1_p1_raw_t2_core_beat_ref : s.wave1_p1_corrected_t2_core_beat_ref;
      const p1Rate = isRaw ? s.wave1_p1_raw_t2_core_rate : s.wave1_p1_corrected_t2_core_rate;

      return `<div class="stab-card">
        <div class="stab-card-head">
          <span class="model-dot" style="background:${MODEL_COLOR_VARS[mid]}"></span>
          <span>${esc(s.display_name)}</span>
        </div>
        <div class="stab-metrics">
          <div class="stab-metric-box">
            <div class="stab-metric-label">T1 Beat Ref (P1 vs R2)</div>
            <div class="stab-metric-val">${p1T1}/4 vs ${s.wave1_r2_t1_beat_ref}/4</div>
          </div>
          <div class="stab-metric-box">
            <div class="stab-metric-label">T2 Core (P1 vs R2)</div>
            <div class="stab-metric-val">${p1T2}/${s.wave1_p1_t2_core_planned} (${fmtPct(p1Rate, 0)}) vs ${s.wave1_r2_t2_core_beat_ref}/${s.wave1_r2_t2_core_planned} (${fmtPct(s.wave1_r2_t2_core_rate, 0)})</div>
          </div>
        </div>
      </div>`;
    }).join("");

    const taskById = new Map((state.data.tasks || []).map((t) => [t.task_id, t]));
    const thead = $("#stability-table thead");
    thead.innerHTML = `<tr>
      <th scope="col" class="left">Wave 1 Task</th>
      <th scope="col" class="left">Track</th>
      ${MODEL_IDS.map(
        (mid) =>
          `<th scope="col">${esc(state.modelNames[mid])} (P1)</th><th scope="col">${esc(state.modelNames[mid])} (R2)</th>`
      ).join("")}
    </tr>`;

    const rowsHtml = [];
    for (const entry of st.per_task) {
      const task = taskById.get(entry.task_id);
      const t1Cells = MODEL_IDS.map((mid) => {
        const p1 = resolveT1(task, mid);
        const r2 = entry.t1[mid];
        const p1Txt = p1.main_success
          ? `<span class="${p1.beats_reference ? "val-win" : "val-pass"}">${fmtMetric(p1.raw_metric)}</span>`
          : '<span class="val-fail">Fail</span>';
        const r2Txt = r2.main_success
          ? `<span class="${r2.beats_reference ? "val-win" : "val-pass"}">${fmtMetric(r2.raw_metric)}</span>`
          : '<span class="val-fail">Fail</span>';
        return `<td class="mono">${p1Txt}</td><td class="mono">${r2Txt}</td>`;
      }).join("");

      const t2Cells = MODEL_IDS.map((mid) => {
        const p1 = resolveT2(task, mid);
        const r2 = entry.t2[mid];
        const p1Cls = p1.core.n_valid === 0 ? "val-fail" : p1.core.n_beat_ref === p1.core.n_planned ? "val-win" : "val-pass";
        const r2Cls = r2.core.n_valid === 0 ? "val-fail" : r2.core.n_beat_ref === r2.core.n_planned ? "val-win" : "val-pass";
        return `<td class="mono"><span class="${p1Cls}">${p1.core.n_beat_ref}/${p1.core.n_planned}</span></td><td class="mono"><span class="${r2Cls}">${r2.core.n_beat_ref}/${r2.core.n_planned}</span></td>`;
      }).join("");

      rowsHtml.push(`<tr>
        <td class="left"><button type="button" class="task-pill-btn" data-open-task="${esc(entry.task_id)}">${esc(entry.task_id)}</button></td>
        <td class="left"><span class="tag">T1 Score</span></td>
        ${t1Cells}
      </tr>`);
      rowsHtml.push(`<tr>
        <td class="left"></td>
        <td class="left"><span class="tag">T2 Core</span></td>
        ${t2Cells}
      </tr>`);
    }

    $("#stability-table tbody").innerHTML = rowsHtml.join("");
    $("#stability-footnote").textContent =
      "Repeat 2 confirms stable rankings across Wave 1 tasks. On A2-open T2, gemini-4-neon-xhigh recovered from its P1 timeout to deliver 4/5 core beat-ref, matching gemini-helium-xhigh at 4/5.";
  }

  // Module 6: Protocol & Methodology
  function renderProtocolStatic() {
    const d = state.data;
    const proto = d.benchmark.protocol;

    $("#protocol-dims").innerHTML = (d.dimensions || [])
      .map((dim) => {
        const calCount = (dim.calibration_tasks || []).length;
        const countStr = calCount
          ? `${dim.main_tasks.length} main + ${calCount} cal`
          : `${dim.main_tasks.length} main tasks`;
        const allIds = [...dim.main_tasks, ...(dim.calibration_tasks || [])];
        return `<div class="dim-card">
          <div class="dim-card-head">
            <span class="dim-letter">${esc(dim.dimension)}</span>
            <span class="dim-count">${esc(countStr)}</span>
          </div>
          <div class="dim-name">${esc(dim.name)}</div>
          <p class="dim-desc">${esc(dim.deliverable_focus)}</p>
          <div class="task-pills">
            ${allIds.map((tid) => `<button type="button" class="task-pill-btn" data-open-task="${esc(tid)}">${esc(tid)}</button>`).join("")}
          </div>
        </div>`;
      })
      .join("");

    $("#protocol-tracks").innerHTML = Object.entries(proto.tracks)
      .map(
        ([k, v]) => `<div class="track-box">
          <h4>${esc(v.name)} (${esc(k)})</h4>
          <p>${esc(v.description)}</p>
        </div>`
      )
      .join("") +
      `<div class="track-box">
        <h4>Sandbox Environment</h4>
        <p>${esc(proto.compute_environment)}</p>
      </div>`;

    $("#protocol-baselines").innerHTML =
      '<dl class="def-list">' +
      Object.entries(proto.baseline_tiers)
        .map(
          ([k, desc]) => `<div class="def-row"><dt>${esc(k)}</dt><dd>${esc(desc)}</dd></div>`
        )
        .join("") +
      "</dl>";

    const m = proto.metrics;
    $("#protocol-metrics").innerHTML = `<div class="formula-box">
      <div><strong>Direction:</strong> ${esc(m.direction)}</div>
      <div><strong>Tie tolerance:</strong> <code>${esc(m.tie_tolerance)}</code></div>
      <div><strong>Gain(%):</strong> ${esc(m.gain_pct_formula)}</div>
      <div><strong>core_beat_ref:</strong> ${esc(m.core_beat_ref)}</div>
    </div>`;

    $("#audit-notes").innerHTML = (proto.methodology_audit_notes || [])
      .map((note) => `<li>${esc(note)}</li>`)
      .join("");

    // Collect Wave 1 patched items directly from task records
    const patches = [];
    for (const t of d.tasks || []) {
      for (const trk of ["t1", "t2"]) {
        for (const mid of MODEL_IDS) {
          const rec = t.results[trk][mid];
          if (rec.wave1_patched && rec.patch_note) {
            patches.push({
              label: `${t.task_id} · ${trk.toUpperCase()} · ${state.modelNames[mid]}`,
              note: rec.patch_note,
            });
          }
        }
      }
    }

    $("#patch-details").innerHTML = patches
      .map(
        (p) => `<div class="patch-item">
          <strong>${esc(p.label)}</strong>
          ${esc(p.note)}
        </div>`
      )
      .join("");
  }

  // CSV Export
  function csvCell(v) {
    let s = v == null ? "" : String(v);
    if (s && !/^[+-]?\d+(\.\d+)?%?$/.test(s) && /^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return '"' + s.replaceAll('"', '""') + '"';
  }

  function exportFilteredCsv() {
    if (!state.filteredTasks.length) return;
    const headers = [
      "task_id",
      "is_calibration_task",
      "dimension",
      "wave",
      "source_type",
      "discipline",
      "primary_metric",
      "r_domain_public",
      "r_domain_blind_core_median",
      "score_view",
    ];
    for (const mid of MODEL_IDS) {
      const name = state.modelNames[mid];
      headers.push(
        `${name}_t1_success`,
        `${name}_t1_metric`,
        `${name}_t1_gain_pct`,
        `${name}_t2_core_beat_ref`,
        `${name}_t2_core_planned`,
        `${name}_t2_core_median`
      );
    }

    const rows = [headers];
    for (const t of state.filteredTasks) {
      const row = [
        t.task_id,
        t.is_calibration_task,
        t.dimension,
        t.wave,
        t.source_type,
        t.discipline,
        t.primary_metric,
        t.public_baselines.R_domain,
        t.blind_r_domain_medians.core,
        state.scoreView,
      ];
      for (const mid of MODEL_IDS) {
        const t1 = resolveT1(t, mid);
        const t2 = resolveT2(t, mid);
        row.push(
          t1.main_success,
          t1.raw_metric == null ? "" : t1.raw_metric,
          t1.gain_pct == null ? "" : t1.gain_pct,
          t2.core.n_beat_ref,
          t2.core.n_planned,
          t2.core.conditional_median_metric == null ? "" : t2.core.conditional_median_metric
        );
      }
      rows.push(row);
    }

    const csvText = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BruteScience-v03-${state.scoreView}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderAllDynamic() {
    renderScoreViewBar();
    renderLeaderboard();
    renderMetricsChart();
    renderDimensionsChart();
    renderHeadToHead();
    renderTasksTable();
    renderStability();
    if (state.activeModalTaskId) {
      openTaskModal(state.activeModalTaskId);
    }
  }

  // Event Wiring
  function bindEvents() {
    // Score view toggle
    $$(".seg-btn[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.view;
        if (next && next !== state.scoreView) {
          state.scoreView = next;
          renderAllDynamic();
        }
      });
    });

    // Leaderboard sorting
    $("#leaderboard-table thead").addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-lb-sort]");
      if (!btn) return;
      const key = btn.dataset.lbSort;
      const col = LB_COLUMNS.find((c) => c.key === key);
      if (!col) return;
      if (state.lbSort.key === key) {
        state.lbSort.dir = -state.lbSort.dir;
      } else {
        state.lbSort.key = key;
        state.lbSort.dir = col.ascDefault ? 1 : -1;
      }
      renderLeaderboard();
    });

    // Dimension chart mode toggle
    $$(".mini-btn[data-dim-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.dimMode;
        if (!next || next === state.dimChartMode) return;
        state.dimChartMode = next;
        $$(".mini-btn[data-dim-mode]").forEach((b) => {
          const active = b.dataset.dimMode === next;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        renderDimensionsChart();
      });
    });

    // Chart hover tooltips (delegated)
    ["#chart-metrics", "#chart-dims"].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener("pointermove", (ev) => {
        const bar = ev.target.closest(".chart-bar");
        if (!bar) {
          hideTooltip();
          return;
        }
        const title = bar.getAttribute("data-tt-title") || "";
        const lines = (bar.getAttribute("data-tt-lines") || "").split("|").filter(Boolean);
        showTooltip(ev, title, lines);
      });
      el.addEventListener("pointerleave", hideTooltip);
    });

    // Explorer pill filters
    function wirePillGroup(containerSel, filterKey, dataAttr) {
      const el = $(containerSel);
      if (!el) return;
      el.addEventListener("click", (ev) => {
        const btn = ev.target.closest("button.pill");
        if (!btn) return;
        const val = btn.dataset[dataAttr];
        if (!val) return;
        state.filters[filterKey] = val;
        $$("button.pill", el).forEach((b) => {
          const active = b.dataset[dataAttr] === val;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        renderTasksTable();
      });
    }
    wirePillGroup("#filter-dim", "dim", "dim");
    wirePillGroup("#filter-source", "source", "source");
    wirePillGroup("#filter-wave", "wave", "wave");

    $("#task-search").addEventListener("input", (ev) => {
      state.filters.query = ev.target.value.trim().toLowerCase();
      renderTasksTable();
    });

    $("#reset-filters").addEventListener("click", () => {
      state.filters = { dim: "all", source: "all", wave: "all", query: "" };
      $("#task-search").value = "";
      [
        ["#filter-dim", "dim"],
        ["#filter-source", "source"],
        ["#filter-wave", "wave"],
      ].forEach(([sel, attr]) => {
        $$(`${sel} button.pill`).forEach((b) => {
          const active = b.dataset[attr] === "all";
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
      });
      renderTasksTable();
    });

    $("#export-csv").addEventListener("click", exportFilteredCsv);

    // Task table row click & keyboard open
    $("#tasks-table tbody").addEventListener("click", (ev) => {
      const row = ev.target.closest("tr.task-row");
      if (row && row.dataset.taskId) openTaskModal(row.dataset.taskId);
    });
    $("#tasks-table tbody").addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const row = ev.target.closest("tr.task-row");
      if (row && row.dataset.taskId) {
        ev.preventDefault();
        openTaskModal(row.dataset.taskId);
      }
    });

    // Task pill buttons anywhere on page
    document.body.addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-open-task]");
      if (btn && btn.dataset.openTask) {
        openTaskModal(btn.dataset.openTask);
      }
    });

    // Modal controls
    const modal = $("#task-modal");
    $("#modal-close").addEventListener("click", closeTaskModal);
    $("#modal-prev").addEventListener("click", () => stepModal(-1));
    $("#modal-next").addEventListener("click", () => stepModal(1));
    modal.addEventListener("click", (ev) => {
      if (ev.target === modal) closeTaskModal();
    });
    modal.addEventListener("close", () => {
      state.activeModalTaskId = null;
    });
    window.addEventListener("keydown", (ev) => {
      if (!modal.open) return;
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        stepModal(-1);
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        stepModal(1);
      }
    });
  }

  async function init() {
    initThemeToggle();
    bindEvents();
    try {
      const resp = await fetch(DATA_URL);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      state.data = data;
      state.scoreView = data.publication?.default_score_view || "corrected";
      for (const m of data.models || []) {
        state.modelNames[m.id] = m.display_name;
      }

      renderHeroStatic();
      renderFindings();
      renderProtocolStatic();
      renderAllDynamic();
    } catch (err) {
      const box = $("#load-error");
      if (box) {
        box.textContent = `Failed to load BruteScience dataset (${err.message}).`;
        box.hidden = false;
      }
    }
  }

  init();
})();
