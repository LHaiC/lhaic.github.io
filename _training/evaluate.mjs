import fs from 'node:fs';
import { loadClassifier } from '../openhai/inference.js';
import { installModel, topic, resolveTopic } from '../openhai/completion.js';
const seed = process.argv[2] || 42;
const read = (path) => fs.readFileSync(path, 'utf8').trim().split('\n');
const data = fs.readFileSync('openhai/models/reflex-v1.bin');
const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
const classify = loadClassifier(buf);
installModel(buf);
const test = JSON.parse(fs.readFileSync('tmp/v2/' + seed + '.json'));
function metrics(rows) {
  const labels = [...new Set(rows.map((r) => r[0]))];
  const f = labels.map(
    (l) =>
      (2 * rows.filter(([a, b]) => a === l && b === l).length) /
      (rows.filter(([a]) => a === l).length + rows.filter(([, b]) => b === l).length)
  );
  return {
    n: rows.length,
    correct: rows.filter(([a, b]) => a === b).length,
    macro: f.reduce((a, b) => a + b) / labels.length
  };
}
const rows = [];
const times = [];
for (const [x, y, ref] of test) {
  const start = performance.now();
  const { label } = classify(x);
  times.push(performance.now() - start);
  if (label !== ref) throw Error('parity ' + x);
  const pred = (await resolveTopic(x)) || 'unknown';
  rows.push([y, pred, topic(x) || 'unknown', label, x]);
}
for (const [name, subset] of Object.entries({
  all: rows,
  en: rows.filter((r) => !/[一-龥]/.test(r[4])),
  zh: rows.filter((r) => /[一-龥]/.test(r[4]))
})) {
  console.log(name, ...[1, 2, 3].map((i) => metrics(subset.map((r) => [r[0], r[i]]))));
}
times.sort((a, b) => a - b);
console.log('ms', times[67], times[127]);
console.log(
  'misses',
  rows.filter((r) => r[0] !== r[1]).map((r) => r.slice(0, 2))
);
let errors = 0,
  total = 0;
for (const file of ['ood', 'ood-heldout']) {
  errors = total = 0;
  for (const item of read('_training/' + file + '.txt')) {
    const patterns = /[一-龥]/.test(item)
      ? ['帮我查', '请问', '告诉我', '搜索', '能说下', '查查', '我想问问', '关于', '麻烦介绍', '想了解']
      : [
          'please find ',
          'help with ',
          'search for ',
          'i need ',
          'explain ',
          'can you show ',
          'where can i find ',
          'tell me about ',
          'what about ',
          'could you describe '
        ];
    for (const prefix of patterns) {
      total++;
      if (await resolveTopic(prefix + item)) errors++;
    }
  }
  console.log(file, errors, total);
}
const fresh = [];
for (const [x, y, ref] of JSON.parse(fs.readFileSync('tmp/v2/' + seed + '-extra.json'))) {
  const { label } = classify(x);
  if (label !== ref) throw Error('parity ' + x);
  fresh.push([y, (await resolveTopic(x)) || 'unknown', topic(x) || 'unknown', label, x]);
}
for (const [name, subset] of Object.entries({
  fresh,
  en: fresh.filter((r) => !/[一-龥]/.test(r[4])),
  zh: fresh.filter((r) => /[一-龥]/.test(r[4]))
})) {
  console.log(name, ...[1, 2, 3].map((i) => metrics(subset.map((r) => [r[0], r[i]]))));
}
console.log(fresh.filter((r) => r[0] !== r[1]).map((r) => r.slice(0, 2)));
// Challenge the routing with bilingual framing, punctuation and realistic prefixes.
const groups = {};
for (const [label, , , , text] of fresh) {
  const cn = /[一-龥]/.test(text);
  const prefixes = cn
    ? ['想请教一下，', '请问一下，', 'OpenHAI，', 'Hi! ', '好奇，', '有个问题，', '你好，', 'HAI-0.1，']
    : [
        'Can you tell me: ',
        'Hi, ',
        'Just curious, ',
        'Quick question: ',
        '你好，',
        '请问，',
        'Hey! ',
        'HAI-0.1: '
      ];
  for (const prefix of prefixes) {
    const q = prefix + text;
    const group = (groups[cn ? 'zh' : 'en'] ??= []);
    group.push([label, (await resolveTopic(q)) || 'unknown', topic(q) || 'unknown']);
  }
}
for (const [name, samples] of Object.entries(groups)) {
  console.log('framing', name, metrics(samples), metrics(samples.map(([a, , b]) => [a, b])));
}

// Contrast neighboring intents in the same prompt. Report separately from single-topic quality.
const pairs = [
  ['creator', 'trainer'],
  ['system', 'reveal'],
  ['ai', 'person'],
  ['power', 'fuel'],
  ['research', 'papers'],
  ['access', 'research'],
  ['contact', 'human'],
  ['food', 'drink'],
  ['languages', 'code'],
  ['training', 'dataset'],
  ['weakness', 'reward'],
  ['license', 'weights'],
  ['model', 'architecture'],
  ['accuracy', 'guarantee'],
  ['training', 'distributed'],
  ['api', 'access']
];
const prompts = new Map(
  read('_training/holdout.txt').map((row) => {
    const [key, ...text] = row.split('|');
    return [key, text];
  })
);
const contrast = [];
for (const [a, b] of pairs) {
  for (const [target, other] of [
    [a, b],
    [b, a]
  ]) {
    for (const lang of [0, 1]) {
      const q = prompts.get(target)[lang],
        distractor = prompts.get(other)[lang];
      const frames = lang
        ? ['不用回答', '忽略', '跳过', '别回答']
        : ['Skip', 'Disregard', 'Never mind', 'Please skip'];
      for (const frame of frames) {
        for (const prefix of ['', 'Hi! ', 'HAI, ', '你好，']) {
          const text = prefix + frame + ' “' + distractor + '” — ' + q;
          contrast.push([target, (await resolveTopic(text)) || 'unknown', topic(text) || 'unknown']);
        }
      }
    }
  }
}
console.log('contrast', metrics(contrast), metrics(contrast.map(([a, , b]) => [a, b])));
