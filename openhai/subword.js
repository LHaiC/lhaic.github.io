// SubwordCosineNet-127 candidate. Both hosts consume the same packed bytes.
export function normalize(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[\p{White_Space}\x1c-\x1f]+/gu, ' ')
    .replace(/^ | $/g, '');
}

export function features(text, vocab) {
  const tokens = normalize(text).match(/[a-z0-9']+|[\u4e00-\u9fff]/g) || [];
  const counts = new Map();
  function add(id) {
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  function exact(t) {
    const id = vocab.get(t);
    if (id !== undefined) add(id);
  }
  function hash(t) {
    // Atoms contain only ASCII or BMP Han. Feed their UTF-8 bytes directly.
    let h = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      if (c < 128) h = Math.imul(h ^ c, 0x01000193);
      else {
        h = Math.imul(h ^ (224 | (c >> 12)), 0x01000193);
        h = Math.imul(h ^ (128 | ((c >> 6) & 63)), 0x01000193);
        h = Math.imul(h ^ (128 | (c & 63)), 0x01000193);
      }
    }
    const id = 2048 + (h & 2047);
    add(h < 0 ? -id : id);
  }
  for (const t of tokens) exact(t);
  for (let i = 1; i < tokens.length; i++) exact(tokens[i - 1] + '_' + tokens[i]);
  for (const t of tokens)
    if (t.length >= 3) {
      const w = '^' + t + '$';
      for (const n of [3, 4]) for (let j = 0; j + n <= w.length; j++) hash(w.slice(j, j + n));
    }
  for (const gap of [1, 2])
    for (let i = gap; i < tokens.length; i++) hash(tokens[i - gap] + (gap === 1 ? '_' : '__') + tokens[i]);
  return counts;
}

export async function loadCosine(buffer) {
  const view = new DataView(buffer);
  let offset = 0;
  function read(count, get, size) {
    const result = Float64Array.from({ length: count }, (_, i) => view[get](offset + i * size, true));
    offset += count * size;
    return result;
  }
  const [cos, margin, high] = read(3, 'getFloat64', 8);
  function half(n) {
    // Scales are positive finite binary16 values.
    return read(n, 'getUint16', 2).map((x) => {
      const e = x >> 10;
      return e ? (1 + (x & 1023) / 1024) * 2 ** (e - 15) : x * 2 ** -24;
    });
  }
  const emb = read(4096 * 32, 'getInt8', 1);
  const palette = half(256);
  const idx = read(4096, 'getUint8', 1);
  for (let i = 0; i < emb.length; i++) emb[i] *= palette[idx[i >> 5]];
  const gamma = read(32, 'getFloat32', 4);
  const P = read(127 * 3 * 64, 'getInt8', 1);
  for (let i = 0; i < P.length; i += 64) {
    let norm = 0;
    for (let j = i; j < i + 64; j++) norm += P[j] * P[j];
    norm = Math.sqrt(norm);
    for (let j = i; j < i + 64; j++) P[j] /= norm;
  }
  function matrix(rows, cols) {
    const weights = read(rows * cols, 'getInt8', 1);
    const scales = half(rows);
    for (let i = 0; i < weights.length; i++) weights[i] *= scales[Math.floor(i / cols)];
    return weights;
  }
  const a = matrix(64, 32),
    ab = matrix(1, 64),
    b = matrix(64, 64),
    bb = matrix(1, 64),
    skip = matrix(64, 32);
  const stream = new Response(buffer.slice(offset)).body.pipeThrough(new DecompressionStream('gzip'));
  const directory = (await new Response(stream).text()).split('\n');
  if (directory.length !== 127 + 2048) throw new Error('Invalid subword directory');
  const labels = directory.slice(0, 127);
  const vocab = new Map(directory.slice(127).map((w, i) => [w, i]));
  function project(x, w, y) {
    for (let i = 0, k = 0; i < 64; i++) {
      let sum = 0;
      for (let j = 0; j < x.length; j++) sum += x[j] * w[k++];
      y[i] += sum;
    }
  }
  return (text) => {
    const f = features(text, vocab);
    const u = new Float64Array(32);
    for (const [id, n] of f) {
      const weight = (id < 0 ? -1 : 1) * (1 + Math.log(n));
      const start = Math.abs(id) * 32;
      for (let i = 0; i < 32; i++) u[i] += weight * emb[start + i];
    }
    let ss = 0;
    for (const x of u) ss += x * x;
    const rms = Math.sqrt(ss / 32 + 1e-6 * (f.size + 1e-8));
    for (let i = 0; i < 32; i++) u[i] *= gamma[i] / rms;
    const h = ab.slice(),
      z = bb.slice();
    project(u, a, h);
    for (let i = 0; i < 64; i++) h[i] = Math.max(0, h[i]);
    project(h, b, z);
    project(u, skip, z);
    let norm = 0;
    for (const x of z) norm += x * x;
    norm = Math.sqrt(norm) + 1e-8;
    for (let i = 0; i < 64; i++) z[i] /= norm;
    const scores = new Float64Array(127);
    let best = -Infinity,
      runner = -Infinity,
      index = 0;
    for (let c = 0, k = 0; c < 127; c++) {
      let s = -Infinity;
      for (let m = 0; m < 3; m++) {
        let dot = 0;
        for (let i = 0; i < 64; i++) dot += P[k++] * z[i];
        s = Math.max(s, dot);
      }
      scores[c] = s;
      if (s > best) {
        runner = best;
        best = s;
        index = c;
      } else runner = Math.max(runner, s);
    }
    const label = labels[index];
    return {
      scores,
      label,
      accepted: f.size > 0 && ((best >= cos && best - runner >= margin) || best >= high)
    };
  };
}
