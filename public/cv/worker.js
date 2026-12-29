'use strict';

const BUCKETS = 32768;
const CULLED = 65535;
const GSZ_MAGIC = 0x315a5347; // 'GSZ1' little-endian

let xyz = null;
let count = 0;
let depth = null;
let offsets = null;
let pool = [];
let prevMinK = 0;
let prevMaxK = 0;

function unpackGsz(buf) {
  if (buf.byteLength < 16) throw new Error('GSZ truncated');
  const dv = new DataView(buf.buffer, buf.byteOffset, 16);
  if (dv.getUint32(0, true) !== GSZ_MAGIC) throw new Error('Invalid GSZ magic');
  count = dv.getUint32(4, true);
  const flags = dv.getUint32(8, true);
  if (flags !== 1 || buf.byteLength !== 16 + count * 26) {
    throw new Error('Corrupt GSZ payload');
  }

  const rows = Math.ceil(count / 512);
  const texData = new Uint32Array(rows * 512 * 8);
  xyz = new Float32Array(count * 3);

  const o0 = 16;
  const o1 = o0 + count;
  const o2 = o1 + count;
  const o3 = o2 + count;
  const o4 = o3 + count;
  const o5 = o4 + count;
  const o6 = o5 + count;
  const o7 = o6 + count;
  const o8 = o7 + count;
  const o9 = o8 + count;
  const o10 = o9 + count;
  const o11 = o10 + count;
  const o12 = o11 + count;
  const o13 = o12 + count;
  const o14 = o13 + count;
  const o15 = o14 + count;
  const o16 = o15 + count;
  const o17 = o16 + count;
  const o18 = o17 + count;
  const o19 = o18 + count;
  const o20 = o19 + count;
  const o21 = o20 + count;
  const o22 = o21 + count;
  const o23 = o22 + count;
  const o24 = o23 + count;
  const o25 = o24 + count;

  let rx = 0;
  let ry = 0;
  let rz = 0;

  for (let i = 0; i < count; i++) {
    rx = (rx + (buf[o0 + i] | (buf[o1 + i] << 8))) & 0xffff;
    ry = (ry + (buf[o2 + i] | (buf[o3 + i] << 8))) & 0xffff;
    rz = (rz + (buf[o4 + i] | (buf[o5 + i] << 8))) & 0xffff;

    const x3 = i * 3;
    xyz[x3] = rx / 13107 - 0.5;
    xyz[x3 + 1] = ry / 6553.5 - 0.5;
    xyz[x3 + 2] = rz / 13107 - 0.5;

    const t = i << 3;
    // Texel 0: (x | y<<16, z | alpha<<16, q0..q3, s0..s2)
    texData[t] = (rx | (ry << 16)) >>> 0;
    texData[t + 1] = (rz | (buf[o13 + i] << 16)) >>> 0;
    texData[t + 2] = (buf[o9 + i] | (buf[o10 + i] << 8) | (buf[o11 + i] << 16) | (buf[o12 + i] << 24)) >>> 0;
    texData[t + 3] = (buf[o6 + i] | (buf[o7 + i] << 8) | (buf[o8 + i] << 16)) >>> 0;
    // Texel 1: (dc0..dc2 | sh0, sh1..sh4, sh5..sh8, 0)
    texData[t + 4] = (buf[o14 + i] | (buf[o15 + i] << 8) | (buf[o16 + i] << 16) | (buf[o17 + i] << 24)) >>> 0;
    texData[t + 5] = (buf[o18 + i] | (buf[o19 + i] << 8) | (buf[o20 + i] << 16) | (buf[o21 + i] << 24)) >>> 0;
    texData[t + 6] = (buf[o22 + i] | (buf[o23 + i] << 8) | (buf[o24 + i] << 16) | (buf[o25 + i] << 24)) >>> 0;
  }

  depth = new Uint16Array(count);
  offsets = new Uint32Array(BUCKETS);
  pool = [new Uint32Array(count), new Uint32Array(count)];
  prevMinK = 0;
  prevMaxK = 0;

  return { texData, rows, count };
}

async function readStreamIntoBuffer(readable) {
  const reader = readable.getReader();
  let headerBuf = new Uint8Array(16);
  let headerLen = 0;
  let out = null;
  let offset = 0;
  const overflow = [];

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;

    if (!out) {
      const need = 16 - headerLen;
      const take = Math.min(need, value.byteLength);
      headerBuf.set(value.subarray(0, take), headerLen);
      headerLen += take;
      if (headerLen < 16) continue;

      const dv = new DataView(headerBuf.buffer);
      if (dv.getUint32(0, true) !== GSZ_MAGIC) {
        throw new Error('Invalid GSZ stream header');
      }
      const n = dv.getUint32(4, true);
      const expected = 16 + n * 26;
      out = new Uint8Array(expected);
      out.set(headerBuf, 0);
      offset = 16;

      if (take < value.byteLength) {
        const rest = value.subarray(take);
        if (offset + rest.byteLength <= out.byteLength) {
          out.set(rest, offset);
          offset += rest.byteLength;
        } else {
          overflow.push(rest);
        }
      }
    } else if (offset + value.byteLength <= out.byteLength) {
      out.set(value, offset);
      offset += value.byteLength;
    } else {
      overflow.push(value);
    }
  }

  if (!out || overflow.length > 0 || offset !== out.byteLength) {
    throw new Error('Unexpected GSZ decompressed length');
  }
  return out;
}

