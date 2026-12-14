import fs from 'node:fs';
import { topic } from '../tmp/v1/completion.js';
import { loadClassifier, predict } from '../openhai/inference.js';
const qs = fs
  .readFileSync('_training/agent-blind.txt', 'utf8')
  .trim()
  .split('\n')
  .flatMap((l) => {
    let [y, ...xs] = l.split('|');
    return xs.filter((x) => x !== 'What about reviewer 2?').map((x) => [x, y]);
  });
for (let [x, y] of qs) if (topic(x) && topic(x) != y) console.log(x, topic(x), y);
for (let path of ['openhai/models/reflex-v1.bin', ...process.argv.slice(2)]) {
  let b = fs.readFileSync(path),
    c = loadClassifier(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
    oov = 0,
    n = 0,
    fp = 0,
    tp = 0,
    raw = 0,
    only = 0,
    miss = 0;
  for (let [x, y] of qs) {
    let r = c(x),
      l = Array.from(x.toLowerCase()).length;
    n += l;
    oov += Math.round(r.unknown * l);
    if (topic(x)) continue;
    miss++;
    let p = predict(c, x);
    if (p) p === y ? tp++ : fp++;
    if (r.label === y) {
      raw++;
      if (!p && r.supported && r.unknown < 0.45) only++;
    }
  }
  console.log(path, { n, oov, miss, raw, tp, fp, only });
}
