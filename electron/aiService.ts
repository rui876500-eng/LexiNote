import { safeStorage } from 'electron';
import { parseAIResponse } from '../src/shared/termLogic';
import {
  AIGenerateRequest,
  AIGenerateResult,
  AISettingsPublic,
  AISettingsSaveInput,
} from '../src/shared/types';
import { GlossaryFileStore, StoredAIConfig } from './store';

const SYSTEM_PROMPT = [
  '你是一位擅长把专业术语讲成“人话”的知识整理助手。',
  '用户会提供一个专业名词（以及可能所属的领域），请严格输出一个 JSON 对象，不要包含多余寒暄。',
  'JSON 字段要求：',
  '1. "zhTranslation": 准确、通行、简洁的中文译名（若原词本身是中文，则给出最标准简明的中文概念名）。',
  '2. "plainExplanation": 用 2~4 句极通俗的大白话解释这个概念到底是什么，优先附带一个贴近日常生活的简短类比；不要用另一个生僻术语去解释它。',
  '3. "noteSuggestion": 一句简短的补充备注（例如常见出现场景或最容易混淆的点，35 字以内）。',
  '只输出合法 JSON，格式如：{"zhTranslation":"...","plainExplanation":"...","noteSuggestion":"..."}',
].join('\n');

function decryptApiKey(ai: StoredAIConfig): string {
  if (ai.encryptedApiKeyBase64 && safeStorage.isEncryptionAvailable()) {
    try {
      const buf = Buffer.from(ai.encryptedApiKeyBase64, 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return '';
    }
  }
  return ai.plainApiKeyFallback ?? '';
}

export function getPublicAISettings(store: GlossaryFileStore): AISettingsPublic {
  const { ai } = store.readConfig();
  const hasKey = Boolean(ai.encryptedApiKeyBase64 || ai.plainApiKeyFallback);
  return {
    enabled: ai.enabled,
    provider: ai.provider,
    baseUrl: ai.baseUrl,
    model: ai.model,
    hasApiKey: hasKey,
    storageEncrypted: safeStorage.isEncryptionAvailable(),
  };
}

export function saveAISettings(
  store: GlossaryFileStore,
  input: AISettingsSaveInput
): AISettingsPublic {
  const cfg = store.readConfig();
  const nextAI: StoredAIConfig = {
    ...cfg.ai,
    enabled: Boolean(input.enabled),
    provider: input.provider,
    baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
    model: input.model.trim(),
  };

  if (input.clearApiKey) {
    delete nextAI.encryptedApiKeyBase64;
    delete nextAI.plainApiKeyFallback;
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    const trimmedKey = input.apiKey.trim();
    if (safeStorage.isEncryptionAvailable()) {
      nextAI.encryptedApiKeyBase64 = safeStorage.encryptString(trimmedKey).toString('base64');
      delete nextAI.plainApiKeyFallback;
    } else {
      nextAI.plainApiKeyFallback = trimmedKey;
      delete nextAI.encryptedApiKeyBase64;
    }
  }

  cfg.ai = nextAI;
  store.writeConfig(cfg);
  return getPublicAISettings(store);
}

async function callOpenAICompatible(
  baseUrl: string,
  model: string,
  apiKey: string,
  userPrompt: string
): Promise<string> {
  const endpoint = `${baseUrl || 'https://api.openai.com/v1'}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      temperature: 0.4,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`接口请求失败 (${res.status})：${text.slice(0, 160) || res.statusText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('模型返回内容为空，请检查模型名称或接口地址。');
  }
  return content;
}

async function callGeminiNative(
  baseUrl: string,
  model: string,
  apiKey: string,
  userPrompt: string
): Promise<string> {
  if (!apiKey) {
    throw new Error('请先在设置中填写 Gemini API Key。');
  }
  const cleanBase = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
  const cleanModel = model || 'gemini-2.5-flash';
  const endpoint = `${cleanBase}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gemini 请求失败 (${res.status})：${text.slice(0, 160) || res.statusText}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  if (!content) {
    throw new Error('Gemini 返回内容为空，请检查模型名称。');
  }
  return content;
}

export async function generateTermWithAI(
  store: GlossaryFileStore,
  req: AIGenerateRequest
): Promise<AIGenerateResult> {
  const { ai } = store.readConfig();
  if (!ai.enabled) {
    throw new Error('AI 辅助尚未开启，请先前往左下角「设置 → AI 辅助」启用并配置接口。');
  }

  const term = req.term.trim();
  if (!term) {
    throw new Error('请先填写专业原词后再点击 AI 辅助生成。');
  }

  const apiKey = decryptApiKey(ai);
  const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(ai.baseUrl);
  if (!apiKey && !isLocalHost) {
    throw new Error('尚未填写 API Key，请先在「设置 → AI 辅助」中保存密钥。');
  }

  const userPrompt = req.domainName
    ? `专业名词：${term}\n所属领域：${req.domainName}\n请给出中文译名、大白话解释与简短备注建议。`
    : `专业名词：${term}\n请给出中文译名、大白话解释与简短备注建议。`;

  const rawText =
    ai.provider === 'gemini'
      ? await callGeminiNative(ai.baseUrl, ai.model, apiKey, userPrompt)
      : await callOpenAICompatible(ai.baseUrl, ai.model, apiKey, userPrompt);

  return parseAIResponse(rawText);
}

export async function testAIConnection(store: GlossaryFileStore): Promise<string> {
  const { ai } = store.readConfig();
  const apiKey = decryptApiKey(ai);
  const isLocalHost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(ai.baseUrl);
  if (!apiKey && !isLocalHost) {
    throw new Error('尚未填写 API Key，无法测试连接。');
  }

  const rawText =
    ai.provider === 'gemini'
      ? await callGeminiNative(
          ai.baseUrl,
          ai.model,
          apiKey,
          '专业名词：Cache\n所属领域：计算机\n请按 JSON 格式返回简短中文译名和大白话解释。'
        )
      : await callOpenAICompatible(
          ai.baseUrl,
          ai.model,
          apiKey,
          '专业名词：Cache\n所属领域：计算机\n请按 JSON 格式返回简短中文译名和大白话解释。'
        );

  const parsed = parseAIResponse(rawText);
  return `连接成功！测试返回译名：${parsed.zhTranslation || '（正常响应）'}`;
}