async function loadScene(url, expectedBytes) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Browser lacks DecompressionStream');
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);

  const total = Number(res.headers.get('content-length')) || expectedBytes || 0;
  let loaded = 0;
  let lastReport = 0;

  let sourceStream;
  if (res.body && typeof TransformStream === 'function') {
    const meter = new TransformStream({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        const now = performance.now();
        if (now - lastReport >= 60 || (total && loaded >= total)) {
          lastReport = now;
          postMessage({ type: 'progress', loaded, total });
        }
        controller.enqueue(chunk);
      }
    });
    sourceStream = res.body.pipeThrough(meter);
  } else {
    const ab = await res.arrayBuffer();
    postMessage({ type: 'progress', loaded: ab.byteLength, total: ab.byteLength });
    sourceStream = new Response(ab).body;
  }

  const decompressed = sourceStream.pipeThrough(new DecompressionStream('gzip'));
  const rawBuf = await readStreamIntoBuffer(decompressed);
  postMessage({ type: 'progress', loaded: total || loaded, total: total || loaded, stage: 'unpack' });

  const { texData, rows, count: n } = unpackGsz(rawBuf);
  postMessage({ type: 'loaded', texData, rows, count: n }, [texData.buffer]);
}

function sortSplats(cam) {
  if (!xyz) return;
  const e = cam.eye;
  const f = cam.fw;
  const r = cam.rt;
  const u = cam.up;
  const ex = e[0], ey = e[1], ez = e[2];
  const fx = f[0], fy = f[1], fz = f[2];
  const rx = r[0], ry = r[1], rz = r[2];
  const ux = u[0], uy = u[1], uz = u[2];
  const limX = cam.limX || 0;
  const limY = cam.limY || 0;

  offsets.fill(0, prevMinK, prevMaxK + 1);

  let vis = 0;
  let minK = BUCKETS - 1;
  let maxK = 0;
  const arr = xyz;
  const dArr = depth;
  const off = offsets;

  if (limX > 0 && limY > 0) {
    for (let i = 0, j = 0; i < count; i++, j += 3) {
      const px = arr[j] - ex;
      const py = arr[j + 1] - ey;
      const pz = arr[j + 2] - ez;
      const d = px * fx + py * fy + pz * fz;
      if (d <= 0.18) {
        dArr[i] = CULLED;
        continue;
      }
      const cx = px * rx + py * ry + pz * rz;
      const bx = d * limX;
      if (cx > bx || cx < -bx) {
        dArr[i] = CULLED;
        continue;
      }
      const cy = px * ux + py * uy + pz * uz;
      const by = d * limY;
      if (cy > by || cy < -by) {
        dArr[i] = CULLED;
        continue;
      }
      let k = 32767 - ((d * 2500) | 0);
      if (k < 0) k = 0;
      else if (k > 32767) k = 32767;
      dArr[i] = k;
      off[k]++;
      if (k < minK) minK = k;
      if (k > maxK) maxK = k;
      vis++;
    }
  } else {
    for (let i = 0, j = 0; i < count; i++, j += 3) {
      const d = (arr[j] - ex) * fx + (arr[j + 1] - ey) * fy + (arr[j + 2] - ez) * fz;
      if (d <= 0.18) {
        dArr[i] = CULLED;
        continue;
      }
      let k = 32767 - ((d * 2500) | 0);
      if (k < 0) k = 0;
      else if (k > 32767) k = 32767;
      dArr[i] = k;
      off[k]++;
      if (k < minK) minK = k;
      if (k > maxK) maxK = k;
      vis++;
    }
  }

  if (vis > 0) {
    let start = 0;
    for (let k = minK; k <= maxK; k++) {
      const q = off[k];
      off[k] = start;
      start += q;
    }
    prevMinK = minK;
    prevMaxK = maxK;
  } else {
    prevMinK = 0;
    prevMaxK = 0;
  }

  const ids = pool.length ? pool.pop() : new Uint32Array(count);
  if (vis > 0) {
    for (let i = 0; i < count; i++) {
      const k = dArr[i];
      if (k !== CULLED) ids[off[k]++] = i;
    }
  }

  postMessage({ type: 'sorted', ids, count: vis, cam }, [ids.buffer]);
}

onmessage = ev => {
  const msg = ev.data;
  if (msg.type === 'sort') {
    sortSplats(msg.cam);
  } else if (msg.type === 'recycle') {
    if (msg.buffer && pool.length < 3) {
      pool.push(new Uint32Array(msg.buffer));
    }
  } else if (msg.type === 'load') {
    loadScene(msg.url, msg.expectedBytes).catch(err => {
      postMessage({ type: 'error', message: String(err && err.message ? err.message : err) });
    });
  }
};
