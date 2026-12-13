// Number of retained context lines searched for an unresolved follow-up.
export const effortDepth = {
  minimal: 0, low: 1, medium: 4, high: 16,
  xhigh: 32, max: 64, ultra: 128, persistent: Infinity
};

// One schema drives both the Playground controls and Worker validation.
export const settings = {
  context_window: { label: 'Context window', value: 2048, min: 32, max: 8192, step: 1 },
  compression: { label: 'Compression', value: 'auto', options: ['off', 'auto', 'compact'] },
  reasoning_effort: { label: 'Reasoning effort', value: 'medium', options: Object.keys(effortDepth) },
  verbosity: { label: 'Verbosity', value: 'medium', options: ['low', 'medium', 'high'] },
  temperature: { label: 'Temperature', value: 1, min: 0, max: 2, step: 0.05 },
  top_p: { label: 'Top P', value: 1, min: 0.01, max: 1, step: 0.01 },
  top_k: { label: 'Top K', value: 3, min: 1, max: 3, step: 1 },
  min_p: { label: 'Min P', value: 0, min: 0, max: 1, step: 0.01 },
  presence_penalty: { label: 'Presence penalty', value: 0, min: -2, max: 2, step: 0.1 },
  frequency_penalty: { label: 'Frequency penalty', value: 0, min: -2, max: 2, step: 0.1 },
  repetition_penalty: { label: 'Repetition penalty', value: 1, min: 0.5, max: 2, step: 0.1 },
  max_tokens: { label: 'Max output tokens', value: 2048, min: 1, max: 4096, step: 1 },
  n: { label: 'Choices', value: 1, min: 1, max: 4, step: 1 },
  seed: { label: 'Seed', value: null, min: 0, max: 4294967295, step: 1 },
  stop: { label: 'Stop sequence', value: '', limit: 64 }
};

export class ParameterError extends Error {}

// HAI counts each word, Han character or punctuation mark as one unit.
function tokens(text) {
  return Array.from(text.matchAll(/\p{Script=Han}|[\p{Script=Latin}\p{N}]+|[^\s]/gu));
}

export function prepare(body, chat) {
  const params = {};
  for (const [key, spec] of Object.entries(settings)) {
    const value = body[key] === undefined ? spec.value : body[key];
    if (spec.options) {
      if (!spec.options.includes(value)) throw new ParameterError(`${key}: use ${spec.options.join(', ')}`);
    } else if (spec.limit) {
      if (typeof value !== 'string' || value.length > spec.limit) throw new ParameterError(`${key}: expected up to ${spec.limit} characters`);
    } else if (value !== null || spec.value !== null) {
      if (!Number.isFinite(value) || value < spec.min || value > spec.max || (spec.step === 1 && !Number.isInteger(value))) {
        throw new ParameterError(`${key}: expected ${spec.step === 1 ? 'an integer' : 'a number'} from ${spec.min} to ${spec.max}`);
      }
    }
    params[key] = value;
  }

  let { prompt, context = '' } = body;
  if (typeof context !== 'string' || context.length > 8192) throw new ParameterError('Context must be text up to 8192 characters');
  if (chat) {
    const messages = body.messages;
    if (!Array.isArray(messages) || messages.some(m => typeof m?.content !== 'string' || typeof m.role !== 'string')) {
      throw new ParameterError('Expected text messages');
    }
    const last = messages.findLastIndex(m => m.role === 'user');
    prompt = messages[last]?.content;
    context = [context, ...messages.slice(0, last).map(m => m.content)].join('\n').trim();
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 400) {
    throw new ParameterError('Provide a text prompt of 1–400 characters');
  }

  const input = tokens(prompt).length;
  const history = tokens(context);
  const budget = params.context_window - input;
  if (budget < 0 || (params.compression === 'off' && history.length > budget)) {
    throw new ParameterError('Input exceeds context_window. Shorten it or increase the window.');
  }
  const kept = Math.min(budget, params.compression === 'compact' ? Math.ceil(history.length / 2) : history.length);
  if (kept < history.length) context = kept ? context.slice(history.at(-kept).index) : '';
  return { params, prompt, context, input: input + kept, dropped: history.length - kept };
}

// A reproducible sampling stream, independent of the unique HTTP completion ID.
export function sampler({ params: p, prompt, context }) {
  const seed = p.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
  let state = 2166136261;
  for (const byte of new TextEncoder().encode(JSON.stringify([{ ...p, seed }, prompt, context]))) {
    state = Math.imul(state ^ byte, 16777619);
  }
  const fingerprint = (state >>> 0).toString(16).padStart(8, '0');
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }

  const previous = new Map();
  function pick(options) {
    const ranked = options.map((text, i) => {
      const count = (previous.get(text) || 0) + context.split(text).length - 1;
      const penalty = count ? p.presence_penalty + count * (p.frequency_penalty + Math.log(p.repetition_penalty)) : 0;
      return { text, score: -i * 0.15 - penalty };
    }).sort((a, b) => b.score - a.score).slice(0, p.top_k);
    if (!p.temperature) {
      const best = ranked[0].text;
      previous.set(best, (previous.get(best) || 0) + 1);
      return best;
    }
    const pool = ranked.map(item => ({
      text: item.text, weight: Math.exp((item.score - ranked[0].score) / p.temperature)
    })).filter(item => item.weight >= p.min_p);
    const cutoff = pool.reduce((sum, item) => sum + item.weight, 0) * p.top_p;
    let mass = 0;
    for (const item of pool) {
      mass += item.weight;
      if (mass >= cutoff) break;
    }
    let draw = random() * mass;
    const { text } = pool.find(item => (draw -= item.weight) < 0);
    previous.set(text, (previous.get(text) || 0) + 1);
    return text;
  }
  return { pick, seed, fingerprint };
}

export function limitOutput(text, { stop, max_tokens }) {
  const end = stop ? text.indexOf(stop) : -1;
  if (end >= 0) text = text.slice(0, end);
  const units = tokens(text);
  const limited = units.length > max_tokens;
  return {
    text: limited ? text.slice(0, units[max_tokens].index).trimEnd() : text,
    count: Math.min(units.length, max_tokens),
    finish_reason: limited ? 'length' : 'stop'
  };
}
