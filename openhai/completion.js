import { isTask, followUp } from './router.js';
import { loadCosine } from './subword.js';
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
  ['food', /\bfood\b|(?:like|love|prefer) to eat|喜欢吃|爱吃|最爱的食物/i],
  ['drink', /\b(?:drinks?|beverages?)\b|喜欢喝|饮料/i],
  ['papers', /research work|发表/i],
  ['contact', /contact|email|collab|联系|合作|邮箱/i],
  ['languages', /programming|languages?|skills?|编程|技能/i],
  ['cv', /\bcv\b|resume|education|简历|教育/i],
  ['research', /research|interests?|研究/i],
  ['profile', /haichuan liu|behind openhai|刘海川/i],
  [
    'intro',
    /introduce yourself|who (?:exactly )?are you|your profile|about yourself|^你好[！!。 ]*$|自我介绍|介绍.{0,4}(自己|你自己)|你是谁/i
  ]
];

let classifier;
let weights;
export function installModel(buffer) {
  weights = buffer;
  classifier = undefined;
}
async function loadWeights() {
  if (weights) return loadCosine(weights);
  const response = await fetch(new URL('./models/subword-v2.bin', import.meta.url));
  if (!response.ok) throw new SiteDataError('Could not load model');
  return loadCosine(await response.arrayBuffer());
}

