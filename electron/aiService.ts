import { safeStorage } from 'electron';
import {
  AI_SYSTEM_PROMPT,
  formatAIHttpError,
  isLocalOrLanBaseUrl,
  parseAIResponse,
} from '../src/shared/termLogic';
import {
  AIGenerateRequest,
  AIGenerateResult,
  AISettingsPublic,
  AISettingsSaveInput,
} from '../src/shared/types';
import { GlossaryFileStore, StoredAIConfig } from './store';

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
        { role: 'system', content: AI_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  const bodyText = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(formatAIHttpError(res.status, bodyText || res.statusText, '接口'));
  }

  let data: { choices?: Array<{ message?: { content?: string } }> };
  try {
    data = JSON.parse(bodyText) as { choices?: Array<{ message?: { content?: string } }> };
  } catch {
    throw new Error('接口返回了非 JSON 内容，请检查 Base URL 是否正确。');
  }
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
        parts: [{ text: AI_SYSTEM_PROMPT }],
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

  const bodyText = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(formatAIHttpError(res.status, bodyText || res.statusText, 'Gemini '));
  }

  let data: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
    data = JSON.parse(bodyText) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
  } catch {
    throw new Error('Gemini 接口返回了非 JSON 内容，请检查 Base URL 是否正确。');
  }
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
  const isLocalHost = isLocalOrLanBaseUrl(ai.baseUrl);
  if (!apiKey && !isLocalHost) {
    throw new Error('尚未填写 API Key，请先在「设置 → AI 辅助」中保存密钥。');
  }

  const userPrompt = req.domainName
    ? `专业名词：${term}\n所属领域：${req.domainName}\n请给出中文译名、清晰解释与简短备注建议。`
    : `专业名词：${term}\n请给出中文译名、清晰解释与简短备注建议。`;

  const rawText =
    ai.provider === 'gemini'
      ? await callGeminiNative(ai.baseUrl, ai.model, apiKey, userPrompt)
      : await callOpenAICompatible(ai.baseUrl, ai.model, apiKey, userPrompt);

  return parseAIResponse(rawText);
}

export async function testAIConnection(store: GlossaryFileStore): Promise<string> {
  const { ai } = store.readConfig();
  const apiKey = decryptApiKey(ai);
  const isLocalHost = isLocalOrLanBaseUrl(ai.baseUrl);
  if (!apiKey && !isLocalHost) {
    throw new Error('尚未填写 API Key，无法测试连接。');
  }

  const rawText =
    ai.provider === 'gemini'
      ? await callGeminiNative(
          ai.baseUrl,
          ai.model,
          apiKey,
          '专业名词：Cache\n所属领域：计算机\n请按 JSON 格式返回简短中文译名和解释。'
        )
      : await callOpenAICompatible(
          ai.baseUrl,
          ai.model,
          apiKey,
          '专业名词：Cache\n所属领域：计算机\n请按 JSON 格式返回简短中文译名和解释。'
        );

  const parsed = parseAIResponse(rawText);
  return `连接成功！测试返回译名：${parsed.zhTranslation || '（正常响应）'}`;
}
