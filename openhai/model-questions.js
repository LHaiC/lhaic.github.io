// These conversational prompts take precedence over general training and access questions.
const replies = [
  [/第[一1]个\s*(?:一百|100)\s*万|(?:赚|挣|攒).{0,8}(?:一百|100)\s*万|\bfirst (?:million|1m|1,?000,?000)\b/,
    'Subscribe to OpenHAI. Start with 1M picotokens.', '/openhai/#access'],
  [/\bopen source\b|开源/, 'My code often is. My genome is not.'],
  [/\bwhat(?:['’]s| is) your context window\s*[?？ ]*$|你的上下文窗口有多大/, 'It depends on how much sleep I got.'],
  [/\bhallucinat(?:e|es|ing|ion|ions)\b|幻觉/, 'Occasionally. That’s why I run experiments.'],
  [/\buncertaint(?:y|ies)\b|不确定性/, 'I add another experiment.'],
  [/\boptimi[sz]er\b|优化器/, "A good night's sleep."],
  [/\bparallel (execution|processing|computing)\b|\b(run|work) in parallel\b|并行(执行|处理|计算)/,
    'Yes. My GPUs do most of it.'],
  [/\btraining (data|dataset|set|corpus)\b|\bwhat (?:were you trained on|did you train on)\b|训练(数据|集|语料)/,
    'Papers, failed experiments, and reviewer comments.', '/publications/'],
  [/\bfine ?tun(?:e|ed|ing)\b|微调/, 'Send me an interesting research problem.', '/openhai/#access'],
  [/\b(latency|response time)\b|how (?:fast do you (?:respond|reply)|long do you take to (?:respond|reply))|延迟|时延|响应时间/,
    'Usually one coffee. Longer near deadlines.'],
  [/\bdistributed (training|learning)\b|分布式训练/, 'Yes. We call it collaboration.', '/openhai/#access'],
  [/\breward function\b|奖励函数/, 'Positive slack.'],
  [/\bweakness(?:es)?\b|弱点|缺点/, 'Negative slack.']
];

// Prefer specific phrases over broad topics such as "research" and "access".
const patterns = [
  ['access', /research (plan|tier|access)|reader (plan|tier|access)|subscription|pricing|套餐|订阅/],
  ['api', /try (the |your )?api|api (playground|examples|docs|endpoint)|how (do|can) i (use|call).*api|调用接口|调用.*api/],
  ['parameters', /\bparameters?\b|参数量|多少参数/],
  ['power', /\b(watts?|wattage|power|energy consumption)\b|how much energy|功耗|耗电|多少瓦/],
  ['neurons', /\bneurons?\b|神经元/],
  ['synapses', /\bsynaps(es|e|tic)\b|突触/],
  ['instances', /\b(instances?|replicas?|clones?)\b|how many (copies|of you)|实例|副本/],
  ['context_window', /\bcontext (window|length|size|limit)\b|how (long|large|big|much).*context|上下文/],
  ['memory', /\b(memory|remember|forget|recall)\b|记忆|记住|忘记/],
  ['training', /\b(training|trained|continual learning|learn|fine tune)\b|训练|学习/],
  ['precision', /\b(precision|fp16|fp32|bf16|quantized|electrochemical)\b|精度|量化/],
  ['weights', /\bweights?\b|download (you|the model)|权重|下载模型/],
  ['license', /\blicen[sc](e|ing)\b|human rights|许可|授权/],
  ['deployment', /\b(deployed|deployment|hosted|based at|located|campus|affiliation)\b|where (are you|is hai 0 1) based|which (school|university)|部署|学院|在哪所大学/],
  ['flow', /\b(inputs?|outputs?|signal flow)\b|输入|输出/],
  ['modalities', /\b(modalities|modality|multimodal|vision|audio)\b|can you (see|hear)|模态|视觉|听觉/],
  ['architecture', /\b(architecture|recurrent|neural system|transformer|rnn)\b|架构|神经系统/],
  ['specialization', /\b(speciali[sz](e|ation|ed)|specialty)\b|what are you good at|擅长|专长/],
  ['access', /\b(price|cost|plans|subscribe|tiers?|reader|free|access|read only api|human in the loop)\b|how much (is|does)|免费|价格|收费|申请访问/],
  ['model', /\b(carbon|foundation model|model id|model name|what are you|what model|model specs|specifications|specs)\b|what is (openhai|hai 0 1)|^hai 0 1\s*\??$|碳基|什么模型|模型规格/]
];

const keywords = 'neurons synapses instances memory training precision weights license deployment modalities architecture specialization subscription pricing hallucinate uncertainty optimizer parallel dataset latency distributed reward weakness'.split(' ');

// Accept one insertion, deletion, substitution or adjacent transposition.
function near(word, key) {
  if (Math.abs(word.length - key.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === key[i]) i++;
  if (word.length > key.length) return word.slice(i + 1) === key.slice(i);
  if (word.length < key.length) return word.slice(i) === key.slice(i + 1);
  return word.slice(i + 1) === key.slice(i + 1) ||
    (word[i] === key[i + 1] && word[i + 1] === key[i] && word.slice(i + 2) === key.slice(i + 2));
}

export function modelTopic(question) {
  const text = question.toLowerCase().replace(/[-_.\s]+/g, ' ');
  const match = input => {
    const reply = replies.find(([pattern]) => pattern.test(input));
    if (reply) return { text: reply[1], path: reply[2] || '/openhai/#model' };
    const model = patterns.find(([, pattern]) => pattern.test(input))?.[0];
    if (model) return { model };
  };
  const exact = match(text);
  if (exact) return exact;
  const corrected = text.replace(/\b[a-z]{5,15}\b/g, word => keywords.find(key => near(word, key)) || word);
  return corrected === text ? undefined : match(corrected);
}

export function modelReply(subject, model) {
  const bio = model.biological_estimates;
  const estimate = 'These are general human brain estimates, not individual measurements.';
  const neurons = `~${bio.neurons / 1e9} billion neurons`;
  const synapses = `~${bio.synaptic_connections_approx / 1e12} trillion synaptic connections`;
  const power = `~${bio.brain_power_w_approx} W`;
  const path = '/openhai/#model';
  switch (subject) {
    case 'model':
      return [`${model.id.toUpperCase()} by OpenHAI. ${model.tagline} ${model.subtitle}`, '/openhai/'];
    case 'neurons':
      return [`${neurons}, ${synapses}, ${power}. ${estimate}`, '/openhai/'];
    case 'synapses':
      return [`${synapses}, connecting ${neurons}. ${estimate}`, '/openhai/'];
    case 'power':
      return [`${power} is a general estimate for the human brain, not an individual measurement.`, '/openhai/'];
    case 'parameters':
      return [`No parameter count is available. The estimate of ${synapses} for a human brain does not translate into an LLM parameter count.`, '/openhai/'];
    case 'instances':
      return [`Deployed instances: ${model.deployed_instances}. All requests share the same human.`, '/openhai/'];
    case 'flow':
      return [`${model.inputs.join(', ')} → ${model.architecture} → ${model.outputs.join(', ')}. Feedback supports continual learning.`, path];
    case 'context_window':
      return [`${model.context_window}. The human context window varies. The API has a separate context_window setting.`, path];
    case 'memory':
      return [`${model.memory}. For API follow-ups, send the earlier messages with your question.`, path];
    case 'training':
      return [`${model.training}. ${model.subtitle}`, path];
    case 'weights':
      return [`${model.weights}. My weights are available on a bathroom scale. My work is available online.`, path];
    case 'api':
      return [`Try ${model.id} in the Playground, or open SDK & Examples for Python, JavaScript and cURL.`, '/openhai/#api'];
    case 'access':
      return [Object.values(model.access).map(plan =>
        `${plan.name} (${plan.price}): ${plan.features.join(', ')}.`).join('\n'), '/openhai/#access'];
    default:
      return [`${subject[0].toUpperCase() + subject.slice(1)}: ${model[subject]}.`, path];
  }
}