// Drop explicitly excluded topics before both keyword and learned routing.
function activeQuestion(text) {
  const skip =
    /\b(skip|ignore|disregard|never mind|forget about|don't answer|do not answer)\b|不用回答|不要回答|忽略|跳过|别回答|不用管|先不谈/i;
  const prefix = skip.exec(text);
  if (!prefix) return text;
  const clause = text.slice(prefix.index + prefix[0].length).trim();
  const end = clause.match(/^(?:[“"][^”"]+[”"]|[^,，;；。？！!?—]+)\s*[,，;；。？！!?—]+/);
  return end ? clause.slice(end[0].length).trim() || text : text;
}

export function topic(text) {
  if (isTask(text)) return null;
  const wantsConversation =
    /\b(talk|chat|speak|reach|contact|message|ask|email)\b|联系|对话|聊天|沟通|直接问|回复/i.test(text);
  const wantsPerson =
    /\b(real you|(?:actual|real|carbon) model|human|haichuan|you directly)\b|真人|本人|本尊/i.test(text);
  if ((wantsConversation && wantsPerson) || /\bif[\s/-]*else\b|模型本体|找真人|转人工/i.test(text)) {
    return 'human';
  }
  if (/\b(papers?|publications?)\b|论文/i.test(text)) return 'papers';
  return modelTopic(text) || topics.find(([, pattern]) => pattern.test(text))?.[0];
}

const profileTopics = new Set([
  'profile',
  'intro',
  'human',
  'fuel',
  'food',
  'drink',
  'contact',
  'languages',
  'cv',
  'research'
]);
const modelTopics = new Set([
  'model',
  'neurons',
  'synapses',
  'power',
  'parameters',
  'instances',
  'architecture',
  'precision',
  'memory',
  'context_window',
  'training',
  'weights',
  'license',
  'specialization',
  'modalities',
  'flow',
  'access',
  'api'
]);

export function resolveWith(prompt, classify) {
  const question = activeQuestion(prompt);
  if (question !== prompt && isTask(prompt)) return null;
  const matched = topic(question);
  return matched === undefined ? classify(question) : matched;
}

async function classifyQuestion(question) {
  classifier ??= loadWeights();
  const result = (await classifier)(question);
  return result.accepted ? result.label : undefined;
}

export function resolveTopic(prompt) {
  return resolveWith(prompt, classifyQuestion);
}

async function answer({ prompt, context, params, previous }, origin, pick) {
  // Effort controls how many recent lines can resolve a follow-up question.
  const depth = effortDepth[params.reasoning_effort];
  let subject;
  let answers;
  const transition = depth && previous && followUp(prompt.trim());
  if (transition) {
    const [from, to] = transition;
    answers = await readSite(origin, '/openhai/v1/answers.json');
    if (answers[from].includes(previous)) subject = to;
  }
  subject ??= await resolveTopic(prompt);
  if (
    subject === undefined &&
    depth &&
    /^(?:and |so )?(?:tell me more|more|go on|continue|elaborate|what else|why|再说说|继续|详细点|还有呢|为什么)[?？!.。 ]*$/i.test(
      prompt.trim()
    )
  ) {
    for (const line of context.split('\n').reverse().slice(0, depth)) {
      subject = topic(line);
      if (subject) break;
    }
  }
  const brief = params.verbosity === 'low';
  const detailed = params.verbosity === 'high';
  const chinese = /[\u4e00-\u9fff]/.test(prompt);
  const language = chinese ? 1 : 0;
  if (subject === 'carbonneutral') {
    const card = await readSite(origin, '/openhai/v1/system-card.json');
    return {
      render: () => (chinese ? '碳基，不代表碳中和。' : card.environment),
      path: '/openhai/#system-card'
    };
  }
  if (subject === 'compression_setting' || subject === 'api_parameters') {
    const text =
      subject === 'compression_setting'
        ? 'auto retains recent context that fits, compact keeps at most the newest half, and off rejects overflow.'
        : 'Open Generation settings for context, sampling, output limits and reasoning effort.';
    return { render: () => text, path: '/openhai/#api' };
  }
  if (subject === 'papers') {
    const { publications } = await readSite(origin, '/api/publications.json');
    const text = publications
      .map((p) => {
        if (brief) return p.title;
        const link = detailed && p.pdf ? ` · PDF: ${p.pdf}` : '';
        return `${p.title} (${p.venue_short || p.venue}, ${p.year}) — ${p.url}${link}`;
      })
      .join('\n');
    return { render: () => text, path: '/publications/' };
  }

  if (subject === 'deployment') {
    const profile = await readSite(origin, profilePath);
    return { render: () => chinese ? `部署于${profile.affiliation_zh}。` : `${profile.school}, ${profile.employer}.`, path: '/openhai/#model' };
  }
  if (modelTopics.has(subject)) {
    const { data } = await readSite(origin, modelsPath);
    const [text, path] = modelReply(subject, data[0], chinese);
    return { render: () => text, path };
  }

  if (subject && !profileTopics.has(subject)) {
    answers ??= await readSite(origin, '/openhai/v1/answers.json');
    const path =
      {
        card: '/openhai/#system-card',
        million: '/openhai/#access',
        dataset: '/publications/',
        tune: '/openhai/#access',
        distributed: '/openhai/#access'
      }[subject] || '/openhai/#model';
    const variants = answers[subject].filter((_, index) => index % 2 === language);
    return { render: () => (variants.length === 1 ? variants[0] : pick(variants)), path };
  }
  if (!subject) return { render: () => fallback(chinese, pick), path: '/openhai/#api' };
  const p = await readSite(origin, profilePath);
  if (subject === 'human') {
    return {
      render: () =>
        chinese ? '请切换至 Ultra 模式。' : 'For direct access to the carbon-based model, switch to Ultra.',
      path: `mailto:${p.email.personal}?subject=OpenHAI%20Conversation`
    };
  }
  if (subject === 'fuel')
    return { render: () => (chinese ? '三文鱼维持运转，咖啡负责时序收敛。' : p.fuel), path: profilePath };
  if (subject === 'food')
    return {
      render: () =>
        pick(
          chinese
            ? ['三文鱼。', '我选三文鱼。']
            : [`${p.favorite_food}. I like the upstream version.`, `${p.favorite_food}, please.`]
        ),
      path: profilePath
    };
  if (subject === 'drink')
    return {
      render: () =>
        pick(
          chinese
            ? ['咖啡。', '来杯咖啡吧。']
            : [`${p.favorite_drink}. I take my inputs one cup at a time.`, `${p.favorite_drink}, please.`]
        ),
      path: profilePath
    };
  const affiliation = `${p.school}, ${p.employer}`;
  const cvZh = `${p.name_zh}，${p.affiliation_zh}${p.degree_zh}。`;
  if (subject === 'profile')
    return {
      render: () =>
        chinese ? cvZh + p.research_zh : `${p.name} · ${p.bio}. ${p.research}`,
      path: '/'
    };
  if (subject === 'contact') {
    return {
      path: `mailto:${p.email.personal}?subject=OpenHAI%20Research%20Access`,
      render: () =>
        brief
          ? p.email.personal
          : chinese
            ? `欢迎通过 ${p.email.personal} 联系${p.name_zh}讨论科研合作。`
            : `Email ${p.name} at ${p.email.personal} to discuss research collaboration.${detailed ? ' Research interests: ' + p.research : ''}`
    };
  }
  if (subject === 'languages') return { render: () => p.programming, path: '/cv/' };
  if (subject === 'cv') {
    return {
      render: () => chinese
        ? cvZh + (detailed ? `编程语言：${p.programming}。` : '')
        : `${p.name} · ${p.degree}, ${affiliation}.${detailed ? ' Skills: ' + p.programming : ''}`,
      path: '/cv/'
    };
  }
  if (subject === 'research') return { render: () => chinese ? p.research_zh : p.research, path: '/cv/' };

  function render() {
    const identity = pick(
      chinese
        ? ['我是由 OpenHAI 开发的碳基智能模型 HAI-0.1。', '你好，我是 HAI-0.1，OpenHAI 的碳基智能模型。']
        : [
            'I’m HAI-0.1, a carbon-based intelligence model developed by OpenHAI.',
            'Hello, I’m HAI-0.1. OpenHAI built me out of carbon.'
          ]
    );
    if (brief) return identity;
    const mission = chinese
      ? '我为人工智能提供科研、工程及理解人类世界方面的帮助。'
      : ' I’m designed to assist AI systems with research, engineering, and understanding the human world.';
    return identity + mission + (detailed ? ` ${p.name} · ${affiliation}. ${p.research}` : '');
  }
  return { render, path: '/' };
}

function fallback(chinese, pick) {
  return pick(
    chinese
      ? ['这个问题可能需要碳基本体来回答。试试 Ultra。', '我的训练数据里还缺这一页。', '我得先做个实验。']
      : [
          'That one might need the full carbon-based model. Try Ultra.',
          'I seem to be missing that page of my training data.',
          'I’ll need to run an experiment first.'
        ]
  );
}

export async function complete(body, origin, chat = false, sourceOrigin = origin, lastReply) {
  const request = prepare(body, chat);
  if (chat) {
    const prior = body.messages[body.messages.length - 2];
    if (prior?.role === 'assistant' && request.context.endsWith(prior.content))
      request.previous = prior.content;
  } else {
    request.previous = lastReply ?? request.context.trim().split('\n').at(-1);
  }
  const { pick, seed, fingerprint } = sampler(request);
  const { render, path } = await answer(request, origin, pick);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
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
    created: Math.floor(Date.now() / 1000),
    model: 'hai-0.1',
    choices,
    sampling: { seed, fingerprint },
    usage: {
      prompt_tokens: request.input,
      completion_tokens: output,
      total_tokens: request.input + output,
      dropped_context_tokens: request.dropped
    },
    source: new URL(path, sourceOrigin).href,
    mock: true
  };
}
