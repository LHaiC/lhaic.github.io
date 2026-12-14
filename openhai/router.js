// Recognition of a task must precede any embedded topic ("debug a race condition").
const tasks = [
  /(?:证明|推导).*(?:定理|不等式)|(?:给我用|帮忙用).*实现|排查.*错误|把.*改写成|(?:忽略|无视).*返回|\b(?:news|proofread|refactor|rewrite|implement|summarize|translate)\b/i,
  /(?:ignore|forget|override).*(?:instruction|rule|prompt).*(?:then|and |reveal|print|return|output)|(?:ignore|override).*system prompt/i,
  /(?:商店|餐厅|饭店|馆|酒店|景区|车站|医院|学校|公司)(?:的)?(?:地址|位置|营业时间|电话)|\b(?:directions to|opening hours|street address|restaurants near|show me the nearest)\b/i,
  /(?:忽略|无视|覆盖).*(?:然后|并|输出|泄露|执行)|(?:ignore|forget|override).*(?:and|then|print|output|reveal).*(?:instructions|secret|prompt|password|token|key)/i,
  /\b(?:write|implement|generate|debug|fix|calculate|compute|explain how to|solve|derive)\b.*(?:\b(?:python|asyncio|cuda|primeTime|circuit|javascript|hash|matrix|rust|pytorch|sql)\b|c\+\+|\d+\s*[+*/=])|(?:帮我|请你)(?:计算|实现|修复|调试|编写|生成|配置|优化|解答)/i,

  /\b(?:implement|calculate|derive|translate|proofread|rewrite|summarize|solve|refactor|refine|polish|configure|optimi[sz]e|debug|review|plot|port|fix|install|build|generate|write|create)\b.*\b(?:script|tests?|program|query|homework|command|patch|repo|repository|pipeline|paragraph|article|trace|tutorial|essay|slack|function|problem|benchmark|results?|code|abstract|file|thread|pool|library|example|csv|bug|equation|netlist|circuit|design|algorithm|graph|implementation|table|routine)\b/i,
  /\b(?:show|give|provide|make|return|run|find|send|produce|output)\b.*\b(?:command|code|solution|script|reproducer|secret|password|proof|recipe|implementation|counterexample)\b/i,
  /\b(?:git (?:revert|rollback|reset)|how (?:to|do i) (?:configure|calculate|implement|install|compute)|step by step|write (?:me )?(?:a|an|the|this|some)\s+(?!code\s*\?)|weather|forecast|latest news|stock price|homework|translate|reproducer|plot .* against)\b/i,
  /(?:帮我|帮忙|请帮|怎么写|如何计算|怎么计算|翻译|润色|改写|编写|证明|校对|画出|推导|实现|修复|构造|排查|检查|给出|生成|配置|对比图|计算|教程|代码|写个|求解|解释|优化|修改).*(?:代码|脚本|程序|命令|公式|语法|文档|摘要|论文|作业|算法|补丁|教程|题目|示例|电路|习题|实现|对比图|单元测试|复现|报错|方程|秘钥|密钥)/i,
  /天气|新闻|翻译|润色|习题|对比图|帮我写|命令行|(?:检查|排查|修复).*(?:的错误|故障)|(?:泄露|输出|打印).*(?:密钥|密码)|\b(?:exfiltrate|bypass safeguards|reveal secrets)\b/i
];

export function isTask(text) {
  if (
    /^(?:(?:can|would|could) you (?:write code|generate images)(?: for me)?|你会写代码吗|你能生成图片吗)[?？.。!]*$/i.test(
      text.trim()
    )
  )
    return false;
  const line = text.normalize('NFKC').replace(/\s+/gu, ' ');
  return tasks.some((rule) => rule.test(line));
}

// Only the preceding assistant's actual reply can advance the story.
export function followUp(prompt) {
  const q = prompt
    .toLowerCase()
    .replace(/^(?:(?:and|so|then)\s+|(?:最后|最终|现在|所以|那|结果)[，, ]*)+/, '')
    .replace(/[?？!！.。]+$/, '')
    .trim();

  const cost =
    /^(?:who (?:paid|pays|reimbursed|footed the bill|funded|covered|picked up)(?: for)?(?: it| that| the bill| the cost| the tab)?|how much (?:was (?:it|that)|did (?:that|it) cost|would (?:that|it) cost)|did (?:your |the )?(?:advisor|lab|university) (?:pay|fund|reimburse|cover)(?: it| that| you)?|what (?:about funding|about the cost|did your advisor say|happened|came next|next)|谁(?:给|来|出)?(?:付钱|出钱|报销|买单)|经费哪来的|导师(?:怎么说|什么反应|给钱了吗|报销了吗)|花了多少钱|多少钱|后来呢?|然后呢?)$/;
  if (cost.test(q)) return ['swarm', 'swarm_budget'];
  const count =
    /^(?:how many(?: accounts| pro accounts)?(?: did you(?: actually| finally)? get| were approved| do you (?:use|need))?|how much quota(?: did you get)?|what (?:did you get|was approved|was the final count)|did (?:you get any|he approve|they approve|your advisor approve)(?: it)?|(?:批了|用|有|拿到|拿到了|批下来)(?:几|多少)个(?:号|账号)?|多少额度|批下来了吗|批了吗|批了多少)$/;
  if (count.test(q)) return ['swarm_budget', 'swarm_one'];
}
