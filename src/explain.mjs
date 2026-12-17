// FabGate explain —— 把核验结果交给大模型生成中文整改建议（可选层；核心核验逻辑保持纯规则、零网络）
// 兼容 OpenAI Chat Completions 协议的任意厂商；不依赖第三方 SDK。
import { verifyPaths } from './mcp.mjs';

export const PROVIDERS = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyEnv: 'DEEPSEEK_API_KEY' },
  qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', keyEnv: 'DASHSCOPE_API_KEY' },
  moonshot: { baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k2-0905-preview', keyEnv: 'MOONSHOT_API_KEY' },
  zhipu: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', keyEnv: 'ZHIPU_API_KEY' },
  minimax: { baseUrl: 'https://api.minimaxi.com/v1', model: 'MiniMax-Text-01', keyEnv: 'MINIMAX_API_KEY' }
};

const SYSTEM_PROMPT = [
  '你是资深硬件/PCBA 工程师，熟悉嘉立创EDA 专业版导出的 BOM、贴片坐标（Pick&Place）与网表，以及 SMT 贴片生产。',
  '用户给你 FabGate「发板前闸门」对三件套做一致性核验后的 JSON（检查项 V0–V6：位号标注、位号对齐、封装一致、数量一致、极性角度、板外坐标、工程意图）。',
  '请用简洁中文输出「整改清单」：',
  '1) 只针对 JSON 里出现的 ERROR / WARN，按严重度排序（ERROR 在前）；每条一行，以「- 位号（或对象）：动作」开头，说明改哪份文件、改成什么；',
  '2) 不要编造 JSON 里没有的位号、封装或数据；不确定时写「人工确认」；',
  '3) 最多 8 条；不要复述完整报告，不要输出代码块或客套话。',
  '4) 最后另起一行，用一句话给出结论（能否发板 / 还需补什么）。'
].join('\n');

export function summarizeForModel(json) {
  const clip = (value, depth = 0) => {
    if (Array.isArray(value)) {
      const list = value.slice(0, 12).map((v) => clip(v, depth + 1));
      if (value.length > 12) { list.push(`…(共 ${value.length} 条)`); }
      return list;
    }
    if (value && typeof value === 'object') {
      const out = {};
      for (const k of Object.keys(value)) { out[k] = clip(value[k], depth + 1); }
      return out;
    }
    return value;
  };
  const payload = {
    verdict: json.verdict,
    summary: json.summary,
    issues: (json.issues || []).map((it) => ({
      check: it.check,
      severity: it.severity,
      message: it.message,
      detail: it.detail ? clip(it.detail) : null
    }))
  };
  return JSON.stringify(payload, null, 2);
}

export function resolveProvider(opts = {}) {
  const providerKey = String(opts.provider || 'deepseek').toLowerCase();
  const preset = PROVIDERS[providerKey] || null;
  const baseUrl = opts.baseUrl || (preset && preset.baseUrl);
  const model = opts.model || (preset && preset.model);
  const keyEnv = opts.apiKeyEnv || (preset && preset.keyEnv) || 'OPENAI_API_KEY';
  const apiKey = opts.apiKey || process.env[keyEnv] || '';
  if (!baseUrl) { throw new Error(`未知 provider：${providerKey}，请用 --base-url 指定 OpenAI 兼容地址`); }
  if (!model) { throw new Error('缺少模型名，请用 --model 指定'); }
  if (!apiKey) { throw new Error(`未找到 ${keyEnv} 环境变量；请设置它或用 --api-key/--api-key-env 传入`); }
  return { provider: providerKey, baseUrl, model, apiKey, keyEnv };
}

export async function callOpenAICompatible({ baseUrl, apiKey, model, userPrompt, timeoutMs = 90000 }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      stream: false,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  let data = null;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`响应不是 JSON：${text.slice(0, 200)}`); }
  const choice = data && data.choices && data.choices[0];
  const content = choice && choice.message ? String(choice.message.content || '') : '';
  if (!content.trim()) { throw new Error('模型返回内容为空'); }
  return {
    content: content.trim(),
    model: (data && data.model) || model,
    usage: data && data.usage ? data.usage : null
  };
}

export async function explainWithModel(verifyArgs, opts = {}) {
  const cfg = resolveProvider(opts);
  const verified = verifyPaths(verifyArgs);
  const prompt = summarizeForModel(verified.json);
  const reply = await callOpenAICompatible({
    baseUrl: cfg.baseUrl,
    apiKey: cfg.apiKey,
    model: cfg.model,
    userPrompt: prompt
  });
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    requestedModel: cfg.model,
    model: reply.model,
    usage: reply.usage,
    verdict: verified.result.verdict,
    suggestion: reply.content
  };
}