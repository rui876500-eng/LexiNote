import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  defaultFetchTransport,
  HttpTransport,
  performGistTwoWaySync,
} from '../shared/gistSync';
import { createSeedGlossaryData } from '../shared/seedData';
import {
  AI_SYSTEM_PROMPT,
  exportGlossaryToMarkdown,
  formatAIHttpError,
  isLocalOrLanBaseUrl,
  mergeGlossaryData,
  parseAIResponse,
  validateGlossaryData,
} from '../shared/termLogic';
import { normalizePreferences } from '../shared/themePalette';
import {
  ActionResult,
  AIGenerateRequest,
  AIGenerateResult,
  AISettingsPublic,
  AISettingsSaveInput,
  DataStatusInfo,
  GlossaryData,
  ImportMode,
  LexiNoteApi,
  SyncRunResult,
  SyncSettingsPublic,
  SyncSettingsSaveInput,
  UIPreferences,
} from '../shared/types';
import {
  createCapacitorFileAdapter,
  MobileGlossaryFileStore,
} from './mobileStorage';

const LS_GLOSSARY_KEY = 'lexinote_glossary_v2';
const LS_PREFS_KEY = 'lexinote_prefs_v2';
const LS_SYNC_KEY = 'lexinote_sync_v2';
const LS_AI_KEY = 'lexinote_ai_v2';

interface BrowserSyncStore {
  gistId: string;
  token: string;
  lastSyncedAt: string | null;
}

interface BrowserAIStore {
  enabled: boolean;
  provider: 'openai-compatible' | 'gemini';
  baseUrl: string;
  model: string;
  apiKey: string;
}

/**
 * Explicit native HTTP transport via CapacitorHttp (only on native Android/iOS).
 * Avoids global window.fetch monkey-patching while bypassing WebView CORS and HTTP cache.
 */
export function createPlatformHttpTransport(): HttpTransport {
  if (!Capacitor.isNativePlatform()) {
    return defaultFetchTransport;
  }

  return async (req) => {
    const headers: Record<string, string> = {
      ...req.headers,
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    };
    if (!headers['User-Agent'] && !headers['user-agent']) {
      headers['User-Agent'] = 'LexiNote/2.2.0';
    }

    const res = await CapacitorHttp.request({
      url: req.url,
      method: req.method,
      headers,
      data: req.body,
      connectTimeout: req.timeoutMs,
      readTimeout: req.timeoutMs,
      responseType: 'text',
    });

    const text =
      typeof res.data === 'string'
        ? res.data
        : res.data === null || res.data === undefined
          ? ''
          : JSON.stringify(res.data);

    return {
      status: res.status,
      text,
    };
  };
}

function isCanceledError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /cancel|abort|dismiss/i.test(msg);
}

function formatNetworkError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  if (/timeout|timed out|SocketTimeout/i.test(raw)) {
    return '请求超时，请检查网络或代理连接后重试。';
  }
  if (/Failed to fetch|NetworkError|UnknownHost|ConnectException|ECONNREFUSED/i.test(raw)) {
    return `网络连接失败：无法访问目标地址（${raw.slice(0, 120)}）`;
  }
  if (/CLEARTEXT/i.test(raw)) {
    return '明文 HTTP 连接被系统拦截，请确认局域网地址或升级新版 APK。';
  }
  return raw;
}

function parseJsonSafe<T>(rawText: string, errorMessage: string): T {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error(errorMessage);
  }
}

function triggerBrowserDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PickedFileResult =
  | { canceled: true }
  | { canceled: false; text: string }
  | { canceled: false; error: string };

/**
 * Pick a JSON file reliably on both desktop browsers and Chinese Android OEM file pickers.
 * On native Android, omitting input.accept avoids Capacitor BridgeWebChromeClient injecting
 * EXTRA_MIME_TYPES (which causes MIUI/HyperOS/ColorOS/HarmonyOS pickers to grey out .json files).
 */
function pickBrowserJsonFile(): Promise<PickedFileResult> {
  return new Promise((resolve) => {
    let settled = false;
    let fallbackTimer: number | null = null;
    const input = document.createElement('input');
    input.type = 'file';
    if (!Capacitor.isNativePlatform()) {
      input.accept = '.json,application/json';
    }
    input.style.position = 'fixed';
    input.style.top = '-9999px';
    input.style.opacity = '0';

    const supportsNativeCancel = 'oncancel' in input;

    const finish = (result: PickedFileResult) => {
      if (settled) return;
      settled = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      window.removeEventListener('focus', onWindowFocus);
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
      resolve(result);
    };

    const onWindowFocus = () => {
      // Only needed on legacy WebViews (< Chromium 113) lacking input.oncancel;
      // generous 2500ms window prevents premature cancellation on slow OEM DocumentsUI providers.
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      fallbackTimer = window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish({ canceled: true });
        }
      }, 2500);
    };

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ canceled: true });
        return;
      }
      try {
        const text = await file.text();
        finish({ canceled: false, text });
      } catch {
        finish({
          canceled: false,
          error: '无法读取所选文件内容，请改用「粘贴 JSON 导入」兜底方式。',
        });
      }
    };

    input.oncancel = () => finish({ canceled: true });

    document.body.appendChild(input);
    if (!supportsNativeCancel) {
      window.addEventListener('focus', onWindowFocus);
    }
    input.click();
  });
}

