import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolveWith } from '../openhai/completion.js';
import { loadClassifier, predict } from '../openhai/inference.js';
import { loadCosine } from '../openhai/subword.js';
import { topic as oldTopic } from '../tmp/v1/completion.js';
const root = 'tmp/v2c/';
const sets = JSON.parse(fs.readFileSync(root + 'sets.json'));
const norm = (x) => (x === 'context_window' ? 'window' : x || 'unknown');
const file = (p) => {
  const b = fs.readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
for (const [name, path] of Object.entries({
  prod: 'openhai/models/reflex-v1.bin',
  old: 'tmp/v1/3407.bin',
  gru: root + 'gru.bin',
  cos: root + 'cos.bin'
})) {
  const buf = file(path);
  const cosine = name === 'cos';
  const classify = cosine ? await loadCosine(buf) : loadClassifier(buf);
  const reference = new Float64Array(file(root + name + '.ref'));
  const stats = {
    name,
    size: buf.byteLength,
    gzip: gzipSync(new Uint8Array(buf)).length,
    delta: 0,
    agree: 0,
    total: 0
  };
  let pos = 0;
  for (const [key, rows] of Object.entries(sets)) {
    const s = (stats[key] = {
      n: rows.length,
      hits: 0,
      fp: 0,
      reject: 0,
      rescue: 0,
      wrong: 0,
      raw: 0,
      correct: 0
    });
    for (const [truth, x] of rows) {
      const rule = name === 'prod' ? oldTopic(x) : resolveWith(x, () => undefined);
      const res = classify(x);
      const top = res.scores.indexOf(Math.max(...res.scores));
      const ref = reference.subarray(pos, pos + res.scores.length);
      stats.total++;
      stats.agree += Number(ref.indexOf(Math.max(...ref)) === top);
      for (const v of res.scores) stats.delta = Math.max(stats.delta, Math.abs(v - reference[pos++]));
      if (norm(res.label) === truth) s.raw++;
      const neural = cosine ? (res.accepted ? res.label : null) : predict(() => res, x);
      if (rule) s[truth === norm(rule) ? 'hits' : 'fp']++;
      else if (rule === null) s.reject++;
      else if (neural && neural !== 'unknown') s[norm(neural) === truth ? 'rescue' : 'wrong']++;
      s.correct += Number(norm(rule === undefined ? neural : rule) === truth);
    }
  }
  if (pos !== reference.length) throw Error('reference length mismatch');
  const queries = [...sets.natural, ...sets.fresh].map((x) => x[1]);
  for (const x of queries) classify(x);
  let start = performance.now();
  for (let i = 0; i < 1000; i++) classify(queries[i % queries.length]);
  stats.ms = (performance.now() - start) / 1000;
  console.log(JSON.stringify(stats));
}
