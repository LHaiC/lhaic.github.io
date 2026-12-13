// Run from the repository root. Additional arguments are packed candidate files.
import fs from 'node:fs';
import { loadClassifier } from '../openhai/inference.js';
import { installModel, resolveTopic, topic } from '../openhai/completion.js';

const questions = fs.readFileSync('_training/card-probes.txt', 'utf8').trim().split('\n')
  .flatMap(row => {
    const [label, en, zh] = row.split('|');
    return [en, zh].map(text => ({ label, text }));
  });
for (const path of ['openhai/models/reflex-v1.bin', ...process.argv.slice(2)]) {
  const bytes = fs.readFileSync(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const classify = loadClassifier(buffer);
  installModel(buffer);
  let rules = 0, network = 0, hybrid = 0;
  for (const { label, text } of questions) {
    rules += Number(topic(text) === label);
    network += Number(classify(text).label === label);
    hybrid += Number(await resolveTopic(text) === label);
  }
  console.log({ path, total: questions.length, rules, network, hybrid });
}
