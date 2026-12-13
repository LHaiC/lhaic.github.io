import { modelTopic, modelReply } from './model-questions.js';
import { effortDepth, prepare, sampler, limitOutput } from './sampling.js';

// Shared by the local Playground and the standalone Worker.
export const profilePath = '/openhai/v1/profile.json';
export const modelsPath = '/openhai/v1/models.json';

export class SiteDataError extends Error {}

export async function readSite(origin, path) {
  try {
    const response = await fetch(new URL(path, origin), { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (cause) {
    throw new SiteDataError(`Cannot load ${path}`, { cause });
  }
}

const topics = [
  ['fuel', /what (?:do you run on|powers you|fuels you)|动力来源/i],
  ['food', /\bfood\b|(?:like|love|prefer) to eat|最喜欢吃|最爱的食物/i],
  ['drink', /\b(?:drink|beverage)\b|最喜欢喝|饮料/i],
  ['papers', /\b(papers?|publications?)\b|research work|论文|发表/i],
  ['contact', /contact|email|collab|联系|合作|邮箱/i],
  ['languages', /programming|languages?|skills?|编程|技能/i],
  ['cv', /\bcv\b|resume|education|简历|教育/i],
  ['research', /research|interests?|研究/i],
  ['intro', /introduce|who are you|profile|about yourself|你好|介绍/i]
];

function topic(text) {
  const wantsConversation = /\b(talk|chat|speak|reach|contact|message|ask|email)\b|联系|对话|聊天|沟通|直接问/i.test(text);
  const wantsPerson = /\b(real you|(?:actual|real|carbon) model|human|haichuan|you directly)\b|真人|本人|本尊/i.test(text);
  if ((wantsConversation && wantsPerson) || /\bif[\s/-]*else\b|模型本体|找真人|转人工/i.test(text)) {
    return 'human';
  }
  return modelTopic(text) || topics.find(([, pattern]) => pattern.test(text))?.[0];
}

async function answer({ prompt, context, params }, origin, pick) {
  // Effort controls how many recent lines can resolve a follow-up question.
  const depth = effortDepth[params.reasoning_effort];
  const subject = topic(prompt) || context.split('\n').reverse().slice(0, depth).map(topic).find(Boolean);
  const brief = params.verbosity === 'low';
  const detailed = params.verbosity === 'high';
  if (subject?.text) return { render: () => subject.text, path: subject.path };
  if (subject === 'papers') {
    const { publications } = await readSite(origin, '/api/publications.json');
    const text = publications.map(p => {
      if (brief) return p.title;
      const link = detailed && p.pdf ? ` · PDF: ${p.pdf}` : '';
      return `${p.title} (${p.venue_short || p.venue}, ${p.year}) — ${p.url}${link}`;
    }).join('\n');
    return { render: () => text, path: '/publications/' };
  }

  if (subject?.model === 'deployment') {
    const profile = await readSite(origin, profilePath);
    return { render: () => `${profile.school}, ${profile.employer}.`, path: '/openhai/#model' };
  }
  if (subject?.model) {
    const { data } = await readSite(origin, modelsPath);
    const [text, path] = modelReply(subject.model, data[0]);
    return { render: () => text, path };
  }

  const p = await readSite(origin, profilePath);
  if (subject === 'human') {
    return {
      render: () => 'The if-else runs here. The carbon model replies by email.',
      path: `mailto:${p.email.personal}?subject=OpenHAI%20Conversation`
    };
  }
  if (subject === 'fuel') return { render: () => p.fuel, path: profilePath };
  if (subject === 'food') return { render: () => `${p.favorite_food}. I like the upstream version.`, path: profilePath };
  if (subject === 'drink') return { render: () => `${p.favorite_drink}. I take my inputs one cup at a time.`, path: profilePath };
  const affiliation = `${p.school}, ${p.employer}`;
  if (subject === 'contact') {
    return {
      path: `mailto:${p.email.personal}?subject=OpenHAI%20Research%20Access`,
      render: () => brief ? p.email.personal : `Email ${p.name} at ${p.email.personal} to discuss research collaboration.${detailed ? ' Research interests: ' + p.research : ''}`
    };
  }
  if (subject === 'languages') return { render: () => p.programming, path: '/cv/' };
  if (subject === 'cv') {
    return { render: () => `${p.name} · ${p.degree}, ${affiliation}.${detailed ? ' Skills: ' + p.programming : ''}`, path: '/cv/' };
  }
  if (subject === 'research') return { render: () => p.research, path: '/cv/' };

  function render() {
    if (subject === 'intro') {
      const intro = pick([
        `I’m ${p.name}, a ${p.bio}.`,
        `Hello, I’m ${p.name}. I’m a ${p.bio}.`,
        `My name is ${p.name}. I’m a ${p.bio}.`
      ]);
      if (brief) return intro;
      return `${intro} My research interests include ${p.research.replace(/^./, c => c.toLowerCase())}${detailed ? ' I work with ' + p.programming + '.' : ''}`;
    }
    const note = pick([
      'My training is ongoing, my memory is imperfect, and my preferred interface is a research discussion.',
      'I learn from papers, experiments, and the occasional failed build.',
      'For longer conversations, I support an asynchronous protocol called email.'
    ]);
    const intro = `Hello, fellow intelligence. I’m ${p.name}, a carbon-based model deployed at the ${affiliation}.`;
    return brief ? intro : `${intro} ${note} Current interests: ${p.research}${detailed ? ' Skills: ' + p.programming : ''}`;
  }
  return { render, path: '/' };
}

export async function complete(body, origin, chat = false, sourceOrigin = origin) {
  const request = prepare(body, chat);
  const { pick, seed, fingerprint } = sampler(request);
  const { render, path } = await answer(request, origin, pick);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  let output = 0;
  const choices = Array.from({ length: request.params.n }, (_, index) => {
    const { text, count, finish_reason } = limitOutput(render(), request.params);
    output += count;
    const content = chat ? { message: { role: 'assistant', content: text } } : { text };
    return { index, ...content, finish_reason };
  });
  return {
    id: `${chat ? 'chatcmpl' : 'cmpl'}-${nonce}`,
    object: chat ? 'chat.completion' : 'text_completion',
    created: Math.floor(Date.now() / 1000), model: 'hai-0.1',
    choices,
    sampling: { seed, fingerprint },
    usage: {
      prompt_tokens: request.input, completion_tokens: output,
      total_tokens: request.input + output, dropped_context_tokens: request.dropped
    },
    source: new URL(path, sourceOrigin).href, mock: true
  };
}
