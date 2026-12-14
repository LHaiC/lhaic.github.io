// Historic GRU evaluations use the current rule layer with the requested GRU.
import { loadClassifier, predict } from '../openhai/inference.js';
import { resolveWith, topic } from '../openhai/completion.js';
export { topic };
let classifier;
export function installModel(buffer) {
  classifier = loadClassifier(buffer);
}
export function resolveTopic(text) {
  return resolveWith(text, (question) => predict(classifier, question));
}
