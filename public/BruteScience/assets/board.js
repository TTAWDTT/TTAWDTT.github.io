(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const LANG_STORAGE_KEY = "brutescience-lang";
  const EN_PAGE_TITLE = "BruteScience v0.3 | Two-Track Scientific Discovery Benchmark";
  const EN_META_DESC =
    "BruteScience v0.3 evaluates frontier agents across 14 scientific discovery tasks and 108 isolated CPU-only runs on single-instance breakthroughs (Track 1) and standalone LLM-free algorithm discovery (Track 2).";

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isMobile = window.matchMedia("(max-width: 700px)");
  const EASE = "cubic-bezier(.32, .72, 0, 1)";
  const EASE_IO = "ease-in-out";
  let usedKeyboard = false;
  window.addEventListener("keydown", () => { usedKeyboard = true; }, true);
  window.addEventListener("pointerdown", () => { usedKeyboard = false; }, true);

  function L(mobileMs) {
    if (reduced.matches) return 150;
    const base = isMobile.matches ? mobileMs : Math.round((mobileMs * 2) / 3);
    return usedKeyboard ? Math.round(base * 0.8) : base;
  }

  function stopAnims(el) {
    if (el && el.getAnimations) el.getAnimations().forEach((a) => a.cancel());
  }

  function inViewport(r) {
    return (
      r &&
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < window.innerHeight &&
      r.right > 0 &&
      r.left < window.innerWidth
    );
  }

  function detectInitialLang() {
    try {
      const q = (new URLSearchParams(location.search).get("lang") || "").toLowerCase();
      if (q === "zh" || q === "zh-cn") return "zh";
      if (q === "en") return "en";
    } catch {}
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === "zh" || saved === "en") return saved;
    } catch {}
    return "en";
  }

  function tpl(str, vars) {
    return String(str).replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : ""));
  }

  let DATA = null;
  let ZH = null;
  let lang = detectInitialLang();
  let scoreView = "corrected";
  let activeTab = "overview";
  let prevTab = null;
  let dimChartTrack = "t2";
  let overviewSort = { key: "core", dir: -1 };
  let tasksSort = { key: "task_id", dir: 1 };
  let ovHeadKey = "";
  let tkHeadKey = "";
  let findingsLang = "";
  let chartsLang = "";
  let filteredTasks = [];
  let hasMounted = false;
  let chartsMounted = false;
  let dimToggleCapsule = null;
  let leavingPanel = null;
  let leavingAnim = null;

  let modalTaskIdx = null;
  let modalOrigin = null;
  let modalFocusRestore = null;
  let modalKind = "card";
  let modalClosing = false;
  let modalEpoch = 0;
  let modalState = null;
  let resizeRaf = 0;
  let searchRaf = 0;

  const isZh = () => lang === "zh" && Boolean(ZH);

  function fmtNum(v) {
    if (v == null || Number.isNaN(v)) return isZh() ? ZH.short_status.na : "N/A";
    const abs = Math.abs(v);
    if (abs === 0) return "0";
    if (abs < 1e-3 || abs >= 1e4) return v.toExponential(2);
    if (abs < 0.01) return v.toFixed(5);
    if (abs < 1) return v.toFixed(4);
    if (abs < 100) return v.toFixed(3);
    return v.toFixed(2);
  }

  function fmtPct(rate, digits = 1) {
    if (rate == null || Number.isNaN(rate)) return isZh() ? ZH.short_status.na : "N/A";
    return (rate * 100).toFixed(digits) + "%";
  }

  function fmtMin(sec) {
    if (sec == null || Number.isNaN(sec)) return isZh() ? ZH.short_status.na : "N/A";
    return (sec / 60).toFixed(1) + (isZh() ? ZH.overview.min_suffix : "m");
  }

  function fmtOrigin(src, forceLang = null) {
    const useZh = forceLang ? forceLang === "zh" && Boolean(ZH) : isZh();
    if (useZh && ZH.origins[src]) return ZH.origins[src];
    const map = {
      synthetic: "Synthetic",
      hybrid_real_input_sim_distortion: "Hybrid",
      real_measured: "Real measured",
      real_reanalysis: "Real reanalysis",
    };
    return map[src] || src;
  }

  function fmtReplay(status) {
    if (isZh()) {
      return ZH.replay_status[status || "none"] || status || ZH.short_status.na;
    }
    return status || "N/A";
  }

  function fmtTier(tier) {
    if (isZh() && ZH.compute_tier[tier]) return ZH.compute_tier[tier];
    return tier;
  }

  function getTaskLocale(tk) {
    if (isZh() && ZH.tasks[tk.task_id]) {
      const z = ZH.tasks[tk.task_id];
      return {
        title: z.title || tk.title,
        discipline: z.discipline || tk.discipline,
        data_source_summary: z.data_source_summary || tk.data_source_summary,
        summary: z.summary || tk.summary,
        r_domain_method: z.r_domain_method || tk.r_domain_method,
        oracle_budget: z.oracle_budget || tk.oracle_budget,
      };
    }
    return {
      title: tk.title,
      discipline: tk.discipline,
      data_source_summary: tk.data_source_summary,
      summary: tk.summary,
      r_domain_method: tk.r_domain_method,
      oracle_budget: tk.oracle_budget,
    };
  }

  function getTaskNote(tk, track, mid, field) {
    const raw = tk.results[track][mid][field];
    if (!raw) return null;
    if (isZh()) {
      const z = ZH.tasks[tk.task_id];
      const bucket = z && z[`${track}_notes`];
      if (bucket && bucket[mid] && bucket[mid][field]) return bucket[mid][field];
    }
    return raw;
  }

  function csvCell(v) {
    let s = v == null ? "" : String(v);
    if (s && !/^[+-]?\d+(\.\d+)?%?$/.test(s) && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }

  /* ---- Live-frame interruptible sliding capsule (mode g) ---- */
  function createCapsule(container, pill, isLine = false) {
    let initialized = false;
    let lastTarget = null;

    const place = (target, animate = false) => {
      if (!container || !pill || !target) return;
      const cr = container.getBoundingClientRect();
      const tr = target.getBoundingClientRect();
      if (cr.width <= 0 || tr.width <= 0) return;
      lastTarget = target;

      const x = tr.left - cr.left - container.clientLeft + container.scrollLeft;
      const w = Math.max(1, tr.width);

      // Measure live rendered box BEFORE cancelling active animations so mid-flight interrupts never snap back
      let curX = x;
      let curW = w;
      if (initialized) {
        const pr = pill.getBoundingClientRect();
        if (pr.width > 0) {
          curX = pr.left - cr.left - container.clientLeft + container.scrollLeft;
          curW = Math.max(1, pr.width);
        }
      }

      stopAnims(pill);
      const moved = initialized && (Math.abs(curX - x) > 0.5 || Math.abs(curW - w) > 0.5);

      if (isLine) {
        pill.style.transform = `translateX(${x}px) scaleX(${w}) scaleY(1)`;
        if (animate && moved && !reduced.matches) {
          const minX = Math.min(curX, x);
          const maxX = Math.max(curX + curW, x + w);
          const span = Math.max(1, maxX - minX);
          const midX = x >= curX ? curX + (x - curX) * 0.25 : x;
          const midW = Math.max(w, span * 0.82);
          pill.dataset.animFromX = curX.toFixed(2);
          pill.dataset.animToX = x.toFixed(2);
          pill.animate(
            [
              { transform: `translateX(${curX}px) scaleX(${curW}) scaleY(1)` },
              { offset: 0.42, transform: `translateX(${midX}px) scaleX(${midW}) scaleY(0.85)` },
              { transform: `translateX(${x}px) scaleX(${w}) scaleY(1)` },
            ],
            { duration: L(420), easing: EASE }
          );
        }
      } else {
        pill.style.width = `${w}px`;
        pill.style.transform = `translateX(${x}px) scaleX(1) scaleY(1)`;
        if (animate && moved && !reduced.matches) {
          const minX = Math.min(curX, x);
          const maxX = Math.max(curX + curW, x + w);
          const span = Math.max(1, maxX - minX);
          const midX = x >= curX ? curX + (x - curX) * 0.25 : x;
          const startSx = curW / w;
          const midSx = Math.max(1.06, (span * 0.82) / w);
          pill.dataset.animFromX = curX.toFixed(2);
          pill.dataset.animToX = x.toFixed(2);
          pill.animate(
            [
              { transform: `translateX(${curX}px) scaleX(${startSx}) scaleY(1)` },
              { offset: 0.42, transform: `translateX(${midX}px) scaleX(${midSx}) scaleY(0.86)` },
              { transform: `translateX(${x}px) scaleX(1) scaleY(1)` },
            ],
            { duration: L(420), easing: EASE }
          );
        }
      }
      initialized = true;
    };

    if (typeof ResizeObserver === "function" && container) {
      const ro = new ResizeObserver(() => {
        if (lastTarget) place(lastTarget, false);
      });
      ro.observe(container);
    }

    return place;
  }

  /* ---- Live-frame interruptible continuous bar scaleX (mode e) ---- */
  function readLiveScaleX(el) {
    const tf = getComputedStyle(el).transform;
    if (tf && tf !== "none") {
      try {
        const m = new DOMMatrixReadOnly(tf);
        if (Number.isFinite(m.a) && m.a >= 0) return m.a;
      } catch {}
    }
    const stored = Number(el.dataset.scale);
    return Number.isFinite(stored) ? stored : null;
  }

  function setBarScale(el, nextRatio, animate = false) {
    const clamped = Math.max(0.004, Math.min(1, Number.isFinite(nextRatio) ? nextRatio : 0));
    const live = readLiveScaleX(el);
    const prev = live != null ? live : clamped;
    stopAnims(el);
    el.dataset.scale = String(clamped);
    el.style.transform = `scaleX(${clamped})`;
    if (animate && !reduced.matches && Math.abs(prev - clamped) > 0.002) {
      el.dataset.animFromScale = prev.toFixed(4);
      el.dataset.animToScale = clamped.toFixed(4);
      el.animate(
        [{ transform: `scaleX(${prev})` }, { transform: `scaleX(${clamped})` }],
        { duration: L(380), easing: EASE }
      );
    }
  }

  const MODEL_IDS = ["model_a", "model_b", "model_c"];
  const MODEL_CLS = { model_a: "a", model_b: "b", model_c: "c" };
  const MODEL_WIN_CLS = { model_a: "st-win", model_b: "st-win-b", model_c: "st-win-c" };

  const overviewRowMap = new Map();
  const taskRowMap = new Map();
  const calDividerRow = document.createElement("tr");
  calDividerRow.className = "cal-divider";
  calDividerRow.dataset.flipKey = "__cal_divider__";
  calDividerRow.innerHTML = `<td colspan="8">Calibration task (reported separately from the main 13-task leaderboard)</td>`;

  const dialog = $("dialog");
  const footerEl = $("#site-footer");
  const prevBtn = $("#prev-item");
  const nextBtn = $("#next-item");
  const posEl = $("#item-pos");
  const navWrap = $(".modal-nav");
  const langBtn = $("#lang-toggle");

  const moveTabPill = createCapsule($(".switch"), $("#tab-indicator"), true);
  const moveScorePill = createCapsule($("#score-toggle"), $("#score-pill"), false);

  function applyStaticLanguage() {
    const zh = isZh();
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = zh ? ZH.page_title : EN_PAGE_TITLE;
    const descMeta = $('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", zh ? ZH.meta_description : EN_META_DESC);

    $("#score-toggle").setAttribute("aria-label", zh ? ZH.hero.score_aria : "Score view");
    $('#score-toggle button[data-score-view="corrected"]').textContent = zh ? ZH.hero.score_corrected : "Corrected";
    $('#score-toggle button[data-score-view="raw"]').textContent = zh ? ZH.hero.score_raw : "Raw";

    langBtn.textContent = zh ? ZH.hero.lang_btn : "中文";
    langBtn.setAttribute("aria-pressed", String(zh));
    langBtn.setAttribute("aria-label", zh ? ZH.hero.lang_aria : "Switch to Chinese");

    $("#method").innerHTML = zh ? ZH.hero.method_html : 'Method<span class="m-hide">ology</span>';
    $("#download-label").innerHTML = zh ? ZH.hero.download_html : '<span class="m-hide">Download </span>CSV';
    $("#hero-intro").innerHTML = zh
      ? ZH.hero.intro_html
      : "Two-track blind benchmark for single-instance scientific breakthroughs (<strong>T1</strong>) and standalone LLM-free algorithm discovery (<strong>T2</strong>).";
    $("#hero-meta").textContent = zh ? ZH.hero.meta_line : "14 tasks · 108 runs · Paper & Code: Coming soon";

    $(".switch").setAttribute("aria-label", zh ? ZH.controls.views_aria : "Benchmark views");
    $("#tab-overview-label").textContent = zh ? ZH.controls.tab_overview : "Overview";
    $("#tab-tasks-label").textContent = zh ? ZH.controls.tab_tasks : "Tasks";
    $("#tab-charts-label").textContent = zh ? ZH.controls.tab_charts : "Charts";

    const dimSel = $("#dim");
    dimSel.setAttribute("aria-label", zh ? ZH.controls.dim_aria : "Filter by dimension");
    const dimLabels = zh
      ? { "": ZH.controls.dim_all, A: ZH.controls.dim_A, B: ZH.controls.dim_B, C: ZH.controls.dim_C, D: ZH.controls.dim_D }
      : { "": "All dimensions", A: "Dim A: Weights", B: "Dim B: Dynamics", C: "Dim C: Representation", D: "Dim D: Active Probing" };
    for (const opt of dimSel.options) {
      if (dimLabels[opt.value] != null) opt.textContent = dimLabels[opt.value];
    }

    const searchEl = $("#search");
    searchEl.placeholder = zh ? ZH.controls.search_placeholder : "Search tasks";
    searchEl.setAttribute("aria-label", zh ? ZH.controls.search_aria : "Search tasks");

    $("#overview-board").setAttribute("aria-label", zh ? ZH.overview.table_aria : "BruteScience v0.3 main 13-task leaderboard");
    $("#findings-strip").setAttribute("aria-label", zh ? ZH.overview.findings_aria : "Key findings");
    $("#tasks-board").setAttribute("aria-label", zh ? ZH.tasks_table.table_aria : "BruteScience v0.3 14-task breakdown");
    $("#home-link").textContent = zh ? ZH.footer.home : "← Home";

    prevBtn.setAttribute("aria-label", zh ? ZH.modal.prev_label : "Previous task");
    prevBtn.title = zh ? ZH.modal.prev_title : "Previous task (Left arrow)";
    nextBtn.setAttribute("aria-label", zh ? ZH.modal.next_label : "Next task");
    nextBtn.title = zh ? ZH.modal.next_title : "Next task (Right arrow)";
    $("#close").setAttribute("aria-label", zh ? ZH.modal.close_label : "Close");
  }

  function recalibratePills() {
    moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), false);
    moveTabPill($(`#tab-${activeTab}`), false);
    if (activeTab === "charts" && dimToggleCapsule) {
      dimToggleCapsule($(`#dim-toggle button[data-dim-track="${dimChartTrack}"]`), false);
    }
  }

  function activeViewData() {
    return DATA.score_views[scoreView];
  }

  function modelName(mid) {
    const m = DATA.models.find((x) => x.id === mid);
    return m ? m.display_name : mid;
  }

  function effById(mid) {
    const m = DATA.models.find((x) => x.id === mid);
    return m ? m.efficiency_26_main_runs : null;
  }

  function getT1Result(task, mid) {
    const raw = task.results.t1[mid];
    if (scoreView === "raw" && raw.wave1_patched && raw.raw_unpatched) {
      return { ...raw, ...raw.raw_unpatched, _isRawUnpatched: true };
    }
    return raw;
  }

  function getT2Result(task, mid) {
    const raw = task.results.t2[mid];
    if (scoreView === "raw" && raw.wave1_patched && raw.raw_unpatched) {
      return {
        ...raw,
        public: raw.raw_unpatched.public,
        core: raw.raw_unpatched.core,
        equiv: raw.raw_unpatched.equiv,
        stress: raw.raw_unpatched.stress,
        _isRawUnpatched: true,
      };
    }
    return raw;
  }

  function bindScrollShadows(scrollEl, wrapEl) {
    let sx = false, sy = false, sm = false;
    const sync = () => {
      const x = scrollEl.scrollLeft > 2;
      const y = scrollEl.scrollTop > 2;
      const more = scrollEl.scrollWidth - scrollEl.clientWidth - scrollEl.scrollLeft > 4;
      if (x !== sx) { sx = x; scrollEl.classList.toggle("scrolled-x", x); }
      if (y !== sy) { sy = y; scrollEl.classList.toggle("scrolled-y", y); }
      if (wrapEl && more !== sm) { sm = more; wrapEl.classList.toggle("scrolled-x-more", more); }
    };
    scrollEl.addEventListener("scroll", sync, { passive: true });
    return sync;
  }

  const syncOverviewScroll = bindScrollShadows($("#overview-scroll"), $("#overview-wrap"));
  const syncTasksScroll = bindScrollShadows($("#tasks-scroll"), $("#tasks-wrap"));

  /* ---- View 1: Overview Leaderboard + Key Findings ---- */
  function sortedOverviewModels() {
    const list = activeViewData().models.map((m) => ({ ...m, eff: effById(m.id) }));
    const { key, dir } = overviewSort;
    return list.sort((a, b) => {
      let va, vb;
      if (key === "model") return a.display_name.localeCompare(b.display_name) * dir;
      if (key === "t1s") { va = a.main_13tasks_t1.main_success_rate; vb = b.main_13tasks_t1.main_success_rate; }
      else if (key === "t1b") { va = a.main_13tasks_t1.beats_reference_rate; vb = b.main_13tasks_t1.beats_reference_rate; }
      else if (key === "core") { va = a.main_13tasks_t2.core_unconditional_beat_ref_rate; vb = b.main_13tasks_t2.core_unconditional_beat_ref_rate; }
      else if (key === "es") {
        va = (a.main_13tasks_t2.equiv_beat_ref + a.main_13tasks_t2.stress_beat_ref) / (a.main_13tasks_t2.equiv_planned + a.main_13tasks_t2.stress_planned);
        vb = (b.main_13tasks_t2.equiv_beat_ref + b.main_13tasks_t2.stress_beat_ref) / (b.main_13tasks_t2.equiv_planned + b.main_13tasks_t2.stress_planned);
      } else if (key === "limits") {
        va = a.eff ? a.eff.total_limit_hits : 99;
        vb = b.eff ? b.eff.total_limit_hits : 99;
      }
      return (va - vb) * dir || b.main_13tasks_t1.beats_reference - a.main_13tasks_t1.beats_reference || a.display_name.localeCompare(b.display_name);
    });
  }

  function renderOverview(opts = {}) {
    const { animateFlip = false, animateBars = false } = opts;
    const zh = isZh();
    const nextHeadKey = `${lang}:${overviewSort.key}:${overviewSort.dir}`;
    if (nextHeadKey !== ovHeadKey) {
      ovHeadKey = nextHeadKey;
      const c = zh ? ZH.overview.cols : null;
      const cols = [
        ["model", c ? c.model : "Model", "col-model"],
        ["t1s", c ? c.t1s : "T1 Success", ""],
        ["t1b", c ? c.t1b : "T1 Beat Ref", ""],
        ["core", c ? c.core : "T2 Core Beat Ref", "score-col"],
        ["es", c ? c.es : "T2 Equiv / Stress", ""],
        ["limits", c ? c.limits : "Limits / Median", ""],
      ];
      $("#overview-board thead").innerHTML = `<tr>${cols
        .map(([k, label, cls]) => {
          const active = overviewSort.key === k;
          const aria = !active ? "none" : overviewSort.dir < 0 ? "descending" : "ascending";
          const arrow = !active ? "" : overviewSort.dir < 0 ? " ↓" : " ↑";
          return `<th scope="col"${cls ? ` class="${cls}"` : ""} aria-sort="${aria}"><button type="button" data-ov-sort="${k}">${esc(label)}${arrow}</button></th>`;
        })
        .join("")}</tr>`;
    }

    const tbody = $("#overview-board tbody");
    const prevTops = new Map();
    if (animateFlip && hasMounted && !reduced.matches) {
      for (const tr of tbody.children) {
        stopAnims(tr);
        prevTops.set(tr.dataset.modelId, tr.getBoundingClientRect().top);
      }
    }

    const models = sortedOverviewModels();
    const frag = document.createDocumentFragment();
    const canAnimateBars = animateBars && activeTab === "overview";
    const hitsSuffix = zh ? ` ${ZH.overview.hits_suffix}` : " hits";

    models.forEach((m) => {
      let tr = overviewRowMap.get(m.id);
      const cls = MODEL_CLS[m.id];
      if (!tr) {
        tr = document.createElement("tr");
        tr.dataset.modelId = m.id;
        tr.innerHTML = `
          <td class="col-model"><span class="model-name"><i class="m-dot m-${cls}" aria-hidden="true"></i>${esc(m.display_name)}</span></td>
          <td data-cell="t1s"></td>
          <td data-cell="t1b"></td>
          <td class="score-col" data-cell="core">
            <div class="bar">
              <span class="rail"><i class="bar-fill fill-${cls}"></i></span>
              <span class="bar-label"></span>
            </div>
          </td>
          <td data-cell="es"></td>
          <td data-cell="limits"></td>
        `;
        overviewRowMap.set(m.id, tr);
      }

      const t1 = m.main_13tasks_t1;
      const t2 = m.main_13tasks_t2;
      const eff = m.eff;
      $('[data-cell="t1s"]', tr).innerHTML = `<span class="num-main">${t1.main_success}/${t1.n_tasks}</span><span class="num-sub">${fmtPct(t1.main_success_rate, 0)}</span>`;
      $('[data-cell="t1b"]', tr).innerHTML = `<span class="num-main">${t1.beats_reference}/${t1.n_tasks}</span><span class="num-sub">${fmtPct(t1.beats_reference_rate, 0)}</span>`;
      $('[data-cell="core"] .bar-label', tr).innerHTML = `<span class="num-main">${t2.core_beat_ref}/${t2.core_planned}</span><span class="num-sub">${fmtPct(t2.core_unconditional_beat_ref_rate, 1)}</span>`;
      setBarScale($('[data-cell="core"] .bar-fill', tr), t2.core_unconditional_beat_ref_rate, canAnimateBars);
      $('[data-cell="es"]', tr).innerHTML = `<span class="num-main">${t2.equiv_beat_ref}/${t2.equiv_planned}</span> <span class="num-sub">/</span> <span class="num-main">${t2.stress_beat_ref}/${t2.stress_planned}</span>`;
      $('[data-cell="limits"]', tr).innerHTML = eff
        ? `<span class="num-main">${eff.total_limit_hits}${hitsSuffix}</span><span class="num-sub">${fmtMin(eff.median_runtime_sec)}</span>`
        : (zh ? ZH.short_status.na : "N/A");

      frag.appendChild(tr);
    });

    tbody.replaceChildren(frag);
    $("#overview-status").hidden = true;
    syncOverviewScroll();

    if (animateFlip && hasMounted && !reduced.matches) {
      for (const tr of tbody.children) {
        const oldTop = prevTops.get(tr.dataset.modelId);
        if (oldTop == null) continue;
        const dy = oldTop - tr.getBoundingClientRect().top;
        if (Math.abs(dy) >= 1) {
          tr.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
            duration: L(340),
            easing: EASE_IO,
          });
        }
      }
    }

    if (findingsLang !== lang) {
      findingsLang = lang;
      if (zh) {
        $("#findings-strip").innerHTML = ZH.overview.findings
          .map((item) => `<div class="finding-item"><h3>${esc(item.title)}</h3><p>${item.html}</p></div>`)
          .join("");
      } else {
        $("#findings-strip").innerHTML = `
          <div class="finding-item">
            <h3>Near machine-precision physical inversion</h3>
            <p><button type="button" class="task-ref" data-open-task="B2-v3">B2-v3</button> reaches 2.53e-14 error vs 0.1036 R_domain; <button type="button" class="task-ref" data-open-task="B3-v3">B3-v3</button> and <button type="button" class="task-ref" data-open-task="A3-v3">A3-v3</button> clear 6/6 blind core worlds.</p>
          </div>
          <div class="finding-item">
            <h3>Simulated probing vs real HTE chemistry</h3>
            <p>All 3 models win 6/6 T2 core on <button type="button" class="task-ref" data-open-task="D1">D1</button> and <button type="button" class="task-ref" data-open-task="D2">D2</button>, yet <button type="button" class="task-ref" data-open-task="D4">D4</button> remains 0/3 on T1 and at most 2/5 on T2 core.</p>
          </div>
          <div class="finding-item">
            <h3>Real-world non-stationarity and strict gates</h3>
            <p><button type="button" class="task-ref" data-open-task="C1-v3">C1-v3</button> T1 beats R_domain 0/3 on ERSSTv5 yet up to 4/4 on CMIP6 T2; <button type="button" class="task-ref" data-open-task="B4">B4</button> enforces 60s replay and 8 GB caps.</p>
          </div>
        `;
      }
    }
  }

  /* ---- View 2: 14-Task Breakdown with FLIP ---- */
  function formatT1Short(res) {
    const zh = isZh();
    const st = zh ? ZH.short_status : null;
    if (res._isRawUnpatched && res.compliance === "policy_violation") {
      return { txt: st ? st.policy_flag : "Policy flag", fail: true };
    }
    if (res.main_success) return { txt: fmtNum(res.raw_metric), fail: false, win: Boolean(res.beats_reference) };
    if (res.termination_reason === "resource_exceeded") return { txt: st ? st.oom : "OOM", fail: true };
    if (res.termination_reason === "timeout") return { txt: st ? st.timeout : "Timeout", fail: true };
    if (res.static_valid && res.replay_status !== "match") {
      if (res.failure_note && res.failure_note.includes("60-second")) {
        return { txt: st ? st.replay_60s : "Replay >60s", fail: true };
      }
      return { txt: st ? st.replay_err : "Replay err", fail: true };
    }
    if (!res.static_valid) return { txt: st ? st.audit_fail : "Audit fail", fail: true };
    return { txt: st ? st.fail : "Fail", fail: true };
  }

  function filterAndSortTasks() {
    const dim = $("#dim").value;
    const q = $("#search").value.toLowerCase().trim();
    const list = DATA.tasks.filter((tk) => {
      if (dim && tk.dimension !== dim) return false;
      if (!q) return true;
      const z = ZH && ZH.tasks[tk.task_id];
      const hay = [
        tk.task_id,
        tk.title,
        tk.discipline,
        tk.dimension,
        tk.source_type,
        fmtOrigin(tk.source_type, "en"),
        fmtOrigin(tk.source_type, "zh"),
        tk.r_domain_method,
        z ? z.title : "",
        z ? z.discipline : "",
        z ? z.r_domain_method : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    const { key, dir } = tasksSort;
    const cmp = (a, b) => {
      if (key === "task_id") return a.task_id.localeCompare(b.task_id) * dir;
      if (key === "dimension") return a.dimension.localeCompare(b.dimension) * dir || a.task_id.localeCompare(b.task_id);
      if (key === "origin") return fmtOrigin(a.source_type).localeCompare(fmtOrigin(b.source_type)) * dir || a.task_id.localeCompare(b.task_id);
      if (key === "ref") return ((a.public_baselines.R_domain ?? 0) - (b.public_baselines.R_domain ?? 0)) * dir;
      if (MODEL_IDS.includes(key)) {
        const ra = getT2Result(a, key).core.unconditional_beat_ref_rate ?? -1;
        const rb = getT2Result(b, key).core.unconditional_beat_ref_rate ?? -1;
        return (ra - rb) * dir || a.task_id.localeCompare(b.task_id);
      }
      return a.task_id.localeCompare(b.task_id);
    };

    const mainTasks = list.filter((tk) => !tk.is_calibration_task).sort(cmp);
    const calTasks = list.filter((tk) => tk.is_calibration_task).sort(cmp);
    return { mainTasks, calTasks, all: [...mainTasks, ...calTasks] };
  }

  function buildOrUpdateTaskRow(tk) {
    const loc = getTaskLocale(tk);
    let tr = taskRowMap.get(tk.task_id);
    if (!tr) {
      tr = document.createElement("tr");
      tr.className = "task-row";
      tr.dataset.taskId = tk.task_id;
      tr.dataset.flipKey = tk.task_id;
      tr.innerHTML = `
        <td class="col-task">
          <button type="button" class="task-btn">
            <span class="task-id-line"><span class="task-code">${esc(tk.task_id)}</span></span>
            <span class="task-name-sub"></span>
          </button>
        </td>
        <td class="dim-text">${esc(tk.dimension)}</td>
        <td class="origin-text"></td>
        <td>${fmtNum(tk.public_baselines.R_domain)}</td>
        <td data-m="model_a"></td>
        <td data-m="model_b"></td>
        <td data-m="model_c"></td>
        <td class="open"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4.5 2 4 4-4 4"/></svg></td>
      `;
      taskRowMap.set(tk.task_id, tr);
    }

    const sub = $(".task-name-sub", tr);
    sub.textContent = loc.title;
    sub.title = loc.title;
    $(".origin-text", tr).textContent = fmtOrigin(tk.source_type);

    MODEL_IDS.forEach((mid) => {
      const t1 = getT1Result(tk, mid);
      const t2 = getT2Result(tk, mid);
      const s1 = formatT1Short(t1);
      const t1Cls = s1.fail ? "st-fail" : s1.win ? MODEL_WIN_CLS[mid] : "st-ok";
      const core = t2.core;
      const t2AllWin = core.n_beat_ref === core.n_planned && core.n_planned > 0;
      const t2Fail = !t2.method_delivered_on_time || core.n_valid === 0;
      const t2Cls = t2Fail ? "st-fail" : t2AllWin ? MODEL_WIN_CLS[mid] : "";
      const t2Txt = t2.method_delivered_on_time ? `T2 ${core.n_beat_ref}/${core.n_planned}` : `T2 0/${core.n_planned}`;
      $(`[data-m="${mid}"]`, tr).innerHTML = `
        <div class="cell-stack">
          <span class="cell-t1 ${t1Cls}">${esc(s1.txt)}</span>
          <span class="cell-t2 ${t2Cls}">${esc(t2Txt)}</span>
        </div>`;
    });

    return tr;
  }

  function renderTasks(animate = false) {
    const zh = isZh();
    const nextHeadKey = `${lang}:${tasksSort.key}:${tasksSort.dir}`;
    if (nextHeadKey !== tkHeadKey) {
      tkHeadKey = nextHeadKey;
      const c = zh ? ZH.tasks_table.cols : null;
      const cols = [
        ["task_id", c ? c.task_id : "Task", "col-task"],
        ["dimension", c ? c.dimension : "Dim", ""],
        ["origin", c ? c.origin : "Origin", ""],
        ["ref", c ? c.ref : "R_domain", ""],
        ["model_a", modelName("model_a"), ""],
        ["model_b", modelName("model_b"), ""],
        ["model_c", modelName("model_c"), ""],
      ];
      const detAria = c ? c.details : "Details";
      $("#tasks-board thead").innerHTML = `<tr>${cols
        .map(([k, label, cls]) => {
          const active = tasksSort.key === k;
          const aria = !active ? "none" : tasksSort.dir < 0 ? "descending" : "ascending";
          const arrow = !active ? "" : tasksSort.dir < 0 ? " ↓" : " ↑";
          return `<th scope="col"${cls ? ` class="${cls}"` : ""} aria-sort="${aria}"><button type="button" data-tk-sort="${k}">${esc(label)}${arrow}</button></th>`;
        })
        .join("")}<th class="open" aria-label="${esc(detAria)}"></th></tr>`;
    }

    calDividerRow.firstElementChild.textContent = zh
      ? ZH.tasks_table.cal_divider
      : "Calibration task (reported separately from the main 13-task leaderboard)";

    const tbody = $("#tasks-board tbody");
    const scrollBox = $("#tasks-scroll").getBoundingClientRect();
    const doFlip = animate && hasMounted && activeTab === "tasks" && !reduced.matches;
    const prevTops = new Map();
    if (doFlip) {
      for (const tr of tbody.children) {
        const fk = tr.dataset.flipKey;
        if (!fk) continue;
        stopAnims(tr);
        const r = tr.getBoundingClientRect();
        if (r.bottom >= scrollBox.top - 140 && r.top <= scrollBox.bottom + 140) {
          prevTops.set(fk, r.top);
        }
      }
    }

    const { mainTasks, calTasks, all } = filterAndSortTasks();
    filteredTasks = all;
    $("#tasks-count").textContent = all.length;

    const frag = document.createDocumentFragment();
    mainTasks.forEach((tk) => frag.appendChild(buildOrUpdateTaskRow(tk)));
    if (calTasks.length) {
      frag.appendChild(calDividerRow);
      calTasks.forEach((tk) => frag.appendChild(buildOrUpdateTaskRow(tk)));
    }
    tbody.replaceChildren(frag);

    const status = $("#tasks-status");
    status.hidden = all.length > 0;
    const emptyTxt = zh ? ZH.tasks_table.empty : "No matching tasks";
    const resetTxt = zh ? ZH.tasks_table.reset : "Reset filters";
    status.innerHTML = `${esc(emptyTxt)}<button type="button" class="reset-btn" id="reset-filters">${esc(resetTxt)}</button>`;
    syncTasksScroll();

    if (doFlip && all.length) {
      let enterIdx = 0;
      for (const tr of tbody.children) {
        const fk = tr.dataset.flipKey;
        if (!fk) continue;
        const r = tr.getBoundingClientRect();
        if (r.bottom < scrollBox.top - 140 || r.top > scrollBox.bottom + 140) continue;
        const oldTop = prevTops.get(fk);
        if (oldTop != null) {
          const dy = oldTop - r.top;
          if (Math.abs(dy) >= 1) {
            tr.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
              duration: L(340),
              easing: EASE_IO,
            });
          }
        } else {
          tr.animate(
            [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }],
            { duration: L(280), delay: Math.min(enterIdx++, 7) * 25, easing: EASE, fill: "backwards" }
          );
        }
      }
    }
  }

  /* ---- View 3: 2x2 Charts Grid with Reusable Continuous Bars (mode e + g) ---- */
  function mountChartsSkeleton() {
    const legendHtml = `<div class="legend">${MODEL_IDS.map(
      (mid) => `<span><i class="m-dot m-${MODEL_CLS[mid]}" aria-hidden="true"></i>${esc(modelName(mid))}</span>`
    ).join("")}</div>`;

    const trackKeys = ["t1", "t2_core", "t2_equiv", "t2_stress", "wave2_core"];
    const dimKeys = ["A", "B", "C", "D"];

    const c1 = `
      <section class="comparison" id="card-tracks">
        <h2 id="ch-tracks-title"></h2>
        <p class="summary" id="ch-tracks-summary"></p>
        ${legendHtml}
        <div class="bar-groups">
          ${trackKeys
            .map(
              (key) => `<div class="bar-group" data-track-group="${key}">
                <div class="bg-label"><span class="bg-title"></span><small class="bg-sub"></small></div>
                ${MODEL_IDS.map(
                  (mid) => `<div class="bg-row" data-bar-row="${key}:${mid}">
                    <div class="bg-track"><i class="bar-fill fill-${MODEL_CLS[mid]}"></i></div>
                    <span class="bg-val"></span>
                  </div>`
                ).join("")}
              </div>`
            )
            .join("")}
        </div>
      </section>`;

    const c2 = `
      <section class="comparison" id="card-dims">
        <div class="card-head">
          <h2 id="ch-dims-title"></h2>
          <div class="seg-toggle card-seg" id="dim-toggle" role="radiogroup" aria-label="Dimension chart track">
            <i class="seg-pill" id="dim-pill" aria-hidden="true"></i>
            <button type="button" role="radio" aria-checked="true" data-dim-track="t2">T2 Core</button>
            <button type="button" role="radio" aria-checked="false" data-dim-track="t1">T1</button>
          </div>
        </div>
        <p class="summary" id="dim-chart-summary"></p>
        ${legendHtml}
        <div class="bar-groups">
          ${dimKeys
            .map(
              (d) => `<div class="bar-group" data-dim-group="${d}">
                <div class="bg-label"><span class="bg-title"></span><small class="bg-sub"></small></div>
                ${MODEL_IDS.map(
                  (mid) => `<div class="bg-row" data-dim-row="${d}:${mid}">
                    <div class="bg-track"><i class="bar-fill fill-${MODEL_CLS[mid]}"></i></div>
                    <span class="bg-val"></span>
                  </div>`
                ).join("")}
              </div>`
            )
            .join("")}
        </div>
      </section>`;

    const c3 = `
      <section class="comparison" id="card-h2h">
        <h2 id="ch-h2h-title"></h2>
        <p class="summary" id="ch-h2h-summary"></p>
        <div class="pair-list" id="h2h-list">
          ${[0, 1, 2]
            .map(
              (idx) => `<div class="pair-item" data-pair-idx="${idx}">
                <div class="pair-head"><span class="p-left"></span><span class="p-right"></span></div>
                <div class="seg-track">
                  <i class="seg-piece fill-tie" style="transform:scaleX(1)"></i>
                  <i class="seg-piece p-bar-l"></i>
                  <i class="seg-piece p-bar-r"></i>
                </div>
                <div class="pair-meta"><span class="p-t2"></span><span class="p-t1"></span></div>
              </div>`
            )
            .join("")}
        </div>
      </section>`;

    const c4 = `
      <section class="comparison" id="card-stability">
        <h2 id="ch-stab-title"></h2>
        <p class="summary" id="ch-stab-summary"></p>
        <div class="answers-wrap">
          <table class="mini-table" id="stability-table">
            <thead>
              <tr>
                <th id="ch-stab-col-task">Task</th>
                <th>${esc(modelName("model_a"))}</th>
                <th>${esc(modelName("model_b"))}</th>
                <th>${esc(modelName("model_c"))}</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>
      </section>`;

    $("#plots").innerHTML = c1 + c2 + c3 + c4;
    dimToggleCapsule = createCapsule($("#dim-toggle"), $("#dim-pill"), false);
    chartsMounted = true;
    chartsLang = "";
  }

  function syncChartsLanguage() {
    if (chartsLang === lang) return;
    chartsLang = lang;
    const zh = isZh();

    $("#ch-tracks-title").textContent = zh ? ZH.charts.tracks_title : "Cross-Track Beat-Reference Rate";
    $("#ch-tracks-summary").innerHTML = zh
      ? ZH.charts.tracks_summary_html
      : "Unconditional beat-reference rates across Track 1 and Track 2 blind splits. Switch <b>Corrected / Raw</b> to inspect Wave 1 harness fixes.";

    const enTracks = {
      t1: ["T1 Single-Instance", "13 main tasks"],
      t2_core: ["T2 Blind Core", "71 cells"],
      t2_equiv: ["T2 Blind Equiv", "47 cells"],
      t2_stress: ["T2 Blind Stress", "41 cells"],
      wave2_core: ["Wave 2 Blind Core", "49 cells"],
    };
    const trackLabels = zh ? ZH.charts.tracks : enTracks;
    Object.entries(trackLabels).forEach(([key, [title, sub]]) => {
      const grp = $(`[data-track-group="${key}"]`, $("#card-tracks"));
      if (!grp) return;
      $(".bg-title", grp).textContent = title;
      $(".bg-sub", grp).textContent = sub;
    });

    $("#ch-dims-title").textContent = zh ? ZH.charts.dims_title : "Performance by Dimension (A to D)";
    $("#dim-toggle").setAttribute("aria-label", zh ? ZH.charts.dims_toggle_aria : "Dimension chart track");

    const enDims = {
      A: ["Dim A: Weights", "4 main tasks"],
      B: ["Dim B: Dynamics", "4 main tasks"],
      C: ["Dim C: Representation", "2 main tasks"],
      D: ["Dim D: Active Probing", "3 main tasks"],
    };
    const dimLabels = zh ? ZH.charts.dims : enDims;
    Object.entries(dimLabels).forEach(([d, [title, sub]]) => {
      const grp = $(`[data-dim-group="${d}"]`, $("#card-dims"));
      if (!grp) return;
      $(".bg-title", grp).textContent = title;
      $(".bg-sub", grp).textContent = sub;
    });

    $("#ch-h2h-title").textContent = zh ? ZH.charts.h2h_title : "Head-to-Head Pairwise Matrix";
    $("#ch-h2h-summary").textContent = zh
      ? ZH.charts.h2h_summary
      : "Direct comparisons across the 71 blind core cells and 13 main T1 tasks (tie tolerance: abs 1e-8, rel 1e-6).";

    $("#ch-stab-title").textContent = zh ? ZH.charts.stab_title : "Wave 1 Stability: P1 vs Repeat 2";
    $("#ch-stab-summary").textContent = zh
      ? ZH.charts.stab_summary
      : "Independent second timed session on the 4 Wave 1 tasks (24 additional runs). Click any task ID to inspect.";
    $("#stability-table").setAttribute(
      "aria-label",
      zh ? ZH.charts.stab_aria : "Wave 1 P1 vs Repeat 2 T2 Core beat-reference comparison"
    );
    $("#ch-stab-col-task").textContent = zh ? ZH.charts.stab_task_col : "Task";
  }

  function updateCharts(animateBars = false, animateDimPill = false) {
    if (!chartsMounted) mountChartsSkeleton();
    syncChartsLanguage();
    const zh = isZh();
    const visible = activeTab === "charts" && !$("#view-charts").hidden;
    const doBarAnim = animateBars && visible;
    const view = activeViewData();
    const mById = new Map(view.models.map((m) => [m.id, m]));

    const trackExtract = {
      t1: (m) => [m.main_13tasks_t1.beats_reference, m.main_13tasks_t1.n_tasks, m.main_13tasks_t1.beats_reference_rate],
      t2_core: (m) => [m.main_13tasks_t2.core_beat_ref, m.main_13tasks_t2.core_planned, m.main_13tasks_t2.core_unconditional_beat_ref_rate],
      t2_equiv: (m) => [m.main_13tasks_t2.equiv_beat_ref, m.main_13tasks_t2.equiv_planned, m.main_13tasks_t2.equiv_beat_ref_rate],
      t2_stress: (m) => [m.main_13tasks_t2.stress_beat_ref, m.main_13tasks_t2.stress_planned, m.main_13tasks_t2.stress_beat_ref_rate],
      wave2_core: (m) => [m.main_13tasks_t2.wave2_9tasks_core_beat_ref, m.main_13tasks_t2.wave2_9tasks_core_planned, m.main_13tasks_t2.wave2_9tasks_core_beat_ref_rate],
    };

    Object.entries(trackExtract).forEach(([key, fn]) => {
      MODEL_IDS.forEach((mid) => {
        const row = $(`[data-bar-row="${key}:${mid}"]`, $("#card-tracks"));
        const [num, den, rate] = fn(mById.get(mid));
        setBarScale($(".bar-fill", row), rate, doBarAnim);
        $(".bg-val", row).textContent = `${num}/${den} (${fmtPct(rate, 0)})`;
      });
    });

    $("#dim-chart-summary").textContent =
      dimChartTrack === "t2"
        ? (zh ? ZH.charts.dims_summary_t2 : "T2 unconditional blind core beat-reference rate across the 4 deliverable dimensions.")
        : (zh ? ZH.charts.dims_summary_t1 : "T1 single-instance beat-reference rate across the 4 deliverable dimensions.");
    $$("#dim-toggle button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.dimTrack === dimChartTrack)));
    if (visible && dimToggleCapsule) {
      dimToggleCapsule($(`#dim-toggle button[data-dim-track="${dimChartTrack}"]`), animateDimPill);
    }

    view.dimensions.forEach((d) => {
      MODEL_IDS.forEach((mid) => {
        const row = $(`[data-dim-row="${d.dimension}:${mid}"]`, $("#card-dims"));
        const sc = d.model_scores[mid];
        const num = dimChartTrack === "t2" ? sc.t2_core_beat_ref : sc.t1_beat_ref;
        const den = dimChartTrack === "t2" ? sc.t2_core_planned : sc.t1_total;
        const rate = den > 0 ? num / den : 0;
        setBarScale($(".bar-fill", row), rate, doBarAnim);
        $(".bg-val", row).textContent = `${num}/${den} (${fmtPct(rate, 0)})`;
      });
    });

    view.head_to_head_main_13tasks.forEach((h, idx) => {
      const box = $(`[data-pair-idx="${idx}"]`, $("#card-h2h"));
      const lc = MODEL_CLS[h.model_left];
      const rc = MODEL_CLS[h.model_right];
      $(".p-left", box).innerHTML = `<i class="m-dot m-${lc}" style="display:inline-block;margin-right:6px"></i>${esc(h.model_left_name)}`;
      $(".p-right", box).innerHTML = `${esc(h.model_right_name)}<i class="m-dot m-${rc}" style="display:inline-block;margin-left:6px"></i>`;

      const c71 = h.t2_core_71cells;
      const tot = c71.left_wins + c71.ties + c71.right_wins || 1;
      const barL = $(".p-bar-l", box);
      const barR = $(".p-bar-r", box);
      barL.className = `seg-piece p-bar-l fill-${lc}`;
      barR.className = `seg-piece p-bar-r fill-${rc}`;
      setBarScale(barL, c71.left_wins / tot, doBarAnim);
      setBarScale(barR, c71.right_wins / tot, doBarAnim);
      $(".p-t2", box).textContent = zh
        ? tpl(ZH.charts.h2h_t2_fmt, { w: c71.left_wins, t: c71.ties, l: c71.right_wins })
        : `T2 Core (71): ${c71.left_wins}W / ${c71.ties}T / ${c71.right_wins}L`;
      $(".p-t1", box).textContent = zh
        ? tpl(ZH.charts.h2h_t1_fmt, { w: h.t1_13tasks.left_wins, t: h.t1_13tasks.ties, l: h.t1_13tasks.right_wins })
        : `T1 (13): ${h.t1_13tasks.left_wins}W / ${h.t1_13tasks.ties}T / ${h.t1_13tasks.right_wins}L`;
    });

    const stab = DATA.stability_wave1_repeat2;
    const taskById = new Map(DATA.tasks.map((tk) => [tk.task_id, tk]));
    const rowsHtml = stab.per_task
      .map((pt) => {
        const tk = taskById.get(pt.task_id);
        const cells = MODEL_IDS.map((mid) => {
          const p1Core = getT2Result(tk, mid).core;
          const r2Core = pt.t2[mid].core;
          return `<td>${p1Core.n_beat_ref}/${p1Core.n_planned} → <b>${r2Core.n_beat_ref}/${r2Core.n_planned}</b></td>`;
        }).join("");
        return `<tr><td><button type="button" class="task-ref" data-open-task="${esc(pt.task_id)}">${esc(pt.task_id)}</button></td>${cells}</tr>`;
      })
      .join("");

    const sum = stab.model_summary;
    const totalCells = MODEL_IDS.map((mid) => {
      const s = sum[mid];
      const p1 = scoreView === "raw" ? s.wave1_p1_raw_t2_core_beat_ref : s.wave1_p1_corrected_t2_core_beat_ref;
      const den = s.wave1_p1_t2_core_planned;
      const r2 = s.wave1_r2_t2_core_beat_ref;
      return `<td>${p1}/${den} → <b>${r2}/${den}</b></td>`;
    }).join("");

    const totalLbl = zh ? ZH.charts.stab_total : "Total (22 cells)";
    $("#stability-table tbody").innerHTML =
      rowsHtml + `<tr class="total-row"><td>${esc(totalLbl)}</td>${totalCells}</tr>`;
  }

  /* ---- Master View Sync with Cross-View Continuity + Footer FLIP ---- */
  function clearLeavingPanel() {
    if (leavingAnim) { leavingAnim.cancel(); leavingAnim = null; }
    if (leavingPanel) {
      leavingPanel.classList.remove("is-leaving");
      if (leavingPanel.id !== `view-${activeTab}`) leavingPanel.hidden = true;
      leavingPanel = null;
    }
  }

  function syncFiltersVisibility(show) {
    const slot = $("#filters-slot");
    slot.classList.toggle("is-hidden", !show);
    const ti = show ? "0" : "-1";
    $("#dim").setAttribute("tabindex", ti);
    $("#search").setAttribute("tabindex", ti);
    slot.setAttribute("aria-hidden", String(!show));
  }

  function renderAll(opts = {}) {
    const { animateFlip = false, animateTab = false, animateBars = false } = opts;
    const tabChanged = prevTab !== null && prevTab !== activeTab;
    const oldTab = prevTab;
    prevTab = activeTab;

    const prevFooterTop = tabChanged && hasMounted && !reduced.matches ? footerEl.getBoundingClientRect().top : null;
    clearLeavingPanel();

    const oldPanel = tabChanged && oldTab ? $(`#view-${oldTab}`) : null;
    const nextPanel = $(`#view-${activeTab}`);

    ["overview", "tasks", "charts"].forEach((key) => {
      const on = activeTab === key;
      const btn = $(`#tab-${key}`);
      btn.setAttribute("aria-pressed", String(on));
      btn.setAttribute("aria-selected", String(on));
      const panel = $(`#view-${key}`);
      if (on) {
        stopAnims(panel);
        panel.classList.remove("is-leaving");
        panel.hidden = false;
      } else if (panel !== oldPanel || !hasMounted || !tabChanged) {
        panel.classList.remove("is-leaving");
        panel.hidden = true;
      }
    });

    syncFiltersVisibility(activeTab === "tasks");

    renderOverview({ animateFlip: activeTab === "overview" && animateFlip, animateBars });
    renderTasks(activeTab === "tasks" && animateFlip && !tabChanged);
    if (activeTab === "charts" || chartsMounted) {
      updateCharts(animateBars, false);
    }

    // Recompute #dim-pill statically right after #view-charts becomes visible
    if (activeTab === "charts" && dimToggleCapsule) {
      dimToggleCapsule($(`#dim-toggle button[data-dim-track="${dimChartTrack}"]`), false);
    }

    moveTabPill($(`#tab-${activeTab}`), animateTab || tabChanged);

    if (tabChanged && hasMounted) {
      const order = { overview: 0, tasks: 1, charts: 2 };
      const dir = (order[activeTab] ?? 0) >= (order[oldTab] ?? 0) ? 1 : -1;
      const d = L(340);

      if (oldPanel) {
        leavingPanel = oldPanel;
        oldPanel.hidden = false;
        oldPanel.classList.add("is-leaving");
        const outDur = reduced.matches ? 120 : Math.max(95, Math.round(d * 0.34));
        const outFrames = reduced.matches
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${-dir * 10}px)` }];
        leavingAnim = oldPanel.animate(outFrames, { duration: outDur, easing: "ease-out", fill: "forwards" });
        const captured = oldPanel;
        leavingAnim.onfinish = () => {
          if (leavingPanel === captured) {
            captured.classList.remove("is-leaving");
            if (captured.id !== `view-${activeTab}`) captured.hidden = true;
            leavingPanel = null;
            leavingAnim = null;
          }
        };
      }

      if (reduced.matches) {
        nextPanel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease" });
      } else {
        const dx = dir * (isMobile.matches ? 22 : 16);
        nextPanel.animate(
          [{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "translateX(0)" }],
          { duration: d, easing: EASE }
        );
      }

      if (prevFooterTop != null) {
        stopAnims(footerEl);
        const dy = prevFooterTop - footerEl.getBoundingClientRect().top;
        if (Math.abs(dy) >= 1) {
          footerEl.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], {
            duration: d,
            easing: EASE,
          });
        }
      }
    }

    hasMounted = true;

    const zh = isZh();
    const dateStr = (DATA.generated_utc || "2026-12-31").slice(0, 10).replaceAll("-", ".");
    if (zh) {
      const viewLabel = scoreView === "corrected" ? ZH.footer.view_corrected : ZH.footer.view_raw;
      $("#count").textContent = tpl(ZH.footer.count_fmt, {
        date: dateStr,
        view: viewLabel,
        shown: filteredTasks.length,
        total: DATA.tasks.length,
      });
      $("#hint").textContent =
        activeTab === "overview"
          ? ZH.footer.hint_overview
          : activeTab === "tasks"
            ? ZH.footer.hint_tasks
            : ZH.footer.hint_charts;
    } else {
      const viewLabel = scoreView === "corrected" ? "Corrected view" : "Raw unpatched view";
      $("#count").textContent = `${dateStr} · ${viewLabel} · ${filteredTasks.length} / ${DATA.tasks.length} tasks`;
      $("#hint").textContent =
        activeTab === "overview"
          ? "Click column headers to sort; switch Corrected/Raw in header; click any task code above to inspect."
          : activeTab === "tasks"
            ? "Click headers to sort; press / to search; click any row for full T1, T2, and baseline details."
            : "All bars update continuously when toggling Corrected/Raw or T2 Core/T1.";
    }
    $("#download").disabled = false;
  }

  /* ---- Dialog Modal (mode b: aspect-safe FLIP, smooth backdrop, locked task height, seamless interrupt) ---- */
  function originTransform(fromRect, toRect, kind) {
    const dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (toRect.top + toRect.height / 2);
    if (kind === "control") return `translate(${dx * 0.36}px, ${dy * 0.36}px) scale(0.92)`;
    const sx = Math.max(0.72, Math.min(0.95, fromRect.width / toRect.width));
    const sy = Math.max(0.68, sx * 0.9);
    return `translate(${dx * 0.55}px, ${dy * 0.55}px) scale(${sx}, ${sy})`;
  }

  function focusable(el) {
    if (!el || !el.isConnected) return null;
    if (el.matches && el.matches("button, a, input, select, [tabindex]")) return el;
    return (el.querySelector && el.querySelector("button, a, input, select, [tabindex]")) || el;
  }

  function syncModalNav(idx) {
    modalTaskIdx = idx;
    if (idx == null || filteredTasks.length <= 1) {
      navWrap.hidden = true;
      return;
    }
    navWrap.hidden = false;
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx >= filteredTasks.length - 1;
    posEl.textContent = `${idx + 1} / ${filteredTasks.length}`;
  }

  function openDialog(title, html, originEl = null, kind = "card", { swap = false, stepDir = 0, idx = null, isTask = false, state = null } = {}) {
    const myEpoch = ++modalEpoch;
    const wasOpen = dialog.open;
    let curTf = null;
    let curOp = 1;

    if (wasOpen && !swap) {
      const cs = getComputedStyle(dialog);
      if (cs.transform && cs.transform !== "none") curTf = cs.transform;
      curOp = Number(cs.opacity);
      if (!Number.isFinite(curOp)) curOp = 1;
    }

    stopAnims(dialog);
    stopAnims($("#content"));
    modalClosing = false;
    modalState = state;
    dialog.style.transform = "";
    dialog.classList.toggle("is-task-modal", Boolean(isTask));

    if (swap) {
      if (originEl) modalOrigin = originEl;
    } else {
      modalOrigin = originEl || document.activeElement;
      modalFocusRestore = focusable(modalOrigin);
      modalKind = kind;
    }
    syncModalNav(idx);

    const fromRect = !swap && modalOrigin && modalOrigin.getBoundingClientRect ? modalOrigin.getBoundingClientRect() : null;
    const prevScrollTop = swap && stepDir === 0 ? $("#content").scrollTop : 0;
    $("#heading").textContent = title;
    $("#content").innerHTML = html;

    if (!wasOpen) {
      dialog.classList.remove("is-open");
      dialog.showModal();
      requestAnimationFrame(() => {
        if (myEpoch === modalEpoch && dialog.open && !modalClosing) {
          dialog.classList.add("is-open");
        }
      });
    } else {
      dialog.classList.add("is-open");
    }

    $("#content").scrollTop = prevScrollTop;
    if (!swap) $("#heading").focus({ preventScroll: true });

    if (swap) {
      if (reduced.matches || stepDir === 0) {
        $("#content").animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
      } else {
        const sx = stepDir * 14;
        $("#content").animate(
          [{ opacity: 0.2, transform: `translateX(${sx}px)` }, { opacity: 1, transform: "translateX(0)" }],
          { duration: L(220), easing: EASE }
        );
      }
      return;
    }

    if (reduced.matches) {
      dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease" });
      return;
    }

    const toRect = dialog.getBoundingClientRect();
    const startTf = curTf || (inViewport(fromRect) ? originTransform(fromRect, toRect, kind) : "translateY(14px) scale(0.95)");
    const d = L(kind === "control" ? 360 : 440);
    dialog.animate(
      [
        { transform: startTf, borderRadius: kind === "control" ? "10px" : "12px", opacity: curTf ? curOp : 1 },
        { transform: "translate(0, 0) scale(1, 1)", borderRadius: "16px", opacity: 1 },
      ],
      { duration: d, easing: EASE }
    );
    $("#content").animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { offset: 0.45, opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: d, easing: EASE }
    );
  }

  function closeDialog(vel = 0, fromTf = null) {
    if (!dialog.open) return;
    const myEpoch = ++modalEpoch;

    if (modalClosing) {
      stopAnims(dialog);
      stopAnims($("#content"));
      modalClosing = false;
      modalTaskIdx = null;
      modalState = null;
      dialog.classList.remove("is-open", "is-task-modal");
      dialog.style.transform = "";
      dialog.close();
      if (modalFocusRestore && modalFocusRestore.isConnected) modalFocusRestore.focus({ preventScroll: true });
      return;
    }

    const cs = getComputedStyle(dialog);
    const startTf = fromTf || (cs.transform && cs.transform !== "none" ? cs.transform : "translate(0, 0) scale(1)");
    const startOp = Number(cs.opacity);
    const liveOp = Number.isFinite(startOp) ? startOp : 1;

    modalClosing = true;
    modalTaskIdx = null;
    modalState = null;
    stopAnims(dialog);
    stopAnims($("#content"));
    dialog.classList.remove("is-open");

    const finish = () => {
      if (myEpoch !== modalEpoch || !modalClosing) return;
      modalClosing = false;
      dialog.classList.remove("is-task-modal");
      dialog.style.transform = "";
      if (dialog.open) dialog.close();
      if (modalFocusRestore && modalFocusRestore.isConnected) modalFocusRestore.focus({ preventScroll: true });
    };

    if (reduced.matches) {
      const a = dialog.animate([{ opacity: liveOp }, { opacity: 0 }], { duration: 150, easing: "ease", fill: "forwards" });
      a.onfinish = () => { a.cancel(); finish(); };
      return;
    }

    const curRect = dialog.getBoundingClientRect();
    const targetRect = modalOrigin && modalOrigin.isConnected && modalOrigin.getBoundingClientRect ? modalOrigin.getBoundingClientRect() : null;
    const endTf =
      fromTf && vel > 0.35
        ? `translateY(${Math.round(window.innerHeight * 0.72)}px) scale(0.82)`
        : inViewport(targetRect)
          ? originTransform(targetRect, curRect, modalKind)
          : "translateY(14px) scale(0.94)";
    const d = Math.max(160, Math.round(L(320) / (1 + Math.min(1.2, vel))));
    $("#content").animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(d * 0.32), easing: "ease-out", fill: "forwards" });
    const a = dialog.animate(
      [
        { transform: startTf, opacity: liveOp, offset: 0 },
        { transform: endTf, opacity: liveOp, offset: 0.82 },
        { transform: endTf, opacity: 0, offset: 1 },
      ],
      { duration: d, easing: EASE, fill: "forwards" }
    );
    a.onfinish = () => { a.cancel(); stopAnims($("#content")); finish(); };
  }

  function openTaskModal(taskId, originEl = null, kind = "card", swap = false, stepDir = 0) {
    const tk = DATA.tasks.find((x) => x.task_id === taskId);
    if (!tk) return;
    const zh = isZh();
    const loc = getTaskLocale(tk);
    const mz = zh ? ZH.modal : null;

    let idx = filteredTasks.findIndex((x) => x.task_id === taskId);
    if (idx < 0) idx = null;

    const pb = tk.public_baselines;
    const baselines = [
      [mz ? mz.baselines.I : "Initial (I)", pb.I],
      [mz ? mz.baselines.R_gen : "Generic (R_gen)", pb.R_gen],
      [mz ? mz.baselines.R_domain : "Domain (R_domain)", pb.R_domain],
      [mz ? mz.baselines.O : "Privileged (O)", pb.O],
    ]
      .map(([lbl, val]) => `<div class="kv-box"><span>${esc(lbl)}</span><b>${fmtNum(val)}</b></div>`)
      .join("");

    const naTxt = zh ? ZH.short_status.na : "N/A";
    const t1Rows = MODEL_IDS.map((mid) => {
      const r = getT1Result(tk, mid);
      const s = formatT1Short(r);
      const cls = s.fail ? "st-fail" : s.win ? MODEL_WIN_CLS[mid] : "st-ok";
      return `<tr>
        <td><i class="m-dot m-${MODEL_CLS[mid]}" style="display:inline-block;margin-right:6px"></i>${esc(modelName(mid))}</td>
        <td class="${cls}">${esc(s.txt)}</td>
        <td>${r.gain_pct != null && !s.fail ? r.gain_pct.toFixed(1) + "%" : naTxt}</td>
        <td>${esc(fmtReplay(r.replay_status))}</td>
        <td>${fmtMin(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const missedTxt = zh ? ZH.short_status.missed : "Missed";
    const t2Rows = MODEL_IDS.map((mid) => {
      const r = getT2Result(tk, mid);
      const fmtSplit = (sp) => `${sp.n_beat_ref}/${sp.n_planned}`;
      return `<tr>
        <td><i class="m-dot m-${MODEL_CLS[mid]}" style="display:inline-block;margin-right:6px"></i>${esc(modelName(mid))}</td>
        <td>${r.method_delivered_on_time ? fmtSplit(r.public) : esc(missedTxt)}</td>
        <td class="${r.core.n_beat_ref === r.core.n_planned ? MODEL_WIN_CLS[mid] : ""}"><b>${fmtSplit(r.core)}</b> (${fmtNum(r.core.conditional_median_metric)})</td>
        <td>${fmtSplit(r.equiv)}</td>
        <td>${fmtSplit(r.stress)}</td>
        <td>${fmtMin(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const notes = [];
    MODEL_IDS.forEach((mid) => {
      const f1 = getTaskNote(tk, "t1", mid, "failure_note");
      const f2 = getTaskNote(tk, "t2", mid, "failure_note");
      const p1 = getTaskNote(tk, "t1", mid, "patch_note");
      const p2 = getTaskNote(tk, "t2", mid, "patch_note");
      const sep = zh ? "：" : ": ";
      const c1 = mz ? mz.t1_correction : "T1 correction";
      const c2 = mz ? mz.t2_correction : "T2 correction";
      if (f1) notes.push({ warn: true, text: `${modelName(mid)} (T1)${sep}${f1}` });
      if (f2) notes.push({ warn: true, text: `${modelName(mid)} (T2)${sep}${f2}` });
      if (p1) notes.push({ warn: false, text: `${modelName(mid)} (${c1})${sep}${p1}` });
      if (p2) notes.push({ warn: false, text: `${modelName(mid)} (${c2})${sep}${p2}` });
    });

    const notesHtml = notes
      .map((n) => `<div class="note-box${n.warn ? " warn" : ""}">${esc(n.text)}</div>`)
      .join("");

    const stabEntry = DATA.stability_wave1_repeat2.per_task.find((p) => p.task_id === tk.task_id);
    const stabCols = mz ? mz.stab_cols : ["Model", "T1 P1", "T1 Repeat 2", "T2 Core P1", "T2 Core Repeat 2"];
    const failTxt = zh ? ZH.short_status.fail : "Fail";
    const stabHtml = stabEntry
      ? `<div class="modal-sec">
          <h3>${esc(mz ? mz.stab_sec : "Wave 1 Stability: P1 vs Repeat 2")}</h3>
          <div class="answers-wrap">
            <table class="mini-table">
              <thead><tr>${stabCols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>
                ${MODEL_IDS.map((mid) => {
                  const p1t1 = getT1Result(tk, mid);
                  const r2t1 = stabEntry.t1[mid];
                  const p1t2 = getT2Result(tk, mid).core;
                  const r2t2 = stabEntry.t2[mid].core;
                  return `<tr>
                    <td>${esc(modelName(mid))}</td>
                    <td>${esc(formatT1Short(p1t1).txt)}</td>
                    <td>${r2t1.main_success ? fmtNum(r2t1.raw_metric) : esc(failTxt)}</td>
                    <td>${p1t2.n_beat_ref}/${p1t2.n_planned}</td>
                    <td><b>${r2t2.n_beat_ref}/${r2t2.n_planned}</b></td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>`
      : "";

    const viewShort = zh
      ? (scoreView === "corrected" ? ZH.hero.score_corrected : ZH.hero.score_raw)
      : (scoreView === "corrected" ? "Corrected" : "Raw");
    const dimChip = mz ? tpl(mz.dim_chip, { dim: tk.dimension }) : `Dim ${tk.dimension}`;
    const waveChip = mz ? tpl(mz.wave_chip, { wave: tk.wave }) : `Wave ${tk.wave}`;
    const calChip = mz ? mz.cal_chip : "Calibration";
    const lowerBetter = mz ? mz.lower_better : " (lower is better)";
    const budgetChip = loc.oracle_budget
      ? `<span class="meta-chip">${esc(String(loc.oracle_budget).startsWith("Q_max") ? loc.oracle_budget : "Q_max = " + loc.oracle_budget)}</span>`
      : "";
    const t1Cols = mz ? mz.t1_cols : ["Model", "Metric", "Gain", "Replay", "Runtime"];
    const t2Cols = mz ? mz.t2_cols : ["Model", "Public", "Core (median)", "Equiv", "Stress", "Runtime"];

    const html = `
      <div class="note">
        <div class="note-tags">
          <span class="meta-chip accent">${esc(dimChip)}</span>
          <span class="meta-chip">${esc(waveChip)}</span>
          <span class="meta-chip">${esc(fmtOrigin(tk.source_type))}</span>
          <span class="meta-chip">${esc(fmtTier(tk.compute_tier))}</span>
          ${budgetChip}
          ${tk.is_calibration_task ? `<span class="meta-chip">${esc(calChip)}</span>` : ""}
        </div>
        <span class="note-right">${esc(tk.primary_metric)}${esc(lowerBetter)}</span>
      </div>
      <p class="task-lead">${esc(loc.summary)}</p>
      <div class="kv-grid">${baselines}</div>
      <div class="modal-sec">
        <h3>${esc(mz ? mz.source_sec : "Data Source and Reference Method")}</h3>
        <p><b>${esc(mz ? mz.source_label : "Source:")}</b> ${esc(loc.data_source_summary)}</p>
        <p><b>${esc(mz ? mz.r_domain_label : "R_domain:")}</b> ${esc(loc.r_domain_method)}</p>
      </div>
      <div class="modal-sec">
        <h3>${esc(mz ? tpl(mz.t1_sec, { view: viewShort }) : `Track 1: Single-Instance (${viewShort})`)}</h3>
        <div class="answers-wrap">
          <table class="mini-table">
            <thead><tr>${t1Cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>${t1Rows}</tbody>
          </table>
        </div>
      </div>
      <div class="modal-sec">
        <h3>${esc(mz ? tpl(mz.t2_sec, { view: viewShort }) : `Track 2: Standalone Algorithm (${viewShort})`)}</h3>
        <div class="answers-wrap">
          <table class="mini-table">
            <thead><tr>${t2Cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>${t2Rows}</tbody>
          </table>
        </div>
      </div>
      ${notesHtml}
      ${stabHtml}
    `;

    openDialog(`${tk.task_id}: ${loc.title}`, html, originEl, kind, {
      swap,
      stepDir,
      idx,
      isTask: true,
      state: { type: "task", taskId: tk.task_id },
    });
  }

  function renderMethodologyHtml() {
    const p = DATA.benchmark.protocol;
    const sc = DATA.benchmark.scale;
    if (isZh()) {
      const m = ZH.methodology;
      const scaleText = tpl(m.scale_fmt, {
        total_tasks: sc.total_tasks,
        main_tasks: sc.main_leaderboard_tasks,
        cal_tasks: sc.calibration_tasks,
        models: sc.total_models,
        total_runs: sc.total_runs,
        main_runs: sc.main_runs,
        r2_runs: sc.stability_repeat2_runs,
        core: sc.main_t2_blind_core_instances,
        equiv: sc.main_t2_blind_equiv_instances,
        stress: sc.main_t2_blind_stress_instances,
        infra: sc.infra_failures,
      });
      const dimsHtml = m.dims
        .map((d) => `<div><dt>${esc(d.dt)}</dt><dd>${esc(d.dd)}</dd></div>`)
        .join("");
      const baseHtml = m.baselines
        .map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}</dd></div>`)
        .join("");
      const auditHtml = m.audit_notes.map((n) => `<p>${esc(n)}</p>`).join("");

      return `
        <section class="section-help">
          <h3>${esc(m.overview_title)}</h3>
          <p>${esc(m.motivation)}</p>
          <p>${esc(scaleText)}</p>
        </section>
        <section class="section-help">
          <h3>${esc(m.protocol_title)}</h3>
          <p><b>${esc(m.env_label)}</b>${esc(m.env_text)}</p>
          <dl class="metrics-help">
            <div><dt>${esc(m.tracks.T1[0])}</dt><dd>${esc(m.tracks.T1[1])}</dd></div>
            <div><dt>${esc(m.tracks.T2[0])}</dt><dd>${esc(m.tracks.T2[1])}</dd></div>
          </dl>
        </section>
        <section class="section-help">
          <h3>${esc(m.dims_title)}</h3>
          <dl class="metrics-help">${dimsHtml}</dl>
        </section>
        <section class="section-help">
          <h3>${esc(m.baselines_title)}</h3>
          <dl class="metrics-help">${baseHtml}</dl>
        </section>
        <section class="section-help">
          <h3>${esc(m.audit_title)}</h3>
          ${auditHtml}
        </section>
      `;
    }

    const dims = DATA.dimensions
      .map((d) => `<div><dt>Dim ${esc(d.dimension)}: ${esc(d.name)}</dt><dd>${esc(d.deliverable_focus)} (${d.main_tasks.join(", ")})</dd></div>`)
      .join("");
    const tiers = Object.entries(p.baseline_tiers)
      .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
      .join("");
    const audit = p.methodology_audit_notes.map((n) => `<p>${esc(n)}</p>`).join("");

    return `
      <section class="section-help">
        <h3>Benchmark Overview</h3>
        <p>${esc(DATA.benchmark.motivation)}</p>
        <p>Scale: ${sc.total_tasks} tasks (${sc.main_leaderboard_tasks} main + ${sc.calibration_tasks} calibration), ${sc.total_models} models, ${sc.total_runs} timed runs (${sc.main_runs} main + ${sc.stability_repeat2_runs} Wave 1 Repeat 2), ${sc.main_t2_blind_core_instances} core / ${sc.main_t2_blind_equiv_instances} equiv / ${sc.main_t2_blind_stress_instances} stress blind cells, ${sc.infra_failures} infrastructure failures.</p>
      </section>
      <section class="section-help">
        <h3>Two-Track Protocol (30-Minute Timed Delivery)</h3>
        <p><b>Environment:</b> ${esc(p.compute_environment)}</p>
        <dl class="metrics-help">
          <div><dt>${esc(p.tracks.T1.name)}</dt><dd>${esc(p.tracks.T1.description)}</dd></div>
          <div><dt>${esc(p.tracks.T2.name)}</dt><dd>${esc(p.tracks.T2.description)}</dd></div>
        </dl>
      </section>
      <section class="section-help">
        <h3>Four Deliverable Dimensions</h3>
        <dl class="metrics-help">${dims}</dl>
      </section>
      <section class="section-help">
        <h3>Four Baseline Tiers and Scoring Formulas</h3>
        <dl class="metrics-help">
          ${tiers}
          <div><dt>Tie Tolerance</dt><dd>${esc(p.metrics.tie_tolerance)}</dd></div>
          <div><dt>Within-Task Gain</dt><dd>${esc(p.metrics.gain_pct_formula)}</dd></div>
          <div><dt>Core Beat-Ref</dt><dd>${esc(p.metrics.core_beat_ref)}</dd></div>
        </dl>
      </section>
      <section class="section-help">
        <h3>Wave 1 Evaluator Corrections (Corrected vs Raw)</h3>
        ${audit}
      </section>
    `;
  }

  function openMethodologyModal(originEl = null, swap = false) {
    const title = isZh() ? ZH.modal.method_title : "Methodology and Audit Notes";
    openDialog(title, renderMethodologyHtml(), originEl, "control", {
      swap,
      stepDir: 0,
      idx: null,
      isTask: false,
      state: { type: "method" },
    });
  }

  function downloadCsv() {
    const zh = isZh();
    const cz = zh ? ZH.csv : null;
    const baseHeaders = cz
      ? cz.headers
      : ["Task ID", "Dimension", "Wave", "Calibration", "Origin", "Title", "Primary Metric", "R_domain"];
    const header = [
      ...baseHeaders,
      ...MODEL_IDS.flatMap((mid) => [
        `${modelName(mid)} ${cz ? cz.t1_metric : "T1 Metric"}`,
        `${modelName(mid)} ${cz ? cz.t1_beat : "T1 Beat Ref"}`,
        `${modelName(mid)} ${cz ? cz.t2_core_beat : "T2 Core Beat Ref"}`,
        `${modelName(mid)} ${cz ? cz.t2_core_planned : "T2 Core Planned"}`,
      ]),
    ];
    const rows = [
      header,
      ...DATA.tasks.map((tk) => {
        const loc = getTaskLocale(tk);
        return [
          tk.task_id,
          tk.dimension,
          tk.wave,
          tk.is_calibration_task ? (cz ? cz.yes : "yes") : (cz ? cz.no : "no"),
          fmtOrigin(tk.source_type),
          loc.title,
          tk.primary_metric,
          tk.public_baselines.R_domain ?? "",
          ...MODEL_IDS.flatMap((mid) => {
            const t1 = getT1Result(tk, mid);
            const t2 = getT2Result(tk, mid);
            return [
              t1.main_success ? (t1.raw_metric ?? "") : formatT1Short(t1).txt,
              t1.beats_reference ? (cz ? cz.yes : "true") : (cz ? cz.no : "false"),
              t2.core.n_beat_ref,
              t2.core.n_planned,
            ];
          }),
        ];
      }),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = zh ? `BruteScience-v0.3-${scoreView}-zh.csv` : `BruteScience-v0.3-${scoreView}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function setTab(next, pushHash = true) {
    if (next === activeTab) return;
    activeTab = next;
    if (pushHash) {
      const h = next === "overview" ? "" : "#" + next;
      if (location.hash !== h) history.replaceState(null, "", location.pathname + location.search + h);
    }
    renderAll({ animateTab: true });
  }

  function setScoreView(next) {
    if (scoreView === next) return;
    scoreView = next;
    $$("#score-toggle button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.scoreView === scoreView)));
    moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), true);
    renderAll({ animateFlip: true, animateBars: true });
    if (dialog.open && !modalClosing && modalState && modalState.type === "task") {
      openTaskModal(modalState.taskId, modalOrigin, modalKind, true, 0);
    }
  }

  function setLang(next) {
    if (next === lang) return;
    if (next === "zh" && !ZH) return;
    lang = next;
    try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch {}
    try {
      const params = new URLSearchParams(location.search);
      if (params.has("lang")) {
        params.set("lang", lang);
        const qs = params.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
      }
    } catch {}

    applyStaticLanguage();
    if (DATA) {
      renderAll();
      if (dialog.open && !modalClosing && modalState) {
        if (modalState.type === "task") {
          openTaskModal(modalState.taskId, modalOrigin, modalKind, true, 0);
        } else if (modalState.type === "method") {
          openMethodologyModal(modalOrigin, true);
        }
      }
    }
    recalibratePills();

    // Gentle 150ms compositor opacity transition without destroying DOM or jumping layout
    const activePanel = $(`#view-${activeTab}`);
    [activePanel, $(".hero .intro-line"), footerEl].forEach((el) => {
      if (!el || el.hidden) return;
      el.animate([{ opacity: 0.62 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
    });
  }

  function stepModal(delta) {
    if (!dialog.open || modalTaskIdx == null) return;
    const nextIdx = modalTaskIdx + delta;
    if (nextIdx < 0 || nextIdx >= filteredTasks.length) return;
    const nextTask = filteredTasks[nextIdx];
    openTaskModal(nextTask.task_id, taskRowMap.get(nextTask.task_id) || null, "card", true, delta);
  }

  /* ---- Events ---- */
  $("#tab-overview").onclick = () => setTab("overview");
  $("#tab-tasks").onclick = () => setTab("tasks");
  $("#tab-charts").onclick = () => setTab("charts");

  $("#score-toggle").onclick = (e) => {
    const btn = e.target.closest("button[data-score-view]");
    if (btn) setScoreView(btn.dataset.scoreView);
  };

  langBtn.onclick = () => setLang(lang === "zh" ? "en" : "zh");

  $("#method").onclick = (e) => openMethodologyModal(e.currentTarget, false);
  $("#download").onclick = downloadCsv;

  $("#overview-board thead").onclick = (e) => {
    const btn = e.target.closest("button[data-ov-sort]");
    if (!btn) return;
    const k = btn.dataset.ovSort;
    const ascKeys = new Set(["model", "limits"]);
    overviewSort.dir = overviewSort.key === k ? -overviewSort.dir : ascKeys.has(k) ? 1 : -1;
    overviewSort.key = k;
    renderOverview({ animateFlip: true });
    const focused = $(`[data-ov-sort="${k}"]`);
    if (focused) focused.focus({ preventScroll: true });
  };

  $("#tasks-board thead").onclick = (e) => {
    const btn = e.target.closest("button[data-tk-sort]");
    if (!btn) return;
    const k = btn.dataset.tkSort;
    const ascKeys = new Set(["task_id", "dimension", "origin", "ref"]);
    tasksSort.dir = tasksSort.key === k ? -tasksSort.dir : ascKeys.has(k) ? 1 : -1;
    tasksSort.key = k;
    renderTasks(true);
    const focused = $(`[data-tk-sort="${k}"]`);
    if (focused) focused.focus({ preventScroll: true });
  };

  $("#tasks-board tbody").onclick = (e) => {
    const tr = e.target.closest("tr.task-row");
    if (tr) openTaskModal(tr.dataset.taskId, tr, "card");
  };

  $("#findings-strip").onclick = (e) => {
    const btn = e.target.closest("[data-open-task]");
    if (btn) openTaskModal(btn.dataset.openTask, btn, "control");
  };

  $("#plots").onclick = (e) => {
    const dimBtn = e.target.closest("button[data-dim-track]");
    if (dimBtn) {
      if (dimChartTrack !== dimBtn.dataset.dimTrack) {
        dimChartTrack = dimBtn.dataset.dimTrack;
        updateCharts(true, true);
      }
      return;
    }
    const taskBtn = e.target.closest("[data-open-task]");
    if (taskBtn) openTaskModal(taskBtn.dataset.openTask, taskBtn, "control");
  };

  $("#tasks-status").onclick = (e) => {
    if (e.target.id === "reset-filters") {
      $("#dim").value = "";
      $("#search").value = "";
      renderAll({ animateFlip: true });
    }
  };

  $("#dim").onchange = () => renderAll({ animateFlip: true });
  $("#search").oninput = () => {
    if (searchRaf) cancelAnimationFrame(searchRaf);
    searchRaf = requestAnimationFrame(() => { searchRaf = 0; renderAll({ animateFlip: true }); });
  };

  prevBtn.onclick = () => stepModal(-1);
  nextBtn.onclick = () => stepModal(1);
  $("#close").onclick = () => closeDialog();
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeDialog(); });
  dialog.onclick = (e) => { if (e.target === dialog) closeDialog(); };

  // Mobile 1:1 swipe-to-dismiss with velocity inheritance
  (() => {
    const head = $(".modal-head");
    let dragging = false, y0 = 0, yPrev = 0, tPrev = 0, vel = 0, dy = 0;
    head.addEventListener("pointerdown", (e) => {
      if (!isMobile.matches || reduced.matches || e.target.closest("button")) return;
      dragging = true;
      y0 = yPrev = e.clientY;
      tPrev = performance.now();
      vel = 0;
      dy = 0;
      stopAnims(dialog);
      dialog.classList.add("dragging");
      try { head.setPointerCapture(e.pointerId); } catch {}
    });
    head.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dt = now - tPrev;
      if (dt >= 4) {
        vel = vel * 0.35 + ((e.clientY - yPrev) / dt) * 0.65;
        yPrev = e.clientY;
        tPrev = now;
      }
      dy = Math.max(0, e.clientY - y0);
      const sc = Math.max(0.82, 1 - dy / 950);
      dialog.style.transform = `translateY(${dy}px) scale(${sc})`;
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      dialog.classList.remove("dragging");
      const tf = dialog.style.transform;
      const v = performance.now() - tPrev < 80 ? vel : 0;
      if (dy > 110 || (dy > 55 && v > 0.55)) {
        closeDialog(Math.max(0.4, v), tf);
      } else {
        dialog.style.transform = "";
        if (dy > 0) dialog.animate([{ transform: tf }, { transform: "translateY(0) scale(1)" }], { duration: L(260), easing: EASE });
      }
    };
    head.addEventListener("pointerup", endDrag);
    head.addEventListener("pointercancel", endDrag);
  })();

  // Static exemption on resize: recompute coordinates with zero animation
  window.addEventListener("resize", () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      recalibratePills();
      syncOverviewScroll();
      syncTasksScroll();
    });
  }, { passive: true });

  window.addEventListener("hashchange", () => {
    const h = location.hash;
    const target = h === "#tasks" ? "tasks" : h === "#charts" ? "charts" : "overview";
    setTab(target, false);
  });

  window.addEventListener("keydown", (e) => {
    if (dialog.open) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDialog();
        return;
      }
      if (modalTaskIdx != null && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          if (e.key === "ArrowLeft") { e.preventDefault(); stepModal(-1); }
          else if (e.key === "ArrowRight") { e.preventDefault(); stepModal(1); }
        }
      }
      return;
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.target;
      if (!(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable))) {
        e.preventDefault();
        if (activeTab !== "tasks") setTab("tasks");
        const inp = $("#search");
        inp.focus();
        inp.select();
      }
      return;
    }
    if (e.key === "Escape" && activeTab === "tasks") {
      const inp = $("#search");
      const sel = $("#dim");
      if (document.activeElement === inp) {
        if (inp.value) { e.preventDefault(); inp.value = ""; renderAll({ animateFlip: true }); }
        else if (sel.value) { e.preventDefault(); sel.value = ""; renderAll({ animateFlip: true }); }
        else inp.blur();
      } else if (inp.value || sel.value) {
        e.preventDefault();
        inp.value = "";
        sel.value = "";
        renderAll({ animateFlip: true });
      }
    }
  });

  /* ---- Instant Static Bootstrap (zero first-paint pill jump) ---- */
  const initHash = location.hash;
  if (initHash === "#tasks") activeTab = "tasks";
  else if (initHash === "#charts") activeTab = "charts";

  recalibratePills();

  const dataReq = fetch("./data/brutescience-v03.json").then((r) => {
    if (!r.ok) throw new Error(r.statusText);
    return r.json();
  });
  const zhReq = fetch("./data/zh.json")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  Promise.all([dataReq, zhReq])
    .then(([json, zhJson]) => {
      DATA = json;
      ZH = zhJson;
      if (lang === "zh" && !ZH) lang = "en";
      applyStaticLanguage();
      renderAll();
      recalibratePills();
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          recalibratePills();
          syncOverviewScroll();
          syncTasksScroll();
        });
      }
    })
    .catch(() => {
      $("#overview-status").hidden = false;
      $("#overview-status").textContent = isZh()
        ? ZH.overview.load_error
        : "Failed to load BruteScience v0.3 data. Please refresh.";
    });
})();
