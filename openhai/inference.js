// The binary holds a UTF-8 tensor directory followed by signed int8 arrays.
export function loadClassifier(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const { chars, labels, meta, evidence, temperature } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 4, size))
  );
  const vocab = new Map(chars.map((ch, index) => [ch, index]));
  let offset = 4 + size;
  const weights = {};
  for (const [name, shape, scale] of meta) {
    const n = shape.reduce((a, b) => a * b);
    weights[name] = Float32Array.from(new Int8Array(buffer, offset, n), (x) => x * scale);
    offset += n;
  }
  if (offset !== buffer.byteLength) throw new Error('Invalid model length');

  function linear(x, matrix, bias, result) {
    for (let i = 0, k = 0; i < bias.length; i++) {
      let sum = bias[i];
      for (let j = 0; j < x.length; j++) sum += x[j] * matrix[k++];
      result[i] = sum;
    }
  }

  return (text) => {
    const sequence = Array.from(text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' '));
    const tokens = (sequence.length > 128 ? sequence.slice(0, 64).concat(sequence.slice(-64)) : sequence).map(
      (c) => vocab.get(c) ?? 1
    );
    const pool = new Float32Array(256);
    pool.fill(-Infinity, 128);
    const input = new Float32Array(192);
    const recurrent = new Float32Array(192);
    for (const reverse of [false, true]) {
      const suffix = reverse ? '_reverse' : '';
      const state = new Float32Array(64);
      const ix = weights['gru.weight_ih_l0' + suffix],
        ib = weights['gru.bias_ih_l0' + suffix];
      const hx = weights['gru.weight_hh_l0' + suffix],
        hb = weights['gru.bias_hh_l0' + suffix];
      for (let t = 0; t < tokens.length; t++) {
        const pos = tokens[reverse ? tokens.length - 1 - t : t] * 32;
        linear(weights['emb.weight'].subarray(pos, pos + 32), ix, ib, input);
        linear(state, hx, hb, recurrent);
        for (let j = 0; j < 64; j++) {
          const r = 1 / (1 + Math.exp(-input[j] - recurrent[j]));
          const z = 1 / (1 + Math.exp(-input[j + 64] - recurrent[j + 64]));
          const n = Math.tanh(input[j + 128] + r * recurrent[j + 128]);
          state[j] = (1 - z) * n + z * state[j];
          const k = reverse ? 64 + j : j;
          pool[k] += state[j] / tokens.length;
          pool[k + 128] = Math.max(pool[k + 128], state[j]);
        }
      }
    }
    const hidden = new Float32Array(128);
    linear(pool, weights['head.0.weight'], weights['head.0.bias'], hidden);
    for (let j = 0; j < hidden.length; j++) hidden[j] = Math.max(0, hidden[j]);
    const scores = new Float32Array(labels.length);
    linear(hidden, weights['head.3.weight'], weights['head.3.bias'], scores);
    const best = Math.max(...scores);
    const index = scores.indexOf(best);
    const label = labels[index];
    const normalized = sequence.join('');
    const supported = evidence[label].some((term) => normalized.includes(term));
    return {
      label,
      scores,
      supported,
      temperature,
      unknown: tokens.filter((i) => i === 1).length / tokens.length
    };
  };
}

export function predict(classify, text) {
  const { label, scores, supported, temperature, unknown } = classify(text);
  const max = Math.max(...scores);
  const confidence = 1 / scores.reduce((s, v) => s + Math.exp((v - max) / temperature), 0);
  return supported && unknown < 0.45 && confidence >= 0.8 && label !== 'unknown' ? label : undefined;
}