async function exportNativeOrBrowserFile(
  filename: string,
  content: string,
  mime: string,
  shareTitle: string
): Promise<{ filename: string; canceled?: boolean }> {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    const { uri } = await Filesystem.getUri({
      path: filename,
      directory: Directory.Cache,
    });
    try {
      await Share.share({
        title: shareTitle,
        url: uri,
        dialogTitle: shareTitle,
      });
      return { filename };
    } catch (err) {
      if (isCanceledError(err)) {
        return { filename, canceled: true };
      }
      throw err;
    }
  }
  triggerBrowserDownload(filename, content, mime);
  return { filename };
}

function createMobileNativeApi(): LexiNoteApi {
  const isNative = Capacitor.isNativePlatform();
  const transport = createPlatformHttpTransport();
  const nativeStore = isNative
    ? new MobileGlossaryFileStore({
        fs: createCapacitorFileAdapter(),
        legacyStorage: typeof localStorage !== 'undefined' ? localStorage : null,
        legacyKey: LS_GLOSSARY_KEY,
      })
    : null;

  const getWebStatus = (): DataStatusInfo => ({
    dataDir: '浏览器本地离线存储（支持私密 Gist 同步与导出备份）',
    glossaryFile: 'localStorage',
    backupCount: 0,
    lastSavedAt: new Date().toISOString(),
  });

  const readCurrentGlossary = async (): Promise<{ data: GlossaryData; status: DataStatusInfo }> => {
    if (nativeStore) {
      const res = await nativeStore.loadGlossary();
      return { data: res.data, status: res.status };
    }
    const saved = localStorage.getItem(LS_GLOSSARY_KEY);
    if (saved) {
      try {
        return { data: validateGlossaryData(JSON.parse(saved) as unknown), status: getWebStatus() };
      } catch {
        // Corrupted browser localStorage — fall back safely to seed data
      }
    }
    const data = createSeedGlossaryData();
    localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(data));
    return { data, status: getWebStatus() };
  };

  const writeCurrentGlossary = async (
    data: GlossaryData,
    forceBackup = false
  ): Promise<DataStatusInfo> => {
    if (nativeStore) {
      return nativeStore.saveGlossary(data, forceBackup);
    }
    localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(data));
    return getWebStatus();
  };

  const readSync = (): BrowserSyncStore => {
    try {
      const raw = localStorage.getItem(LS_SYNC_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BrowserSyncStore>;
        return {
          gistId: parsed.gistId ?? '',
          token: parsed.token ?? '',
          lastSyncedAt: parsed.lastSyncedAt ?? null,
        };
      }
    } catch {
      // ignore
    }
    return { gistId: '', token: '', lastSyncedAt: null };
  };

  const readAI = (): BrowserAIStore => {
    try {
      const raw = localStorage.getItem(LS_AI_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BrowserAIStore>;
        return {
          enabled: Boolean(parsed.enabled),
          provider: parsed.provider === 'gemini' ? 'gemini' : 'openai-compatible',
          baseUrl: parsed.baseUrl ?? 'https://api.openai.com/v1',
          model: parsed.model ?? 'gpt-4o-mini',
          apiKey: parsed.apiKey ?? '',
        };
      }
    } catch {
      // ignore
    }
    return {
      enabled: false,
      provider: 'openai-compatible',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: '',
    };
  };

  const runAICall = async (
    ai: BrowserAIStore,
    req: AIGenerateRequest
  ): Promise<AIGenerateResult> => {
    const term = req.term.trim();
    if (!term) {
      throw new Error('请先输入专业原词或中文译名。');
    }

    const isLocalHost = isLocalOrLanBaseUrl(ai.baseUrl);
    if (!ai.apiKey && !isLocalHost) {
      throw new Error('请先在「设置 → AI 辅助」中填写 API Key（局域网本地模型如 Ollama 可留空）。');
    }

    const userPrompt = req.domainName
      ? `专业名词：${term}\n所属领域：${req.domainName}\n请给出中文译名、清晰解释与简短备注建议。`
      : `专业名词：${term}\n请给出中文译名、清晰解释与简短备注建议。`;

    let rawContent = '';
    if (ai.provider === 'gemini') {
      if (!ai.apiKey) {
        throw new Error('请先在设置中填写 Gemini API Key。');
      }
      const cleanBase = ai.baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
      const cleanModel = ai.model || 'gemini-2.5-flash';
      const endpoint = `${cleanBase}/models/${encodeURIComponent(cleanModel)}:generateContent`;
      const res = await transport({
        url: endpoint,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': ai.apiKey,
        },
        timeoutMs: 30000,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.4, responseMimeType: 'application/json' },
        }),
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(formatAIHttpError(res.status, res.text, 'Gemini '));
      }
      const json = parseJsonSafe<{
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }>(res.text, 'Gemini 接口返回了非 JSON 内容，请检查 Base URL 是否正确。');
      rawContent = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    } else {
      const cleanBase = ai.baseUrl || 'https://api.openai.com/v1';
      const endpoint = `${cleanBase}/chat/completions`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (ai.apiKey) {
        headers.Authorization = `Bearer ${ai.apiKey}`;
      }
      const res = await transport({
        url: endpoint,
        method: 'POST',
        headers,
        timeoutMs: 30000,
        body: JSON.stringify({
          model: ai.model || 'gpt-4o-mini',
          temperature: 0.4,
          messages: [
            { role: 'system', content: AI_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(formatAIHttpError(res.status, res.text, '接口'));
      }
      const json = parseJsonSafe<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(res.text, '接口返回了非 JSON 内容，请检查 Base URL 是否正确。');
      rawContent = json.choices?.[0]?.message?.content ?? '';
    }

    if (!rawContent) {
      throw new Error('模型返回内容为空，请检查模型名称或接口地址。');
    }
    return parseAIResponse(rawContent);
  };

  const applyImportJsonText = async (
    rawJson: string,
    mode: ImportMode
  ): Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo; importedCount: number }>> => {
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson) as unknown;
      } catch {
        return { ok: false, error: '所选文件或文本不是合法的 JSON 格式，请确认是否为 LexiNote 备份文件。' };
      }

      const incoming = validateGlossaryData(parsed);
      const { data: current } = await readCurrentGlossary();

      if (mode === 'replace') {
        const status = await writeCurrentGlossary(incoming, true);
        return {
          ok: true,
          data: { data: incoming, status, importedCount: incoming.terms.length },
        };
      }

      const { merged, importedCount } = mergeGlossaryData(current, incoming);
      const status = await writeCurrentGlossary(merged, true);
      return { ok: true, data: { data: merged, status, importedCount } };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  return {
    isDesktop: false,
    async loadGlossary(): Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo }>> {
      try {
        const loaded = await readCurrentGlossary();
        return { ok: true, data: loaded };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async saveGlossary(data: GlossaryData): Promise<ActionResult<DataStatusInfo>> {
      try {
        const status = await writeCurrentGlossary(data, false);
        return { ok: true, data: status };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async getDataStatus(): Promise<ActionResult<DataStatusInfo>> {
      try {
        const status = nativeStore ? await nativeStore.getStatus() : getWebStatus();
        return { ok: true, data: status };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async chooseDataDir() {
      return {
        ok: false,
        error: '手机版词库已保存在安卓原生应用文件存储并自带自动备份，请使用私密 Gist 同步或导出备份。',
      };
    },
    async openDataDir() {
      return { ok: false, error: '此功能仅桌面端可用。' };
    },
    async exportJson(data: GlossaryData): Promise<ActionResult<string>> {
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `lexinote-glossary-${dateStr}.json`;
        const res = await exportNativeOrBrowserFile(
          filename,
          JSON.stringify(data, null, 2),
          'application/json;charset=utf-8',
          '导出 LexiNote JSON 备份'
        );
        if (res.canceled) return { ok: true, canceled: true };
        return { ok: true, data: res.filename };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async importJson(mode: ImportMode) {
      try {
        const picked = await pickBrowserJsonFile();
        if (picked.canceled) return { ok: true, canceled: true };
        if ('error' in picked) return { ok: false, error: picked.error };
        return applyImportJsonText(picked.text, mode);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async importJsonText(rawJson: string, mode: ImportMode) {
      if (!rawJson.trim()) {
        return { ok: false, error: '请先粘贴 LexiNote 导出的 JSON 文本。' };
      }
      return applyImportJsonText(rawJson, mode);
    },
    async exportMarkdown(data: GlossaryData): Promise<ActionResult<string>> {
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `LexiNote-${dateStr}.md`;
        const md = exportGlossaryToMarkdown(data);
        const res = await exportNativeOrBrowserFile(
          filename,
          md,
          'text/markdown;charset=utf-8',
          '导出 LexiNote Markdown 词典'
        );
        if (res.canceled) return { ok: true, canceled: true };
        return { ok: true, data: res.filename };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async loadPreferences(): Promise<ActionResult<UIPreferences>> {
      try {
        const saved = localStorage.getItem(LS_PREFS_KEY);
        const prefs = normalizePreferences(
          saved ? (JSON.parse(saved) as Partial<UIPreferences>) : undefined
        );
        return { ok: true, data: prefs };
      } catch {
        return { ok: true, data: normalizePreferences(undefined) };
      }
    },
    async savePreferences(prefs: UIPreferences): Promise<ActionResult> {
      try {
        localStorage.setItem(LS_PREFS_KEY, JSON.stringify(normalizePreferences(prefs)));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async getAISettings(): Promise<ActionResult<AISettingsPublic>> {
      const ai = readAI();
      return {
        ok: true,
        data: {
          enabled: ai.enabled,
          provider: ai.provider,
          baseUrl: ai.baseUrl,
          model: ai.model,
          hasApiKey: Boolean(ai.apiKey),
          storageEncrypted: false,
        },
      };
    },
    async saveAISettings(input: AISettingsSaveInput): Promise<ActionResult<AISettingsPublic>> {
      const prev = readAI();
      const next: BrowserAIStore = {
        enabled: Boolean(input.enabled),
        provider: input.provider,
        baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
        model: input.model.trim(),
        apiKey: input.clearApiKey
          ? ''
          : input.apiKey?.trim()
            ? input.apiKey.trim()
            : prev.apiKey,
      };
      localStorage.setItem(LS_AI_KEY, JSON.stringify(next));
      return {
        ok: true,
        data: {
          enabled: next.enabled,
          provider: next.provider,
          baseUrl: next.baseUrl,
          model: next.model,
          hasApiKey: Boolean(next.apiKey),
          storageEncrypted: false,
        },
      };
    },
    async testAIConnection(): Promise<ActionResult<string>> {
      try {
        const ai = readAI();
        const data = await runAICall(ai, { term: 'Cache', domainName: '计算机' });
        return { ok: true, data: `连接成功！测试返回译名：${data.zhTranslation || '（正常响应）'}` };
      } catch (err) {
        return {
          ok: false,
          error: formatNetworkError(err, '连接测试失败，请检查接口地址、模型名称或网络状态。'),
        };
      }
    },
    async generateWithAI(req: AIGenerateRequest): Promise<ActionResult<AIGenerateResult>> {
      try {
        const ai = readAI();
        if (!ai.enabled) return { ok: false, error: 'AI 辅助尚未开启。' };
        const data = await runAICall(ai, req);
        return { ok: true, data };
      } catch (err) {
        return {
          ok: false,
          error: formatNetworkError(err, 'AI 请求失败，请检查网络或配置。'),
        };
      }
    },
    async getSyncSettings(): Promise<ActionResult<SyncSettingsPublic>> {
      const s = readSync();
      return {
        ok: true,
        data: {
          gistId: s.gistId,
          hasToken: Boolean(s.token),
          lastSyncedAt: s.lastSyncedAt,
          storageEncrypted: false,
        },
      };
    },
    async saveSyncSettings(input: SyncSettingsSaveInput): Promise<ActionResult<SyncSettingsPublic>> {
      const prev = readSync();
      const next: BrowserSyncStore = {
        gistId: typeof input.gistId === 'string' ? input.gistId.trim() : prev.gistId,
        token: input.clearToken
          ? ''
          : input.token?.trim()
            ? input.token.trim()
            : prev.token,
        lastSyncedAt: prev.lastSyncedAt,
      };
      localStorage.setItem(LS_SYNC_KEY, JSON.stringify(next));
      return {
        ok: true,
        data: {
          gistId: next.gistId,
          hasToken: Boolean(next.token),
          lastSyncedAt: next.lastSyncedAt,
          storageEncrypted: false,
        },
      };
    },
    async syncNow(localData: GlossaryData): Promise<ActionResult<SyncRunResult>> {
      try {
        const s = readSync();
        if (!s.token) {
          return { ok: false, error: '请先在「设置 → 同步与备份」填写具备 gist 权限的 GitHub Token。' };
        }
        const result = await performGistTwoWaySync({
          token: s.token,
          gistId: s.gistId,
          localData,
          transport,
        });
        const status = await writeCurrentGlossary(result.merged, true);
        const freshSync = readSync();
        localStorage.setItem(
          LS_SYNC_KEY,
          JSON.stringify({
            ...freshSync,
            gistId: result.gistId,
            lastSyncedAt: result.syncedAt,
          })
        );
        return {
          ok: true,
          data: {
            data: result.merged,
            status,
            gistId: result.gistId,
            syncedAt: result.syncedAt,
            summary: result.summary,
          },
        };
      } catch (err) {
        return {
          ok: false,
          error: formatNetworkError(err, '同步失败，请检查网络连接或 GitHub Token 权限。'),
        };
      }
    },
  };
}

export const lexinoteApi: LexiNoteApi = window.lexinote ?? createMobileNativeApi();
