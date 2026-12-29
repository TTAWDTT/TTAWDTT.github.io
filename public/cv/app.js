'use strict';

const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const bound = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = a => {
  let d = (a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const NAMES = ['会议区', '屏幕侧', '桌面', '窗边', '休息区', '隔架', '回望', '全景'];
const VIEW_SUFFIX = ['gt', 'e', 'pred', 'proj'];
const VIEW_LABELS = ['实拍', '原点色', '', '投影纹理'];
const BOUNDS_MIN = [0.22, 0.26, 0.55];
const BOUNDS_MAX = [3.54, 8.01, 2.64];
const MOVE_SPEED = 1.92; // meters/sec

const c = $('scene');
const gl = c.getContext('webgl2', {
  alpha: false,
  antialias: false,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance'
});

let meta = null;
let list = [];
let idx = 0;
let eye = [0.66, 0.89, 1.49];
let yaw = 0;
let pitch = 0;
let fov = 82;
let roll = 0;
let testAt = -1;

let worker = null;
let program = null;
let tex = null;
let orderBuf = null;
let locs = null;

let sceneLoaded = false;
let ready = false;
let fail = false;
let checkedFirstDraw = false;
let contextLost = false;
let busy = false;
let queuedCam = null;
let pendingFrame = null;
let lastStatus = '';

let auto = false;
let autoT0 = 0;
let autoPausedAt = 0;
let glide = null;
let rafId = 0;
let lastMoveTs = 0;
let hudHidden = false;

const heldKeys = new Set();
const pointers = new Map();
let pinchDist = 0;
let cur = 0;
let leftIndex = 3;
const prefetched = new Set();

function compareUrl(key, j) {
  return 'compare/' + key + '_' + VIEW_SUFFIX[j] + '.jpg';
}

function axes(y, p) {
  const cx = Math.cos(y), cy = Math.sin(y), sp = Math.sin(p), cp = Math.cos(p);
  return { fw: [cx * cp, cy * cp, sp], rt: [cy, -cx, 0], up: [-cx * sp, -cy * sp, cp] };
}

function presetTarget(i) {
  const [e, t, f] = meta.poses[i];
  const v = unit(sub(t, e));
  return { eye: e.slice(), yaw: Math.atan2(v[1], v[0]), pitch: Math.asin(bound(v[2], -1, 1)), fov: f, roll: 0 };
}

function setStillFallback(url) {
  if (fail || !ready) $('still').src = url;
}

function choose(i, instant = false) {
  if (!meta) return;
  testAt = -1;
  idx = (i + 8) % 8;
  const target = presetTarget(idx);
  $('name').textContent = NAMES[idx];
  setStillFallback('stills/' + idx + '.jpg');
  all('#strip button').forEach((b, j) => {
    b.classList.toggle('on', j === idx);
    b.setAttribute('aria-pressed', String(j === idx));
  });
  const stripBtn = $('strip').children[idx];
  if (stripBtn) stripBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  if (instant || !ready || reducedMotion()) {
    glide = null;
    eye = target.eye;
    yaw = target.yaw;
    pitch = target.pitch;
    fov = target.fov;
    roll = 0;
    autoT0 = performance.now();
    requestSort();
  } else {
    glide = {
      t0: performance.now(),
      dur: 380,
      from: { eye: eye.slice(), yaw, pitch, fov, roll },
      to: target
    };
    ensureLoop();
  }
}

function dismissStillOverlay() {
  const still = $('still');
  const loader = $('loader');
  if (reducedMotion()) {
    still.hidden = true;
    loader.hidden = true;
    return;
  }
  still.classList.add('fade-out');
  loader.classList.add('fade-out');
  setTimeout(() => {
    if (!fail && ready) {
      still.hidden = true;
      loader.hidden = true;
    }
  }, 300);
}

function fallback(reason) {
  if (fail) return;
  fail = true;
  stopAuto();
  glide = null;
  heldKeys.clear();
  if (worker) {
    worker.terminate();
    worker = null;
  }
  c.hidden = true;
  const still = $('still');
  still.classList.remove('fade-out');
  still.classList.add('fallback-still');
  still.hidden = false;
  still.src = testAt >= 0 && list[testAt] ? compareUrl(list[testAt].key, 2) : 'stills/' + idx + '.jpg';
  $('loader').hidden = true;
  $('status').textContent = '静态预览 · 需要 WebGL 2';
  for (const id of ['minus', 'plus', 'play']) $(id).disabled = true;
  console.warn('[cv] fallback:', String(reason));
}

function compileWebGL() {
  if (!gl) throw new Error('WebGL2 unavailable');
  const vs = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
layout(location=0) in uint idx;
uniform usampler2D scene;
uniform vec3 eye, fw, rt, up;
uniform vec2 halfWH;
uniform float focal;
out vec2 delta;
flat out vec4 color;

void main() {
  int tx = int(idx & 511u) * 2;
  int ty = int(idx >> 9u);
  uvec4 t0 = texelFetch(scene, ivec2(tx, ty), 0);

  vec3 pos = vec3(
    float(t0.x & 0xffffu) / 13107.0 - 0.5,
    float(t0.x >> 16u)    / 6553.5  - 0.5,
    float(t0.y & 0xffffu) / 13107.0 - 0.5
  );
  vec3 p = pos - eye;
  float z = dot(p, fw);
  float f = focal / z;
  vec2 pix = vec2(dot(p, rt), dot(p, up)) * f;
  if (z <= 0.18 || any(greaterThan(abs(pix), halfWH + vec2(100.0)))) {
    gl_Position = vec4(3.0, 3.0, 2.0, 1.0);
    return;
  }

  float alpha = float((t0.y >> 16u) & 0xffu) / 255.0;
  vec4 q = normalize(vec4(
    float(t0.z & 0xffu),
    float((t0.z >> 8u) & 0xffu),
    float((t0.z >> 16u) & 0xffu),
    float(t0.z >> 24u)
  ) - 128.0);
  vec3 s = exp(vec3(
    float(t0.w & 0xffu),
    float((t0.w >> 8u) & 0xffu),
    float((t0.w >> 16u) & 0xffu)
  ) / 54.0 - 7.0);

  vec3 t = q.yzw;
  float w = q.x;
  mat3 R = mat3(
    1.0 - 2.0 * (t.y * t.y + t.z * t.z), 2.0 * (t.x * t.y + w * t.z),         2.0 * (t.x * t.z - w * t.y),
    2.0 * (t.x * t.y - w * t.z),         1.0 - 2.0 * (t.x * t.x + t.z * t.z), 2.0 * (t.y * t.z + w * t.x),
    2.0 * (t.x * t.z + w * t.y),         2.0 * (t.y * t.z - w * t.x),         1.0 - 2.0 * (t.x * t.x + t.y * t.y)
  );
  vec3 a = (((rt - pix.x / focal * fw) * f) * R) * s;
  vec3 b = (((up - pix.y / focal * fw) * f) * R) * s;
  float xx = dot(a, a) + 0.25;
  float xy = dot(a, b);
  float yy = dot(b, b) + 0.25;
  float l = sqrt(xx);
  float m = xy / l;
  vec2 corner = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  delta = corner * 3.27;
  vec2 off = vec2(l * delta.x, m * delta.x + sqrt(max(0.001, yy - m * m)) * delta.y);
  gl_Position = vec4((pix + off) / halfWH, 0.0, 1.0);

  uvec4 t1 = texelFetch(scene, ivec2(tx + 1, ty), 0);
  vec3 dc = vec3(
    float(t1.x & 0xffu),
    float((t1.x >> 8u) & 0xffu),
    float((t1.x >> 16u) & 0xffu)
  ) / 190.0 - 0.15;
  vec3 shR = (vec3(float(t1.x >> 24u), float(t1.y & 0xffu), float((t1.y >> 8u) & 0xffu)) - 128.0) / 350.0;
  vec3 shG = (vec3(float((t1.y >> 16u) & 0xffu), float(t1.y >> 24u), float(t1.z & 0xffu)) - 128.0) / 350.0;
  vec3 shB = (vec3(float((t1.z >> 8u) & 0xffu), float((t1.z >> 16u) & 0xffu), float(t1.z >> 24u)) - 128.0) / 350.0;
  vec3 dir = normalize(p);
  color = vec4(clamp(dc + vec3(dot(shR, dir), dot(shG, dir), dot(shB, dir)), 0.0, 1.0), alpha);
}`;

  const fs = `#version 300 es
precision highp float;
in vec2 delta;
flat in vec4 color;
out vec4 frag;
void main() {
  float a = color.a * exp(-0.5 * dot(delta, delta));
  if (a < 0.00392) discard;
  frag = vec4(color.rgb * a, a);
}`;

  program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile error');
    }
    gl.attachShader(program, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Program link error');
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);

  locs = {
    scene: gl.getUniformLocation(program, 'scene'),
    eye: gl.getUniformLocation(program, 'eye'),
    fw: gl.getUniformLocation(program, 'fw'),
    rt: gl.getUniformLocation(program, 'rt'),
    up: gl.getUniformLocation(program, 'up'),
    halfWH: gl.getUniformLocation(program, 'halfWH'),
    focal: gl.getUniformLocation(program, 'focal')
  };
  gl.uniform1i(locs.scene, 0);

  tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  orderBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, orderBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 4, 0);
  gl.vertexAttribDivisor(0, 1);
}

function uploadSceneTexture(texData, rows, count) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 1024, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, texData);

  gl.bindBuffer(gl.ARRAY_BUFFER, orderBuf);
  gl.bufferData(gl.ARRAY_BUFFER, count * 4, gl.STREAM_DRAW);

  const err = gl.getError();
  if (err !== gl.NO_ERROR) throw new Error('WebGL upload error ' + err);

  $('counter').textContent = count.toLocaleString('en-US') + ' GAUSSIANS';
  sceneLoaded = true;
  checkedFirstDraw = false;
  requestSort();
}

function buildCam(dx = 0, angle = 0) {
  const ax = axes(yaw + angle, pitch);
  if (roll) {
    const r = ax.rt, u = ax.up;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    ax.rt = [r[0] * cr + u[0] * sr, r[1] * cr + u[1] * sr, r[2] * cr + u[2] * sr];
    ax.up = [u[0] * cr - r[0] * sr, u[1] * cr - r[1] * sr, u[2] * cr - r[2] * sr];
  }
  const w = c.width || 1;
  const h = c.height || 1;
  const test = testAt >= 0;
  const focal = (test ? Math.min(w, h * 4 / 3) : Math.max(w, h * 1.18)) / 2 / Math.tan(fov * Math.PI / 360);
  return {
    eye: dx ? add(eye, ax.rt, dx) : eye.slice(),
    fw: ax.fw,
    rt: ax.rt,
    up: ax.up,
    fov,
    test,
    focal,
    limX: (w * 0.5 + 104) / focal,
    limY: (h * 0.5 + 104) / focal
  };
}

function requestSort(dx = 0, angle = 0) {
  if (!worker || !sceneLoaded || fail || contextLost || $('room').hidden || document.hidden || c.width === 0 || c.height === 0) return;
  const cam = buildCam(dx, angle);
  if (busy) {
    queuedCam = cam;
  } else {
    queuedCam = null;
    busy = true;
    worker.postMessage({ type: 'sort', cam });
  }
}

function renderFrame(frame) {
  if (fail || contextLost || !sceneLoaded || $('room').hidden) {
    if (worker && frame.ids) worker.postMessage({ type: 'recycle', buffer: frame.ids.buffer }, [frame.ids.buffer]);
    return;
  }
  const { ids, count, cam } = frame;
  gl.bindBuffer(gl.ARRAY_BUFFER, orderBuf);
  if (count > 0) {
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ids.subarray(0, count));
  }
  // Return buffer to worker immediately after synchronous bufferSubData copy
  if (worker) worker.postMessage({ type: 'recycle', buffer: ids.buffer }, [ids.buffer]);

  gl.viewport(0, 0, c.width, c.height);
  gl.clearColor(0.026, 0.033, 0.04, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform3fv(locs.eye, cam.eye);
  gl.uniform3fv(locs.fw, cam.fw);
  gl.uniform3fv(locs.rt, cam.rt);
  gl.uniform3fv(locs.up, cam.up);
  gl.uniform2f(locs.halfWH, c.width * 0.5, c.height * 0.5);
  gl.uniform1f(locs.focal, cam.focal);
  if (count > 0) {
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  if (!checkedFirstDraw) {
    checkedFirstDraw = true;
    const err = gl.getError();
    if (err !== gl.NO_ERROR) {
      fallback('graphics error ' + err);
      return;
    }
  }

  const nextStatus = (testAt < 0 ? '0' + (idx + 1) + '  /  08' : list[testAt].key) + '    ·    3DGS    ' + Math.round(cam.fov) + '°';
  if (nextStatus !== lastStatus) {
    lastStatus = nextStatus;
    $('status').textContent = nextStatus;
  }

  if (!ready) {
    ready = true;
    dismissStillOverlay();
  }
}

function ensureLoop() {
  if (!rafId && !document.hidden) {
    rafId = requestAnimationFrame(loop);
  }
}

function loop(now) {
  rafId = 0;

  if (pendingFrame) {
    const frame = pendingFrame;
    pendingFrame = null;
    renderFrame(frame);
  }

  let needNext = false;

  if (!fail && !contextLost && !$('room').hidden && !document.hidden) {
    if (glide) {
      const p = bound((now - glide.t0) / glide.dur, 0, 1);
      const u = 1 - Math.pow(1 - p, 3);
      const f = glide.from, t = glide.to;
      eye = [
        f.eye[0] + (t.eye[0] - f.eye[0]) * u,
        f.eye[1] + (t.eye[1] - f.eye[1]) * u,
        f.eye[2] + (t.eye[2] - f.eye[2]) * u
      ];
      yaw = f.yaw + wrapAngle(t.yaw - f.yaw) * u;
      pitch = f.pitch + (t.pitch - f.pitch) * u;
      fov = f.fov + (t.fov - f.fov) * u;
      roll = f.roll + wrapAngle(t.roll - f.roll) * u;
      if (p >= 1) {
        glide = null;
        autoT0 = now;
      } else {
        needNext = true;
      }
      requestSort();
    } else if (heldKeys.size > 0) {
      const dt = lastMoveTs ? Math.min(0.05, (now - lastMoveTs) / 1000) : 0.016;
      lastMoveTs = now;
      const a = axes(yaw, 0);
      let mx = 0, my = 0, mz = 0;
      if (heldKeys.has('w')) { mx += a.fw[0]; my += a.fw[1]; }
      if (heldKeys.has('s')) { mx -= a.fw[0]; my -= a.fw[1]; }
      if (heldKeys.has('d')) { mx += a.rt[0]; my += a.rt[1]; }
      if (heldKeys.has('a')) { mx -= a.rt[0]; my -= a.rt[1]; }
      if (heldKeys.has('e')) mz += 1;
      if (heldKeys.has('q')) mz -= 1;
      const ml = Math.hypot(mx, my, mz);
      if (ml > 0) {
        const step = MOVE_SPEED * dt / ml;
        eye = [
          bound(eye[0] + mx * step, BOUNDS_MIN[0], BOUNDS_MAX[0]),
          bound(eye[1] + my * step, BOUNDS_MIN[1], BOUNDS_MAX[1]),
          bound(eye[2] + mz * step, BOUNDS_MIN[2], BOUNDS_MAX[2])
        ];
        requestSort();
      }
      needNext = true;
    } else {
      lastMoveTs = 0;
    }

    if (auto && !glide) {
      const v = (now - autoT0) / 6800;
      if (v >= 1) {
        choose(idx + 1, false);
      } else {
        const s = Math.sin(Math.PI * 2 * v) * 0.5;
        requestSort(s * 0.29, s * 0.16);
      }
      needNext = true;
    }
  } else {
    lastMoveTs = 0;
  }

  if (queuedCam && !busy && worker && sceneLoaded && !fail && !contextLost && !document.hidden) {
    const next = queuedCam;
    queuedCam = null;
    busy = true;
    worker.postMessage({ type: 'sort', cam: next });
  }

  if (needNext || pendingFrame) ensureLoop();
}

function startWorker() {
  if (worker) worker.terminate();
  worker = new Worker('worker.js');
  worker.onerror = e => fallback(e.message || 'worker error');
  worker.onmessage = ev => {
    const msg = ev.data;
    if (msg.type === 'progress') {
      const mbLoaded = (msg.loaded / 1048576).toFixed(1);
      const mbTotal = msg.total ? (msg.total / 1048576).toFixed(1) : '13.2';
      if (msg.stage === 'unpack') {
        const totalStr = meta && meta.gaussians ? meta.gaussians.toLocaleString('en-US') : '648,311';
        $('loader-msg').textContent = '正在构建 GPU 点云纹理…';
        $('loader-pct').textContent = totalStr + ' 高斯 · 19.8 MiB RGBA32UI';
        $('loader-bar').style.width = '96%';
      } else {
        const pct = msg.total ? bound(Math.round((msg.loaded / msg.total) * 90), 6, 90) : 45;
        $('loader-pct').textContent = mbLoaded + ' / ' + mbTotal + ' MiB';
        $('loader-bar').style.width = pct + '%';
      }
    } else if (msg.type === 'loaded') {
      try {
        $('loader-bar').style.width = '100%';
        uploadSceneTexture(msg.texData, msg.rows, msg.count);
      } catch (err) {
        fallback(err);
      }
    } else if (msg.type === 'sorted') {
      busy = false;
      if (pendingFrame && worker) {
        worker.postMessage({ type: 'recycle', buffer: pendingFrame.ids.buffer }, [pendingFrame.ids.buffer]);
      }
      pendingFrame = msg;
      ensureLoop();
    } else if (msg.type === 'error') {
      fallback(msg.message);
    }
  };
  worker.postMessage({ type: 'load', url: 'scene.gsz', expectedBytes: meta.sceneBytes });
}

function resize() {
  if ($('room').hidden) return;
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(1.75, devicePixelRatio || 1, 2060 / w);
  const nw = Math.max(1, Math.round(w * ratio));
  const nh = Math.max(1, Math.round(h * ratio));
  if (c.width !== nw || c.height !== nh) {
    c.width = nw;
    c.height = nh;
  }
  requestSort();
}

function stopAuto() {
  auto = false;
  $('play').textContent = '自动漫游';
  $('play').classList.remove('on');
  $('play').setAttribute('aria-pressed', 'false');
}

function toggleAuto() {
  if (fail || $('play').disabled) return;
  if (auto) {
    stopAuto();
  } else {
    glide = null;
    auto = true;
    autoT0 = performance.now();
    $('play').textContent = '暂停';
    $('play').classList.add('on');
    $('play').setAttribute('aria-pressed', 'true');
    ensureLoop();
  }
}

function setHudHidden(hide) {
  hudHidden = hide;
  $('room').classList.toggle('hud-hidden', hide);
  $('hud').classList.toggle('on', hide);
  $('hud').setAttribute('aria-pressed', String(hide));
  $('hud').textContent = hide ? '显示界面' : '隐藏界面';
  $('hudRestore').hidden = !hide;
  requestAnimationFrame(resize);
}

function zoom(delta) {
  stopAuto();
  glide = null;
  fov = bound(fov + delta, 36, 112);
  requestSort();
}

function page(toRoom) {
  stopAuto();
  glide = null;
  heldKeys.clear();
  $('room').hidden = !toRoom;
  $('check').hidden = toRoom;
  $('toRoom').classList.toggle('on', toRoom);
  $('toRoom').setAttribute('aria-pressed', String(toRoom));
  $('toCheck').classList.toggle('on', !toRoom);
  $('toCheck').setAttribute('aria-pressed', String(!toRoom));
  if (toRoom) {
    resize();
  } else if (list.length) {
    show(cur);
  }
}

function jump(j) {
  if (!list[j]) return;
  stopAuto();
  glide = null;
  testAt = j;
  const m = list[j].pose;
  const col = k => [m[0][k], m[1][k], m[2][k]];
  const v = unit(col(2));
  const r = unit(col(0));
  eye = col(3);
  yaw = Math.atan2(v[1], v[0]);
  pitch = Math.asin(bound(v[2], -1, 1));
  fov = 101;
  const zero = axes(yaw, pitch);
  const dot = a => a[0] * r[0] + a[1] * r[1] + a[2] * r[2];
  roll = Math.atan2(dot(zero.up), dot(zero.rt));
  $('name').textContent = '留出机位';
  setStillFallback(compareUrl(list[j].key, 2));
  all('#strip button').forEach(b => {
    b.classList.remove('on');
    b.setAttribute('aria-pressed', 'false');
  });
  page(true);
}

function split(val) {
  const v = bound(Math.round(val), 0, 100);
  $('seek').value = v;
  $('left').style.clipPath = 'inset(0 ' + (100 - v) + '% 0 0)';
  $('bar').style.left = v + '%';
  $('bar').hidden = v === 0 || v === 100;
  $('lhs').hidden = v === 0;
  $('rhs').hidden = v === 100;
  const setOn = (id, on) => {
    $(id).classList.toggle('on', on);
    $(id).setAttribute('aria-pressed', String(on));
  };
  setOn('showLeft', v === 100);
  setOn('both', v > 0 && v < 100);
  setOn('showRight', v === 0);
}

function prefetchCompare(index) {
  if (!list.length) return;
  const item = list[(index + list.length) % list.length];
  for (const j of [leftIndex, 2]) {
    const url = compareUrl(item.key, j);
    if (!prefetched.has(url)) {
      prefetched.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
    }
  }
}

function show(j) {
  if (!list.length) return;
  cur = (j + list.length) % list.length;
  const r = list[cur];
  $('which').value = String(cur);
  $('left').src = compareUrl(r.key, leftIndex);
  $('right').src = compareUrl(r.key, 2);
  $('lhs').textContent = VIEW_LABELS[leftIndex];
  all('[data-j]').forEach(b => {
    const on = Number(b.dataset.j) === leftIndex;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  $('stats').innerHTML =
    '<tr><th>当前视角</th><th>MAE ↓</th><th>SSIM ↑</th></tr>' +
    [['E', '原点色'], ['projected', '投影纹理'], ['GS', '3DGS']]
      .map(([k, label]) => '<tr><td>' + label + '</td><td>' + r[k + '_mae'].toFixed(2) + '</td><td>' + r[k + '_ssim'].toFixed(3) + '</td></tr>')
      .join('');
  split(50);
  prefetchCompare(cur + 1);
  prefetchCompare(cur - 1);
}

// Wire preset strip
all('#strip button').forEach(b => {
  b.onclick = () => { stopAuto(); choose(Number(b.dataset.i)); };
});

// Wire room toolbar
$('play').onclick = toggleAuto;
$('plus').onclick = () => zoom(-6);
$('minus').onclick = () => zoom(6);
$('reset').onclick = () => { stopAuto(); testAt >= 0 ? jump(testAt) : choose(idx); };
$('hud').onclick = () => setHudHidden(!hudHidden);
$('hudRestore').onclick = () => setHudHidden(false);
$('big').onclick = () => {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    document.documentElement.requestFullscreen().catch(() => {});
  }
};
document.addEventListener('fullscreenchange', () => {
  $('big').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
  resize();
});

// Multi-touch pointer orbit + pinch-to-zoom
c.addEventListener('pointerdown', e => {
  stopAuto();
  glide = null;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { c.setPointerCapture(e.pointerId); } catch {}
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});

c.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    yaw -= (e.clientX - prev.x) * 0.003;
    pitch = bound(pitch + (e.clientY - prev.y) * 0.003, -1.49, 1.49);
    requestSort();
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0 && dist > 0) {
      fov = bound(fov - (dist - pinchDist) * 0.14, 36, 112);
      requestSort();
    }
    pinchDist = dist;
  }
});

function releasePointer(e) {
  pointers.delete(e.pointerId);
  pinchDist = 0;
}
c.addEventListener('pointerup', releasePointer);
c.addEventListener('pointercancel', releasePointer);
c.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY * 0.042); }, { passive: false });

// Help dialog with backdrop click to close
const helpDlg = $('help');
$('about').onclick = () => helpDlg.showModal();
$('close').onclick = () => helpDlg.close();
helpDlg.addEventListener('click', e => {
  if (e.target === helpDlg) helpDlg.close();
});

// Top view switches
$('toRoom').onclick = () => page(true);
$('toCheck').onclick = () => page(false);

// Comparison controls
$('jump').onclick = () => jump(cur);
$('which').onchange = () => show(Number($('which').value));
$('prev').onclick = () => show(cur - 1);
$('next').onclick = () => show(cur + 1);
$('seek').oninput = e => split(Number(e.target.value));
$('wipe').ondblclick = () => split(50);
$('showLeft').onclick = () => split(100);
$('both').onclick = () => split(50);
$('showRight').onclick = () => split(0);
all('[data-j]').forEach(b => {
  b.onclick = () => { leftIndex = Number(b.dataset.j); show(cur); };
});
all('[data-key]').forEach(b => {
  b.onclick = () => {
    const target = list.findIndex(r => r.key === b.dataset.key);
    if (target >= 0) show(target);
  };
});
$('worst').onclick = () => {
  if (!list.length) return;
  const worstIdx = list.reduce((a, r, i) => (r.GS_ssim - r.projected_ssim < list[a].GS_ssim - list[a].projected_ssim ? i : a), 0);
  show(worstIdx);
};

// Keyboard controls (continuous WASD/QE via heldKeys Set + Space + H + 1-8 + Arrows + R)
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);

window.addEventListener('keydown', e => {
  if (helpDlg.open || e.ctrlKey || e.altKey || e.metaKey) return;
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  const k = e.key.toLowerCase();
  if ($('room').hidden) {
    if (k === 'arrowleft') { e.preventDefault(); show(cur - 1); }
    else if (k === 'arrowright') { e.preventDefault(); show(cur + 1); }
    return;
  }

  if (k === ' ' || e.code === 'Space') {
    if ((tag === 'BUTTON' || tag === 'A') && e.target.matches(':focus-visible')) return;
    e.preventDefault();
    if (!e.repeat) toggleAuto();
    return;
  }
  if (k === 'h') {
    if (!e.repeat) setHudHidden(!hudHidden);
    return;
  }
  if (MOVE_KEYS.has(k)) {
    stopAuto();
    glide = null;
    if (!heldKeys.has(k)) {
      heldKeys.add(k);
      lastMoveTs = performance.now();
      ensureLoop();
    }
    return;
  }

  if (e.repeat) return;
  if (/^[1-8]$/.test(k)) {
    stopAuto();
    choose(Number(k) - 1);
  } else if (k === 'r') {
    $('reset').click();
  } else if (k === '+' || k === '=') {
    e.preventDefault();
    zoom(-8);
  } else if (k === '-' || k === '_') {
    e.preventDefault();
    zoom(8);
  } else if (k === 'arrowleft') {
    stopAuto();
    choose(idx - 1);
  } else if (k === 'arrowright') {
    stopAuto();
    choose(idx + 1);
  }
});

window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (heldKeys.delete(k) && heldKeys.size === 0) lastMoveTs = 0;
});

window.addEventListener('blur', () => {
  heldKeys.clear();
  pointers.clear();
  pinchDist = 0;
  lastMoveTs = 0;
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    heldKeys.clear();
    lastMoveTs = 0;
    if (auto) autoPausedAt = performance.now();
  } else {
    if (auto && autoPausedAt) {
      autoT0 += performance.now() - autoPausedAt;
      autoPausedAt = 0;
    }
    requestSort();
    if (auto || glide || pendingFrame) ensureLoop();
  }
});

// ResizeObserver (handles zero-size hidden stage safely)
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => resize()).observe($('stage'));
} else {
  window.addEventListener('resize', resize);
}

// WebGL context loss & restoration
c.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  contextLost = true;
  sceneLoaded = false;
  busy = false;
  queuedCam = null;
  $('status').textContent = 'WebGL 上下文暂停 · 正在恢复…';
});

c.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  try {
    compileWebGL();
    if (meta) startWorker();
  } catch (err) {
    fallback(err);
  }
});

window.addEventListener('pagehide', () => {
  if (worker) {
    worker.terminate();
    worker = null;
  }
});

// Bootstrap
async function boot() {
  try {
    const res = await fetch('meta.json');
    if (!res.ok) throw new Error('meta HTTP ' + res.status);
    meta = await res.json();

    list = meta.scores.views;
    const avg = meta.scores.results;
    cur = Math.max(0, list.findIndex(v => v.key === '089_1'));
    $('counter').textContent = meta.gaussians.toLocaleString('en-US') + ' GAUSSIANS';

    const frag = document.createDocumentFragment();
    list.forEach((r, i) => frag.appendChild(new Option(r.key, String(i))));
    $('which').appendChild(frag);
    $('mean').innerHTML =
      '58 张图的平均灰度 SSIM　投影纹理 ' + avg.projected_ssim.toFixed(3) +
      '　→　<em>高斯 ' + avg.GS_ssim.toFixed(3) + '</em>';

    choose(0, true);
    resize();
    compileWebGL();
    startWorker();
  } catch (err) {
    fallback(err);
  }
}

boot();
