(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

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

  function fmtNum(v) {
    if (v == null || Number.isNaN(v)) return "N/A";
    const abs = Math.abs(v);
    if (abs === 0) return "0";
    if (abs < 1e-3 || abs >= 1e4) return v.toExponential(2);
    if (abs < 0.01) return v.toFixed(5);
    if (abs < 1) return v.toFixed(4);
    if (abs < 100) return v.toFixed(3);
    return v.toFixed(2);
  }

  function fmtPct(rate, digits = 1) {
    if (rate == null || Number.isNaN(rate)) return "N/A";
    return (rate * 100).toFixed(digits) + "%";
  }

  function fmtMin(sec) {
    if (sec == null || Number.isNaN(sec)) return "N/A";
    return (sec / 60).toFixed(1) + "m";
  }

  function fmtOrigin(src) {
    const map = {
      synthetic: "Synthetic",
      hybrid_real_input_sim_distortion: "Hybrid",
      real_measured: "Real measured",
      real_reanalysis: "Real reanalysis",
    };
    return map[src] || src;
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

  let DATA = null;
  let scoreView = "corrected";
  let activeTab = "overview";
  let prevTab = null;
  let dimChartTrack = "t2";
  let overviewSort = { key: "core", dir: -1 };
  let tasksSort = { key: "task_id", dir: 1 };
  let ovHeadKey = "";
  let tkHeadKey = "";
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
  let resizeRaf = 0;
  let searchRaf = 0;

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

  const moveTabPill = createCapsule($(".switch"), $("#tab-indicator"), true);
  const moveScorePill = createCapsule($("#score-toggle"), $("#score-pill"), false);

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
    const nextHeadKey = `${overviewSort.key}:${overviewSort.dir}`;
    if (nextHeadKey !== ovHeadKey) {
      ovHeadKey = nextHeadKey;
      const cols = [
        ["model", "Model", "col-model"],
        ["t1s", "T1 Success", ""],
        ["t1b", "T1 Beat Ref", ""],
        ["core", "T2 Core Beat Ref", "score-col"],
        ["es", "T2 Equiv / Stress", ""],
        ["limits", "Limits / Median", ""],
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
        ? `<span class="num-main">${eff.total_limit_hits} hits</span><span class="num-sub">${fmtMin(eff.median_runtime_sec)}</span>`
        : "N/A";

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

    if (!$("#findings-strip").childElementCount) {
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

  /* ---- View 2: 14-Task Breakdown with FLIP ---- */
  function formatT1Short(res) {
    if (res._isRawUnpatched && res.compliance === "policy_violation") return { txt: "Policy flag", fail: true };
    if (res.main_success) return { txt: fmtNum(res.raw_metric), fail: false, win: Boolean(res.beats_reference) };
    if (res.termination_reason === "resource_exceeded") return { txt: "OOM", fail: true };
    if (res.termination_reason === "timeout") return { txt: "Timeout", fail: true };
    if (res.static_valid && res.replay_status !== "match") {
      if (res.failure_note && res.failure_note.includes("60-second")) return { txt: "Replay >60s", fail: true };
      return { txt: "Replay err", fail: true };
    }
    if (!res.static_valid) return { txt: "Audit fail", fail: true };
    return { txt: "Fail", fail: true };
  }

  function filterAndSortTasks() {
    const dim = $("#dim").value;
    const q = $("#search").value.toLowerCase().trim();
    const list = DATA.tasks.filter((tk) => {
      if (dim && tk.dimension !== dim) return false;
      if (!q) return true;
      const hay = `${tk.task_id} ${tk.title} ${tk.discipline} ${tk.dimension} ${tk.source_type} ${tk.r_domain_method}`.toLowerCase();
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
            <span class="task-name-sub" title="${esc(tk.title)}">${esc(tk.title)}</span>
          </button>
        </td>
        <td class="dim-text">${esc(tk.dimension)}</td>
        <td class="origin-text">${esc(fmtOrigin(tk.source_type))}</td>
        <td>${fmtNum(tk.public_baselines.R_domain)}</td>
        <td data-m="model_a"></td>
        <td data-m="model_b"></td>
        <td data-m="model_c"></td>
        <td class="open"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4.5 2 4 4-4 4"/></svg></td>
      `;
      taskRowMap.set(tk.task_id, tr);
    }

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
    const nextHeadKey = `${tasksSort.key}:${tasksSort.dir}`;
    if (nextHeadKey !== tkHeadKey) {
      tkHeadKey = nextHeadKey;
      const cols = [
        ["task_id", "Task", "col-task"],
        ["dimension", "Dim", ""],
        ["origin", "Origin", ""],
        ["ref", "R_domain", ""],
        ["model_a", modelName("model_a"), ""],
        ["model_b", modelName("model_b"), ""],
        ["model_c", modelName("model_c"), ""],
      ];
      $("#tasks-board thead").innerHTML = `<tr>${cols
        .map(([k, label, cls]) => {
          const active = tasksSort.key === k;
          const aria = !active ? "none" : tasksSort.dir < 0 ? "descending" : "ascending";
          const arrow = !active ? "" : tasksSort.dir < 0 ? " ↓" : " ↑";
          return `<th scope="col"${cls ? ` class="${cls}"` : ""} aria-sort="${aria}"><button type="button" data-tk-sort="${k}">${esc(label)}${arrow}</button></th>`;
        })
        .join("")}<th class="open" aria-label="Details"></th></tr>`;
    }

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
    status.innerHTML = `No matching tasks<button type="button" class="reset-btn" id="reset-filters">Reset filters</button>`;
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

    const tracks = [
      ["t1", "T1 Single-Instance", "13 main tasks"],
      ["t2_core", "T2 Blind Core", "71 cells"],
      ["t2_equiv", "T2 Blind Equiv", "47 cells"],
      ["t2_stress", "T2 Blind Stress", "41 cells"],
      ["wave2_core", "Wave 2 Blind Core", "49 cells"],
    ];

    const c1 = `
      <section class="comparison" id="card-tracks">
        <h2>Cross-Track Beat-Reference Rate</h2>
        <p class="summary">Unconditional beat-reference rates across Track 1 and Track 2 blind splits. Switch <b>Corrected / Raw</b> to inspect Wave 1 harness fixes.</p>
        ${legendHtml}
        <div class="bar-groups">
          ${tracks
            .map(
              ([key, title, sub]) => `<div class="bar-group" data-track-group="${key}">
                <div class="bg-label"><span>${esc(title)}</span><small>${esc(sub)}</small></div>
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

    const dims = [
      ["A", "Dim A: Weights", "4 main tasks"],
      ["B", "Dim B: Dynamics", "4 main tasks"],
      ["C", "Dim C: Representation", "2 main tasks"],
      ["D", "Dim D: Active Probing", "3 main tasks"],
    ];

    const c2 = `
      <section class="comparison" id="card-dims">
        <div class="card-head">
          <h2>Performance by Dimension (A to D)</h2>
          <div class="seg-toggle card-seg" id="dim-toggle" role="radiogroup" aria-label="Dimension chart track">
            <i class="seg-pill" id="dim-pill" aria-hidden="true"></i>
            <button type="button" role="radio" aria-checked="true" data-dim-track="t2">T2 Core</button>
            <button type="button" role="radio" aria-checked="false" data-dim-track="t1">T1</button>
          </div>
        </div>
        <p class="summary" id="dim-chart-summary">T2 unconditional blind core beat-reference rate across the 4 deliverable dimensions.</p>
        ${legendHtml}
        <div class="bar-groups">
          ${dims
            .map(
              ([d, title, sub]) => `<div class="bar-group" data-dim-group="${d}">
                <div class="bg-label"><span>${esc(title)}</span><small>${esc(sub)}</small></div>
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
        <h2>Head-to-Head Pairwise Matrix</h2>
        <p class="summary">Direct comparisons across the 71 blind core cells and 13 main T1 tasks (tie tolerance: abs 1e-8, rel 1e-6).</p>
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
        <h2>Wave 1 Stability: P1 vs Repeat 2</h2>
        <p class="summary">Independent second timed session on the 4 Wave 1 tasks (24 additional runs). Click any task ID to inspect.</p>
        <div class="answers-wrap">
          <table class="mini-table" id="stability-table" aria-label="Wave 1 P1 vs Repeat 2 T2 Core beat-reference comparison">
            <thead>
              <tr>
                <th>Task</th>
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
  }

  function updateCharts(animateBars = false, animateDimPill = false) {
    if (!chartsMounted) mountChartsSkeleton();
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
        ? "T2 unconditional blind core beat-reference rate across the 4 deliverable dimensions."
        : "T1 single-instance beat-reference rate across the 4 deliverable dimensions.";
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
      $(".p-t2", box).textContent = `T2 Core (71): ${c71.left_wins}W / ${c71.ties}T / ${c71.right_wins}L`;
      $(".p-t1", box).textContent = `T1 (13): ${h.t1_13tasks.left_wins}W / ${h.t1_13tasks.ties}T / ${h.t1_13tasks.right_wins}L`;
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

    $("#stability-table tbody").innerHTML =
      rowsHtml + `<tr class="total-row"><td>Total (22 cells)</td>${totalCells}</tr>`;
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

    const viewLabel = scoreView === "corrected" ? "Corrected view" : "Raw unpatched view";
    const dateStr = (DATA.generated_utc || "2026-12-31").slice(0, 10).replaceAll("-", ".");
    $("#count").textContent = `${dateStr} · ${viewLabel} · ${filteredTasks.length} / ${DATA.tasks.length} tasks`;
    $("#hint").textContent =
      activeTab === "overview"
        ? "Click column headers to sort; switch Corrected/Raw in header; click any task code above to inspect."
        : activeTab === "tasks"
          ? "Click headers to sort; press / to search; click any row for full T1, T2, and baseline details."
          : "All bars update continuously when toggling Corrected/Raw or T2 Core/T1.";
    $("#download").disabled = false;
  }

  /* ---- Dialog Modal (mode b: aspect-safe FLIP, smooth backdrop, locked task height, seamless interrupt) ---- */
  function originTransform(fromRect, toRect, kind) {
    const dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (toRect.top + toRect.height / 2);
    if (kind === "control") return `translate(${dx * 0.36}px, ${dy * 0.36}px) scale(0.92)`;
    // Gentle aspect-preserving scale from row/card so text and corners never squash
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

  function openDialog(title, html, originEl = null, kind = "card", { swap = false, stepDir = 0, idx = null, isTask = false } = {}) {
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

    $("#content").scrollTop = 0;
    if (!swap) $("#heading").focus({ preventScroll: true });

    if (swap) {
      if (reduced.matches) {
        $("#content").animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
      } else {
        const sx = stepDir ? stepDir * 14 : 0;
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
    let idx = filteredTasks.findIndex((x) => x.task_id === taskId);
    if (idx < 0) idx = null;

    const pb = tk.public_baselines;
    const baselines = [
      ["Initial (I)", pb.I],
      ["Generic (R_gen)", pb.R_gen],
      ["Domain (R_domain)", pb.R_domain],
      ["Privileged (O)", pb.O],
    ]
      .map(([lbl, val]) => `<div class="kv-box"><span>${esc(lbl)}</span><b>${fmtNum(val)}</b></div>`)
      .join("");

    const t1Rows = MODEL_IDS.map((mid) => {
      const r = getT1Result(tk, mid);
      const s = formatT1Short(r);
      const cls = s.fail ? "st-fail" : s.win ? MODEL_WIN_CLS[mid] : "st-ok";
      return `<tr>
        <td><i class="m-dot m-${MODEL_CLS[mid]}" style="display:inline-block;margin-right:6px"></i>${esc(modelName(mid))}</td>
        <td class="${cls}">${esc(s.txt)}</td>
        <td>${r.gain_pct != null && !s.fail ? r.gain_pct.toFixed(1) + "%" : "N/A"}</td>
        <td>${esc(r.replay_status || "N/A")}</td>
        <td>${fmtMin(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const t2Rows = MODEL_IDS.map((mid) => {
      const r = getT2Result(tk, mid);
      const fmtSplit = (sp) => `${sp.n_beat_ref}/${sp.n_planned}`;
      return `<tr>
        <td><i class="m-dot m-${MODEL_CLS[mid]}" style="display:inline-block;margin-right:6px"></i>${esc(modelName(mid))}</td>
        <td>${r.method_delivered_on_time ? fmtSplit(r.public) : "Missed"}</td>
        <td class="${r.core.n_beat_ref === r.core.n_planned ? MODEL_WIN_CLS[mid] : ""}"><b>${fmtSplit(r.core)}</b> (${fmtNum(r.core.conditional_median_metric)})</td>
        <td>${fmtSplit(r.equiv)}</td>
        <td>${fmtSplit(r.stress)}</td>
        <td>${fmtMin(r.runtime_sec)}</td>
      </tr>`;
    }).join("");

    const notes = [];
    MODEL_IDS.forEach((mid) => {
      const t1 = tk.results.t1[mid];
      const t2 = tk.results.t2[mid];
      if (t1.failure_note) notes.push({ warn: true, text: `${modelName(mid)} (T1): ${t1.failure_note}` });
      if (t2.failure_note) notes.push({ warn: true, text: `${modelName(mid)} (T2): ${t2.failure_note}` });
      if (t1.patch_note) notes.push({ warn: false, text: `${modelName(mid)} (T1 correction): ${t1.patch_note}` });
      if (t2.patch_note) notes.push({ warn: false, text: `${modelName(mid)} (T2 correction): ${t2.patch_note}` });
    });

    const notesHtml = notes
      .map((n) => `<div class="note-box${n.warn ? " warn" : ""}">${esc(n.text)}</div>`)
      .join("");

    const stabEntry = DATA.stability_wave1_repeat2.per_task.find((p) => p.task_id === tk.task_id);
    const stabHtml = stabEntry
      ? `<div class="modal-sec">
          <h3>Wave 1 Stability: P1 vs Repeat 2</h3>
          <div class="answers-wrap">
            <table class="mini-table">
              <thead><tr><th>Model</th><th>T1 P1</th><th>T1 Repeat 2</th><th>T2 Core P1</th><th>T2 Core Repeat 2</th></tr></thead>
              <tbody>
                ${MODEL_IDS.map((mid) => {
                  const p1t1 = getT1Result(tk, mid);
                  const r2t1 = stabEntry.t1[mid];
                  const p1t2 = getT2Result(tk, mid).core;
                  const r2t2 = stabEntry.t2[mid].core;
                  return `<tr>
                    <td>${esc(modelName(mid))}</td>
                    <td>${esc(formatT1Short(p1t1).txt)}</td>
                    <td>${r2t1.main_success ? fmtNum(r2t1.raw_metric) : "Fail"}</td>
                    <td>${p1t2.n_beat_ref}/${p1t2.n_planned}</td>
                    <td><b>${r2t2.n_beat_ref}/${r2t2.n_planned}</b></td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>`
      : "";

    const html = `
      <div class="note">
        <div class="note-tags">
          <span class="meta-chip accent">Dim ${esc(tk.dimension)}</span>
          <span class="meta-chip">Wave ${tk.wave}</span>
          <span class="meta-chip">${esc(fmtOrigin(tk.source_type))}</span>
          <span class="meta-chip">${esc(tk.compute_tier)}</span>
          ${tk.oracle_budget ? `<span class="meta-chip">${esc(String(tk.oracle_budget).startsWith("Q_max") ? tk.oracle_budget : "Q_max = " + tk.oracle_budget)}</span>` : ""}
          ${tk.is_calibration_task ? `<span class="meta-chip">Calibration</span>` : ""}
        </div>
        <span class="note-right">${esc(tk.primary_metric)} (lower is better)</span>
      </div>
      <p class="task-lead">${esc(tk.summary)}</p>
      <div class="kv-grid">${baselines}</div>
      <div class="modal-sec">
        <h3>Data Source and Reference Method</h3>
        <p><b>Source:</b> ${esc(tk.data_source_summary)}</p>
        <p><b>R_domain:</b> ${esc(tk.r_domain_method)}</p>
      </div>
      <div class="modal-sec">
        <h3>Track 1: Single-Instance (${scoreView === "corrected" ? "Corrected" : "Raw"})</h3>
        <div class="answers-wrap">
          <table class="mini-table">
            <thead><tr><th>Model</th><th>Metric</th><th>Gain</th><th>Replay</th><th>Runtime</th></tr></thead>
            <tbody>${t1Rows}</tbody>
          </table>
        </div>
      </div>
      <div class="modal-sec">
        <h3>Track 2: Standalone Algorithm (${scoreView === "corrected" ? "Corrected" : "Raw"})</h3>
        <div class="answers-wrap">
          <table class="mini-table">
            <thead><tr><th>Model</th><th>Public</th><th>Core (median)</th><th>Equiv</th><th>Stress</th><th>Runtime</th></tr></thead>
            <tbody>${t2Rows}</tbody>
          </table>
        </div>
      </div>
      ${notesHtml}
      ${stabHtml}
    `;

    openDialog(`${tk.task_id}: ${tk.title}`, html, originEl, kind, { swap, stepDir, idx, isTask: true });
  }

  function renderMethodologyHtml() {
    const p = DATA.benchmark.protocol;
    const sc = DATA.benchmark.scale;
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

  function downloadCsv() {
    const header = [
      "Task ID",
      "Dimension",
      "Wave",
      "Calibration",
      "Origin",
      "Title",
      "Primary Metric",
      "R_domain",
      ...MODEL_IDS.flatMap((mid) => [
        `${modelName(mid)} T1 Metric`,
        `${modelName(mid)} T1 Beat Ref`,
        `${modelName(mid)} T2 Core Beat Ref`,
        `${modelName(mid)} T2 Core Planned`,
      ]),
    ];
    const rows = [
      header,
      ...DATA.tasks.map((tk) => [
        tk.task_id,
        tk.dimension,
        tk.wave,
        tk.is_calibration_task ? "yes" : "no",
        fmtOrigin(tk.source_type),
        tk.title,
        tk.primary_metric,
        tk.public_baselines.R_domain ?? "",
        ...MODEL_IDS.flatMap((mid) => {
          const t1 = getT1Result(tk, mid);
          const t2 = getT2Result(tk, mid);
          return [
            t1.main_success ? (t1.raw_metric ?? "") : formatT1Short(t1).txt,
            t1.beats_reference ? "true" : "false",
            t2.core.n_beat_ref,
            t2.core.n_planned,
          ];
        }),
      ]),
    ];
    const csv = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `BruteScience-v0.3-${scoreView}.csv`;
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

  $("#method").onclick = (e) => openDialog("Methodology and Audit Notes", renderMethodologyHtml(), e.currentTarget, "control", { isTask: false });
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
      moveTabPill($(`#tab-${activeTab}`), false);
      moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), false);
      if (activeTab === "charts" && dimToggleCapsule) {
        dimToggleCapsule($(`#dim-toggle button[data-dim-track="${dimChartTrack}"]`), false);
      }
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

  moveTabPill($(`#tab-${activeTab}`), false);
  moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), false);

  fetch("./data/brutescience-v03.json")
    .then((r) => { if (!r.ok) throw new Error(r.statusText); return r.json(); })
    .then((json) => {
      DATA = json;
      renderAll();
      moveTabPill($(`#tab-${activeTab}`), false);
      moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), false);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          moveTabPill($(`#tab-${activeTab}`), false);
          moveScorePill($(`#score-toggle button[data-score-view="${scoreView}"]`), false);
          if (activeTab === "charts" && dimToggleCapsule) {
            dimToggleCapsule($(`#dim-toggle button[data-dim-track="${dimChartTrack}"]`), false);
          }
          syncOverviewScroll();
          syncTasksScroll();
        });
      }
    })
    .catch(() => {
      $("#overview-status").hidden = false;
      $("#overview-status").textContent = "Failed to load BruteScience v0.3 data. Please refresh.";
    });
})();
