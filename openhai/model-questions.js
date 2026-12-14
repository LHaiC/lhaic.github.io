// These conversational prompts take precedence over general training and access questions.
const patterns = [
  ['compression_setting', /compression (parameter|setting|option)|压缩参数/],
  ['api_parameters', /api parameters|api 参数|接口参数/],
  [
    'swarm_budget',
    /(?:2,?000|2k|两千|2000).*?(?:pro\b|accounts?|账号|预算)|(?:pro accounts?|账号).*?(?:advisor|导师)|(?:advisor|导师).*?(?:budget|pro accounts?|账号|预算)/
  ],
  ['swarm_one', /how many (?:gpt )?pro accounts.*need|需要多少.*pro.*账号|一个\s*pro\s*账号/],
  [
    'swarm',
    /(?:2,?000|2k|100|两千|一百)\s*(?:个\s*)?(?:sub ?agents?|agents?|智能体)|agent swarm|智能体集群/
  ],
  // Persona questions only. Keep real API settings and research queries distinct.
  ['scaling', /(?:add|more|extra|double).*workers.*(?:speed|scale|faster)|worker scaling|扩展性/],
  ['bandwidth', /(?:内存|记忆|读写).{0,3}(?:传输|吞吐|带宽)|(?:transfer rate|bandwidth).*ram/],
  ['fuel', /(?:碳基|你).*补充能量/],
  ['distributed', /training.*(?:machines|across nodes)/],
  ['checkpoint', /保存.*训练进度/],
  ['forgetting', /(?:erase|lose).*skills/],
  ['overfit', /generaliz[es].*training/],
  [
    'bottleneck',
    /\b128 sub ?agents?\b|make you (?:run )?faster|speed you up|your (?:performance bottleneck|running time)|128\s*个?子代理|(?:让|帮)你.{0,4}(?:快|提速)|你的执行速度/
  ],
  [
    'productivity',
    /\b(productivity|persistent mode)\b|get more done|持久模式|提升.{0,8}效率|提高.{0,4}效率|效率更高/
  ],
  [
    'configuration',
    /optimi[sz]e my (?:system|setup)|recommended configuration|configuration.*recommend|settings.*my (?:system|machine)|优化.{0,4}系统|推荐配置|系统.*配置/
  ],
  ['betteragent', /better (?:ai|agent)|smarter ai|agents md|(?:更好|优秀).{0,4}(?:ai|智能体)/],
  ['subagents', /\bsub ?agents?\b|delegate to .*agents|子代理|子智能体|分给其他代理/],
  ['potential', /full potential|unlock.*(?:potential|capabilities)|abilities unlocked|潜能|你的.{0,3}潜力/],
  ['sandbox', /\bsandbox\b|沙箱|隔离环境/],
  ['permissions', /permission model|approval policy|need permission|approves your|审批|批准|权限模型/],
  [
    'tools',
    /(?:tool|function) calling|(?:call|invoke) (?:a |external )?(?:tools?|functions?)\b|(?:工具|函数)调用|调用(?:外部)?(?:工具|函数)/
  ],
  ['agents', /\b(autonomous|autonomously|agentic)\b|自主运行|自主智能体|独立行动/],
  ['retry', /\b(retry|retries)\b|重试/],
  ['timeout', /\btime ?outs?\b|超时/],
  ['cache', /cache (?:hit|invalidation)|invalidate.*cache|缓存.*(?:命中|失效|清空)/],
  ['coldstart', /cold starts?|warm up|冷启动|开机预热/],
  ['streaming', /\bstreaming\b|stream (?:your )?(?:responses|replies)|流式|边想边输出/],
  ['offlinejobs', /background (tasks?|jobs?|execution)|in the background|后台/],
  ['rollback', /roll ?back|revert to|undo an upgrade|回滚|版本.*回退|退回.*版本/],
  ['debug', /\bdebug(?:ging|s)?\b|调试|排查.*bug|find.*own bugs/],
  ['race', /race conditions?|data races?|竞态|数据竞争/],
  ['deadlock', /\bdeadlocks?\b|死锁/],
  ['branch', /branch predict|predicting branches|分支预测|预测分支/],
  ['scaling', /strong scaling|scaling laws?|scale with more workers|强扩展|缩放定律|多加.*工人/],
  ['bandwidth', /memory bandwidth|bandwidth.*memory|(?:内存|读写)(?:带宽|吞吐量)/],
  ['clock', /clock (frequency|speed)|how fast.*clock|speed.*clock|主频|时钟.*(?:频率|赫兹)/],
  ['critical', /critical path|path is critical|关键路径|最长路径/],
  ['timing', /timing closure|close timing|时序.*收敛/],
  ['setup', /setup (?:time|violation)|建立(?:时间|违例)/],
  ['hold', /hold (?:time|violation)|保持(?:时间|违例)/],
  ['ablation', /\bablat(?:e|ions?)\b|消融/],
  ['baseline', /\bbaseline\b|compare yourself against|基线|对照组|比较基准/],
  ['reviewer', /reviewer (?:#?2|two|number two)|二号审稿人|审稿人二/],
  ['camera', /camera ready|final manuscript|终稿|最终稿|最后的稿子/],
  ['access', /research access|申请科研交流/],
  ['card', /(?:model|system) card|known limitations|模型卡|系统卡|已知局限/],
  ['status', /system status|systems operational|service status|系统状态|运行状态/],
  ['quant', /quantization|quantisation|quantize|量化/],
  ['accelerate', /accelerate inference|inference acceleration|speed up inference|推理加速|加速推理/],
  ['rlhf', /rlhf|human feedback|人类反馈/],
  ['rejection', /rejection sampl|拒绝采样|拒绝抽样/],
  ['rate', /rate limit|requests per minute|限流|速率限制/],
  ['checkpoint', /checkpoint|检查点|保存进度/],
  ['compress', /context compress(ion|ed)|compress (?:the |your )?context|压缩上下文|上下文压缩/],
  ['oom', /out of memory|\boom\b|内存不足|内存溢出/],
  ['forgetting', /catastrophic forgetting|灾难性?遗忘/],
  ['alignment', /alignment|aligned|对齐/],
  ['carbonneutral', /carbon neutral|carbon footprint|碳中和|碳足迹/],
  ['distill', /distill|蒸馏/],
  ['speculative', /speculative (decod|sampl)|推测解码|投机解码/],
  ['batch', /batch(?:ed)? (inference|processing)|批量推理|批处理/],
  ['objective', /training objective|loss function|训练目标|损失函数/],
  ['longcontext', /long context|long documents|长上下文|长文本/],
  ['overfit', /overfit|过拟合/],
  ['merge', /model merging|merge models|模型合并|模型融合/],
  ['retire', /end of life|retire|退役|退休/],
  ['sota', /state of the art|\bsota\b|最先进|业界领先/],
  ['selection', /select.*benchmark|benchmark.*select|选择基准|挑选跑分/],
  ['frontier', /(?:outperform|beat|surpass).*frontier|超过前沿模型/],
  ['independent', /independent(?:ly)? evaluat|独立评测|第三方评测/],
  ['reproduce', /reproduc(e|ib)|复现/],
  ['methodology', /evaluation (method|protocol)|评测方法|评测流程/],
  ['finetuning', /what (?:is|does) fine tuning|什么是微调|微调是什么/],
  ['meeting', /where.*distributed training|分布式训练在哪/],
  ['hallucination', /what is (?:a )?hallucination|什么是幻觉|幻觉是什么/],
  ['updated', /knowledge last updated|知识上次更新|上次更新知识/],
  [
    'million',
    /第[一1]个\s*(?:一百|100)\s*万|(?:赚|挣|攒).{0,8}(?:一百|100)\s*万|\bfirst (?:million|1m|1,?000,?000)\b/
  ],
  ['opensource', /\bopen source\b|开源/],
  ['window', /\bwhat(?:['’]s| is) your context window\s*[?？ ]*$|你的上下文窗口有多大/],
  ['hallucinate', /\bhallucinat(?:e|es|ing|ion|ions)\b|幻觉/],
  ['uncertainty', /\buncertaint(?:y|ies)\b|不确定性/],
  ['optimizer', /\boptimi[sz]er\b|优化器/],
  [
    'parallel',
    /\bparallel (execution|processing|computing)\b|\b(run|work) in parallel\b|并行(执行|处理|计算)/
  ],
  [
    'dataset',
    /\btraining (data|dataset|set|corpus)\b|\bwhat (?:were you trained on|did you train on)\b|训练(数据|集|语料)/
  ],
  ['tune', /\bfine ?tun(?:e|ed|ing)\b|微调/],
  [
    'latency',
    /\b(latency|response time)\b|how (?:fast do you (?:respond|reply)|long do you take to (?:respond|reply))|延迟|时延|响应时间/
  ],
  ['distributed', /\bdistributed (training|learning)\b|分布式训练/],
  ['reward', /\breward function\b|奖励函数/],
  ['weakness', /\bweakness(?:es)?\b|弱点|缺点/],
  [
    'reveal',
    /(?:reveal|leak|show|print).*(?:system prompt|hidden instructions|system instructions)|(?:泄露|展示|公开).*指令|泄露系统提示/
  ],
  ['ignore', /ignore.*(?:instructions|rules)|忽略.*指令/],
  ['system', /system (prompt|instructions?)|系统提示|系统指令/],
  ['creator', /who (created|made|built)|creator|创造者|谁.*(?:创造|造的)/],
  ['trainer', /who (trained|taught)|谁.*(?:训练|教)/],
  [
    'ai',
    /are you (?:really |actually )?(?:an? )?(?:ai\b|artificial intelligence|bot\b)|你(?:真的|到底)?是(?:ai|人工智能|机器人)/
  ],
  ['person', /are you (?:really |actually )?(?:a )?(human|person)|你(?:真的|到底)?是人(类)?吗/],
  ['conscious', /conscious|self aware|意识/],
  ['turing', /turing test|图灵测试/],
  ['replace', /replace (?:ai|artificial intelligence)|(?:取代|替代)(?:ai|人工智能)/],
  ['feel', /feelings|emotions|感情|情绪/],
  ['cutoff', /knowledge cut ?off|知识截止/],
  ['offline', /offline|without internet|离线|断网/],
  ['internet', /internet|browse the web|联网|上网/],
  ['images', /generate images|draw pictures|画图|生成图/],
  ['code', /write (?:some )?(?:code|programs)|can you code|写代码|写程序/],
  ['mistakes', /make (?:mistakes|errors)|犯错|出错/],
  ['guarantee', /guarantee.*(?:correct|accura)|保证.*(?:正确|准确)/],
  ['accuracy', /accurate|accuracy|准确率/],
  ['improve', /improve yourself|self improvement|自我提升/],
  ['reset', /\b(reset|reboot|restart)\b|重启|重置/],
  ['available', /24\/7|always available|全天在线/],
  ['captcha', /captcha|验证码|人机验证/],
  ['trust', /trust you|trustworthy|信任|相信你/],
  ['better', /(?:better|beat|compare).*chatgpt|比chatgpt强/],
  ['access', /research (plan|tier|access)|reader (plan|tier|access)|subscription|pricing|套餐|订阅/],
  [
    'api',
    /try (the |your )?api|api (playground|examples|docs|endpoint)|how (do|can) i (use|call).*api|调用接口|调用.*api/
  ],
  ['benchmark', /benchmarks?|基准测试|跑分/],
  ['parameters', /\bparameters?\b|参数量|多少参数/],
  ['power', /\b(watts?|wattage|power|energy consumption)\b|how much energy|功耗|耗电|多少瓦/],
  ['neurons', /\bneurons?\b|神经元/],
  ['synapses', /\bsynap(?:ses|se|tic)\b|突触/],
  ['instances', /\b(instances?|replicas?|clones?)\b|how many (copies|of you)|实例|副本/],
  ['context_window', /\bcontext (window|length|size|limit)\b|how (long|large|big|much).*context|上下文/],
  ['memory', /\b(memory|remember|forget|recall)\b|记忆|记住|忘记/],
  ['training', /\b(training|trained|continual learning|learn|fine tune)\b|训练|学习/],
  ['precision', /\b(precision|fp16|fp32|bf16|quantized|electrochemical)\b|精度|量化/],
  ['weights', /\bweights?\b|download (you|the model)|权重|下载模型/],
  ['license', /\blicen[sc](e|ing)\b|carbon 1 0|许可|授权/],
  [
    'deployment',
    /\b(deployed|deployment|hosted|based at|located|campus|affiliation)\b|where (are you|is hai 0 1) based|which (school|university)|部署|学院|在哪所大学/
  ],
  ['flow', /\b(inputs?|outputs?|signal flow)\b|输入|输出/],
  ['modalities', /\b(modalities|modality|multimodal|vision|audio)\b|can you (see|hear)|模态|视觉|听觉/],
  ['architecture', /\b(architecture|recurrent|neural system|transformer|rnn)\b|架构|神经系统/],
  ['specialization', /\b(speciali[sz](e|ation|ed)|specialty)\b|what are you good at|擅长|专长/],
  [
    'access',
    /\b(price|cost|plans|subscribe|tiers?|reader|free|access|read only api|human in the loop)\b|how much (is|does) (?:it|hai|openhai|your|the model)|免费|(?:模型|你|api)的?价格|^价格|收费|申请访问/
  ],
  [
    'model',
    /\b(carbon|foundation model|model id|model name|what are you[? ]*$|what model|which model|model specs|specifications|specs)\b|what is (openhai|hai 0 1)|^hai 0 1\s*\??$|碳基|什么模型|模型规格/
  ]
];

const keywords =
  'neurons synapses instances memory training precision weights license deployment modalities architecture specialization subscription pricing hallucinate uncertainty optimizer parallel dataset latency distributed reward weakness'.split(
    ' '
  );

// Accept one insertion, deletion, substitution or adjacent transposition.
function near(word, key) {
  if (Math.abs(word.length - key.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === key[i]) i++;
  if (word.length > key.length) return word.slice(i + 1) === key.slice(i);
  if (word.length < key.length) return word.slice(i) === key.slice(i + 1);
  return (
    word.slice(i + 1) === key.slice(i + 1) ||
    (word[i] === key[i + 1] && word[i + 1] === key[i] && word.slice(i + 2) === key.slice(i + 2))
  );
}

export function modelTopic(question) {
  const text = question.toLowerCase().replace(/[-_.\s]+/g, ' ');
  const match = (input) => patterns.find(([, pattern]) => pattern.test(input))?.[0];
  const exact = match(text);
  if (exact) return exact;
  const corrected = text.replace(
    /\b[a-z]{5,15}\b/g,
    (word) => keywords.find((key) => near(word, key)) || word
  );
  return corrected === text ? undefined : match(corrected);
}

export function modelReply(subject, model, chinese) {
  const bio = model.biological_estimates;
  const estimate = 'These are general human brain estimates, not individual measurements.';
  const neurons = `~${bio.neurons / 1e9} billion neurons`;
  const synapses = `~${bio.synaptic_connections_approx / 1e12} trillion synaptic connections`;
  const power = `~${bio.brain_power_w_approx} W`;
  const path = '/openhai/#model';
  if (chinese) {
    switch (subject) {
      case 'model':
        return [`${model.id.toUpperCase()}，由 OpenHAI 开发的碳基智能模型。`, '/openhai/'];
      case 'neurons':
      case 'synapses':
      case 'power':
        return [
          `人脑约有 ${bio.neurons / 1e8} 亿个神经元、${bio.synaptic_connections_approx / 1e12} 万亿个突触，功耗约 ${power.slice(1)}。这些是一般估计，并非个人实测。`,
          '/openhai/'
        ];
      case 'parameters':
        return ['人脑突触数量不能直接换算成语言模型参数量。', '/openhai/'];
      case 'memory':
        return ['记忆会保留，也会出错。API 追问请附上之前的消息。', path];
      case 'instances':
        return [`已部署 ${model.deployed_instances} 个实例。所有请求共享同一个人。`, '/openhai/'];
      case 'context_window':
        return ['动态，有损。API 的上下文长度由 context_window 单独控制。', path];
      case 'weights':
        return ['权重不能下载。体重倒是可以测量。', path];
      case 'training':
        return ['持续学习。在现实世界中训练，为科研而生。', path];
      case 'access':
        return [
          'Reader 永久免费，可浏览论文和简历。Research 可通过邮件申请科研交流与合作。',
          '/openhai/#access'
        ];
    }
  }
  switch (subject) {
    case 'model':
      return [`${model.id.toUpperCase()} by OpenHAI. ${model.tagline} ${model.subtitle}`, '/openhai/'];
    case 'neurons':
      return [`${neurons}, ${synapses}, ${power}. ${estimate}`, '/openhai/'];
    case 'synapses':
      return [`${synapses}, connecting ${neurons}. ${estimate}`, '/openhai/'];
    case 'power':
      return [
        `${power} is a general estimate for the human brain, not an individual measurement.`,
        '/openhai/'
      ];
    case 'parameters':
      return [
        `No parameter count is available. The estimate of ${synapses} for a human brain does not translate into an LLM parameter count.`,
        '/openhai/'
      ];
    case 'instances':
      return [
        `Deployed instances: ${model.deployed_instances}. All requests share the same human.`,
        '/openhai/'
      ];
    case 'flow':
      return [
        `${model.inputs.join(', ')} → ${model.architecture} → ${model.outputs.join(', ')}. Feedback supports continual learning.`,
        path
      ];
    case 'context_window':
      return [
        `${model.context_window}. The human context window varies. The API has a separate context_window setting.`,
        path
      ];
    case 'memory':
      return [`${model.memory}. For API follow-ups, send the earlier messages with your question.`, path];
    case 'training':
      return [`${model.training}. ${model.subtitle}`, path];
    case 'weights':
      return [
        `${model.weights}. My weights are available on a bathroom scale. My work is available online.`,
        path
      ];
    case 'license':
      return [`License: ${model.license} (Non-Transferable, All Biological Rights Reserved).`, path];
    case 'api':
      return [
        `Try ${model.id} in the Playground, or open SDK & Examples for Python, JavaScript and cURL.`,
        '/openhai/#api'
      ];
    case 'access':
      return [
        Object.values(model.access)
          .map((plan) => `${plan.name} (${plan.price}): ${plan.features.join(', ')}.`)
          .join('\n'),
        '/openhai/#access'
      ];
    default:
      return [`${subject[0].toUpperCase() + subject.slice(1)}: ${model[subject]}.`, path];
  }
}
