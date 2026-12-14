if (process.argv.includes("--v2")) { await import("./benchmark.mjs"); process.exit(0); }
// Run from the repository root, followed by any packed candidate paths.
import fs from 'node:fs';
import { loadClassifier } from '../openhai/inference.js';
import { installModel, resolveTopic, topic } from './legacy-route.mjs';

const lines = file => fs.readFileSync('_training/' + file, 'utf8').trim().split('\n');
const pairs = file => lines(file).flatMap(row => {
  const [label, en, zh] = row.split('|');
  return [[label, en], [label, zh]];
});
const sets = {
  core: lines('agent-candidate.tsv').flatMap(row => {
    const [label, , , , en, zh] = row.split('|');
    return [[label, en], [label, zh]];
  }),
  regression: [...pairs('agent-probes.txt'), ...pairs('agent-regression.txt')],
  blind: pairs('agent-blind.txt').filter(([, q]) => q !== 'What about reviewer 2?'),
  old: pairs('holdout.txt').filter(([, q]) => q !== '请问你是人类吗'),
  card: pairs('card-probes.txt'),
  unrelated: lines('ood-heldout.txt').flatMap(item =>
    (/[一-龥]/.test(item) ? ['帮我查','请问','告诉我','搜索','能说下','查查','我想问问','关于','麻烦介绍','想了解']
      : ['please find ','help with ','search for ','i need ','explain ','can you show ','where can i find ','tell me about ','what about ','could you describe '])
      .map(prefix => ['unknown', prefix + item]))
};
const normalize = label => label === 'context_window' ? 'window' : label || 'unknown';
for (const path of ['openhai/models/reflex-v1.bin', ...process.argv.slice(2)]) {
  const bytes = fs.readFileSync(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const classify = loadClassifier(buffer);
  installModel(buffer);
  console.log(path);
  for (const [set, rows] of Object.entries(sets)) {
    let rules = 0, raw = 0, hybrid = 0, misses = 0, recovered = 0, wrong = 0;
    for (const [label, text] of rows) {
      const match = topic(text);
      const result = await resolveTopic(text);
      rules += Number(normalize(match) === label);
      raw += Number(normalize(classify(text).label) === label);
      hybrid += Number(normalize(result) === label);
      if (!match) {
        misses++;
        if (result) {
          if (normalize(result) === label) recovered++;
          else wrong++;
        }
      }
      if (set === 'core' && normalize(result) !== label) console.log('MISS', text, result);
    }
    console.log(set, rows.length, rules, raw, hybrid, misses, recovered, wrong);
  }
}
