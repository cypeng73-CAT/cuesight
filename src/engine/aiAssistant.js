import {measures} from './trainingLog.js';
/**
 * CueSight AI 助教 — 浏览器直连大模型（BYOK：用户自带 API Key）
 *
 * 所有请求均由用户浏览器直接发往所选服务商，不经过任何 CueSight 服务器。
 * 支持 OpenAI 兼容的 /chat/completions 接口（OpenAI / DeepSeek / 通义千问 / 智谱 / Kimi / 硅基流动 / 自定义）
 * 以及 Anthropic /v1/messages 接口。
 */

export const AI_SETTINGS_STORAGE_KEY = 'cuesight.ai.settings.v1';
export const AI_REPORT_STORAGE_KEY = 'cuesight.ai.report.v1';

export const AI_PROVIDERS = [
  {
    id: 'deepseek',
    name: 'DeepSeek 深度求索',
    apiStyle: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    hint: '中文表达自然，价格低，适合日常复盘报告',
  },
  {
    id: 'qwen',
    name: '通义千问（阿里云百炼）',
    apiStyle: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    keyUrl: 'https://bailian.console.aliyun.com/',
    hint: '使用百炼 OpenAI 兼容模式接口',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    apiStyle: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    models: ['glm-4-flash', 'glm-4-air', 'glm-4-plus'],
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    hint: 'GLM 系列模型，flash 版本响应快',
  },
  {
    id: 'moonshot',
    name: 'Kimi 月之暗面',
    apiStyle: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
    models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-latest'],
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    hint: '长文本理解好',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    apiStyle: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
    keyUrl: 'https://platform.openai.com/api-keys',
    hint: '需要能够访问 OpenAI API 的网络环境',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    apiStyle: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    models: [
      'deepseek-ai/DeepSeek-V3',
      'deepseek-ai/DeepSeek-R1',
      'Qwen/Qwen3-8B',
    ],
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
    hint: '一个 Key 可调用多个开源模型',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    apiStyle: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-5-6',
    models: ['claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-opus-5-5'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    hint: '浏览器直连需允许 dangerous-direct-browser-access（已自动附带）',
  },
  {
    id: 'custom',
    name: '自定义（OpenAI 兼容）',
    apiStyle: 'openai',
    baseUrl: '',
    defaultModel: '',
    models: [],
    keyUrl: '',
    hint: '填写任意 OpenAI 兼容接口地址，通常以 /v1 结尾',
  },
];

export function getAiProvider(providerId) {
  return AI_PROVIDERS.find((p) => p.id === providerId) || AI_PROVIDERS[AI_PROVIDERS.length - 1];
}

export function createDefaultAiSettings() {
  const p = getAiProvider('deepseek');
  return {
    providerId: p.id,
    providerName: p.name,
    apiStyle: p.apiStyle,
    baseUrl: p.baseUrl,
    model: p.defaultModel,
    apiKey: '',
    remember: false,
  };
}

export function normalizeAiSettings(raw) {
  const base = createDefaultAiSettings();
  if (!raw || typeof raw !== 'object') return base;
  const provider = getAiProvider(raw.providerId || base.providerId);
  return {
    providerId: provider.id,
    providerName: raw.providerName || provider.name,
    apiStyle: raw.apiStyle === 'anthropic' || provider.apiStyle === 'anthropic' ? raw.apiStyle || provider.apiStyle : 'openai',
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : provider.baseUrl,
    model: typeof raw.model === 'string' ? raw.model : provider.defaultModel,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : '',
    remember: raw.remember === true,
  };
}

export function isAiConfigured(settings) {
  return Boolean(
    settings && String(settings.apiKey || '').trim() && String(settings.baseUrl || '').trim() && String(settings.model || '').trim()
  );
}

export function loadAiSettings() {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return normalizeAiSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveAiSettings(settings) {
  try {
    const normalized = normalizeAiSettings(settings);
    if (normalized.remember) {
      localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } else {
      // 不落盘密钥：只记住服务商与模型等非敏感配置
      localStorage.setItem(
        AI_SETTINGS_STORAGE_KEY,
        JSON.stringify({ ...normalized, apiKey: '', remember: false })
      );
    }
    return true;
  } catch {
    return false;
  }
}

export function loadAiReport() {
  try {
    const raw = localStorage.getItem(AI_REPORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.text === 'string' && parsed.text ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAiReport(record) {
  try {
    if (!record) localStorage.removeItem(AI_REPORT_STORAGE_KEY);
    else localStorage.setItem(AI_REPORT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

/* ------------------------------------------------------------------ */
/*  Prompt building                                                    */
/* ------------------------------------------------------------------ */

const SEVERITY_LABEL = { high: '重点纠正', medium: '细节优化', good: '动作标杆' };

export const AI_SYSTEM_PROMPT = [
  '你是「CueSight 杆感实验室」的首席台球出杆生物力学教练，擅长用运动生物力学与职业训练体系（中式台球 / 斯诺克 / 美式九球）指导爱好者。',
  '你会收到一份由浏览器端 MediaPipe 骨骼追踪测算出的出杆数据（JSON），以及球员自述的实战情况。请严格遵守：',
  '1. 只基于给定数据与通用台球训练知识作答，引用具体数值作为依据；数据不足以判断时直接说明，不编造数据。',
  '2. 训练建议必须能在普通球房独立完成，写清练法、组数/次数与通关标准。',
  '3. 语气专业、克制、鼓励式，不使用夸张营销词。',
  '4. 使用简体中文，以 Markdown 输出（## 小标题、- 列表、**加粗** 重点），不要输出代码块，不要开场寒暄，直接给出内容。',
].join('\n');

/**
 * 将一次分析结果压缩为结构化上下文，既保留关键实测值，又避免把整条逐帧时间线塞给模型。
 */
export function buildCoachContext({ report, plan }) {
  if (!report) return null;
  const m = report.metrics;

  const context = {
    指标解读: measures(m).map(x=>[x.label,x.value,x.target,x.state]),
    持杆手: report.meta?.gripSideLabel || '未识别',
    综合评分: report.overallScore,
    评级: `${report.rankBadge.grade}级 · ${report.rankBadge.label}`,
    综合评语: report.rankBadge.summary,
    六维雷达: report.radar.map((r) => ({ 维度: r.label, 得分: r.score, 实测: r.valueText })),
    关键实测指标: {
      触球瞬间小臂夹角: `${m.forearmAngleAtImpact}°（偏离垂直 ${m.forearmDeviationDeg > 0 ? '+' : ''}${m.forearmDeviationDeg}°，理想 88°~92°）`,
      触球前大臂下沉: `${Math.abs(m.preImpactElbowDropCm).toFixed(1)} cm（送杆后 ${Math.abs(m.postImpactElbowDropCm).toFixed(1)} cm，理想触球前 ≤1.0 cm）`,
      击球期头部起伏: `${m.headBobCm.toFixed(1)} cm（理想 <0.8 cm）`,
      后摆顶点停顿: `${m.pauseDurationSec.toFixed(2)} s（运杆 ${m.warmUpStrokes} 次，理想 0.18~0.45 s）`,
      峰值出杆速度: `${m.peakSpeedMS.toFixed(2)} m/s`,
      触球速度保持率: `${m.velAtImpactRatio}%（理想 ≥88%，过低说明触球前减速“点球”）`,
      后摆拉杆长度: `${m.backswingLengthCm} cm`,
      送杆延伸距离: `${m.followThroughCm.toFixed(1)} cm（理想 10~18 cm）`,
      送杆期球杆仰角漂移: `${m.cuePitchDriftDeg > 0 ? '+' : ''}${m.cuePitchDriftDeg}°`,
    },
    系统诊断: report.diagnostics.map((d) => ({
      级别: SEVERITY_LABEL[d.severity] || d.severity,
      问题: d.title,
      影响: d.impact,
      建议训练: d.drill,
    })),
  };

  if (plan) {
    context.训练计划 = {
      球员画像: `${plan.profileSummary.gameLabel} · ${plan.profileSummary.levelLabel} · ${plan.profileSummary.scheduleLabel}`,
      阶段核心: plan.profileSummary.focusTag,
      教练会诊: plan.calibrationNote,
      痛点归因: plan.rootCauseInsights,
      单次课表: plan.sessionBlocks.map((b) => ({
        阶段: b.phase,
        时长分钟: b.durationMin,
        课目: b.title,
        通关标准: b.passCriteria,
        数据目标: b.metricTarget,
      })),
      四周路线: plan.fourWeekRoadmap.map((w) => ({
        周次: w.week,
        主题: w.theme,
        目标: w.goal,
        考核点: w.checkpoint,
      })),
    };
  }

  return context;
}

export const AI_QUICK_PROMPTS = [
  { id: 'report', label: '完整体检报告', question: '' },
  { id: 'head_elbow', label: '抬头 / 掉肘怎么改？', question: '重点分析我抬头和提前掉大臂的问题，给出纠正顺序和练习方法。' },
  { id: 'power', label: '发力不脆怎么办？', question: '我的发力是否通透？如何改善出杆速度与穿透力？' },
  { id: 'week', label: '未来一周怎么练？', question: '请帮我制定未来一周的具体训练安排，每次 45 分钟左右，能在普通球房完成。' },
  { id: 'draw', label: '低杆 / 定杆建议', question: '结合我的出杆数据，低杆和定杆打不好可能是什么原因？应该怎么练？' },
];

const REPORT_TEMPLATE = [
  '请生成一份《AI 复盘报告》，严格按以下结构输出：',
  '## 一句话结论',
  '用 2~3 句话概括整体水平、最突出的优点和最需要优先解决的问题。',
  '## 数据解读',
  '- **强项**：得分 ≥ 80 或被评为「动作标杆」的维度，引用实测数据说明为什么好。',
  '- **短板**：得分 < 70 或被评为「重点纠正」的维度，引用实测数据说明问题所在。',
  '## 优先纠正清单',
  '按优先级列出 2~3 个最值得先改的问题，每条写明：问题现象 → 数据依据 → 纠正要领。',
  '## 未来 7 天训练处方',
  '给出 3~4 次可执行的训练安排（每次 30~60 分钟），与已有训练计划衔接，写明练法、组数和通关标准。',
  '## 复测关注点',
  '下次拍视频复测时最该盯住的 2~3 个数据指标及目标值。',
].join('\n');

export function buildCoachUserPrompt({ context, question }) {
  const dataJson = JSON.stringify(context, null, 2);
  const q = String(question || '').trim();
  if (q) {
    return [
      '以下是我最近一次出杆的视频分析数据（JSON）：',
      '```json',
      dataJson,
      '```',
      '',
      `我的问题：${q}`,
      '',
      '请结合上面的数据回答我的问题，先给结论，再给数据依据；最后给出 1~2 个可以立刻照做的训练动作（含组数与通关标准）。',
    ].join('\n');
  }
  return [
    '以下是我最近一次出杆的视频分析数据（JSON）：',
    '```json',
    dataJson,
    '```',
    '',
    REPORT_TEMPLATE,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/*  Transport                                                          */
/* ------------------------------------------------------------------ */

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function buildAiEndpoint(settings) {
  const base = normalizeBaseUrl(settings.baseUrl);
  if (!base) return '';
  if (settings.apiStyle === 'anthropic') {
    if (/\/messages$/.test(base)) return base;
    if (/\/v1$/.test(base)) return `${base}/messages`;
    return `${base}/v1/messages`;
  }
  if (/\/chat\/completions$/.test(base)) return base;
  return `${base}/chat/completions`;
}

function describeHttpError(status, detail) {
  const map = {
    400: '请求参数有误（可能是模型名称不正确）',
    401: 'API Key 无效或已过期',
    402: '账户余额不足，请前往服务商控制台充值',
    403: '没有访问该模型的权限（请检查 Key 或模型是否已开通）',
    404: '接口地址或模型名称不存在',
    408: '请求超时，请稍后重试',
    429: '请求过于频繁或额度已用尽，请稍后再试',
    500: 'AI 服务暂时不可用，请稍后重试',
    502: 'AI 服务网关错误，请稍后重试',
    503: 'AI 服务繁忙，请稍后重试',
  };
  const base = map[status] || `AI 服务返回错误（HTTP ${status}）`;
  return detail ? `${base}：${detail}` : base;
}

async function readErrorDetail(resp) {
  try {
    const text = await resp.text();
    if (!text) return '';
    try {
      const json = JSON.parse(text);
      return (
        json?.error?.message ||
        json?.message ||
        json?.error?.msg ||
        json?.msg ||
        (typeof json?.error === 'string' ? json.error : '') ||
        ''
      );
    } catch {
      return text.slice(0, 160);
    }
  } catch {
    return '';
  }
}

/**
 * 流式调用大模型。返回完整文本，同时通过 onDelta 逐段回调增量内容。
 */
export async function streamAiCompletion({ settings, system, user, onDelta, signal, maxTokens = 2000 }) {
  if (!settings?.apiKey) throw new Error('请先填写 API Key');
  if (!normalizeBaseUrl(settings.baseUrl)) throw new Error('请先填写接口地址（Base URL）');
  if (!String(settings.model || '').trim()) throw new Error('请先填写模型名称');

  const endpoint = buildAiEndpoint(settings);
  const isAnthropic = settings.apiStyle === 'anthropic';
  const headers = { 'Content-Type': 'application/json' };
  let body;

  if (isAnthropic) {
    headers['x-api-key'] = settings.apiKey.trim();
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    body = {
      model: settings.model.trim(),
      max_tokens: maxTokens,
      stream: true,
      system,
      messages: [{ role: 'user', content: user }],
    };
  } else {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
    body = {
      model: settings.model.trim(),
      stream: true,
      temperature: 0.6,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
  }

  let resp;
  try {
    resp = await fetch(endpoint, {
      redirect: 'error',
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error(
      '无法连接到 AI 服务：请检查网络与接口地址是否正确，或该服务商是否允许浏览器直连（CORS）。'
    );
  }

  if (!resp.ok) {
    const detail = await readErrorDetail(resp);
    throw new Error(describeHttpError(resp.status, detail));
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  // 非流式 JSON 响应（部分兼容服务会忽略 stream 参数）
  if (contentType.includes('application/json')) {
    const data = await resp.json();
    const text = isAnthropic
      ? (data?.content || [])
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('')
      : data?.choices?.[0]?.message?.content || '';
    if (!text) {
      throw new Error(data?.error?.message || 'AI 服务没有返回内容，请检查模型名称是否可用。');
    }
    onDelta?.(text);
    return text;
  }

  // SSE 流式响应
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';

  const handleLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(':') || line.startsWith('event:')) return;
    if (!line.startsWith('data:')) return;

    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;

    let json;
    try {
      json = JSON.parse(payload);
    } catch {
      return;
    }

    if (isAnthropic) {
      if (json.type === 'error') {
        throw new Error(json.error?.message || 'AI 服务返回错误');
      }
      if (json.type === 'content_block_delta' && json.delta?.type === 'text_delta' && json.delta.text) {
        full += json.delta.text;
        onDelta?.(json.delta.text);
      }
      return;
    }

    if (json.error) {
      throw new Error(json.error?.message || 'AI 服务返回错误');
    }
    const chunk = json.choices?.[0]?.delta?.content ?? '';
    if (chunk) {
      full += chunk;
      onDelta?.(chunk);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const l of lines) handleLine(l);
    }
    if (buffer) handleLine(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }

  if (!full.trim()) {
    throw new Error('AI 服务没有返回内容，请检查模型名称是否可用，或稍后重试。');
  }
  return full;
}

export async function testAiConnection(settings) {
  const text = await streamAiCompletion({
    settings,
    system: '你是一个连接测试助手，只需按要求简短回复。',
    user: '请只回复两个字：正常',
    maxTokens: 16,
  });
  return text.trim();
}
