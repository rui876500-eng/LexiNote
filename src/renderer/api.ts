import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { performGistTwoWaySync } from '../shared/gistSync';
import { createSeedGlossaryData } from '../shared/seedData';
import {
  exportGlossaryToMarkdown,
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

function pickBrowserJsonFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,*/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const text = await file.text();
      resolve(text);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function exportNativeOrBrowserFile(
  filename: string,
  content: string,
  mime: string,
  shareTitle: string
): Promise<string> {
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
    await Share.share({
      title: shareTitle,
      url: uri,
      dialogTitle: shareTitle,
    });
    return filename;
  }
  triggerBrowserDownload(filename, content, mime);
  return filename;
}

function createMobileNativeApi(): LexiNoteApi {
  const getStatus = (): DataStatusInfo => ({
    dataDir: '手机本机离线存储（支持私密 Gist 同步与导出备份）',
    glossaryFile: 'localStorage',
    backupCount: 0,
    lastSavedAt: new Date().toISOString(),
  });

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

  return {
    isDesktop: false,
    async loadGlossary(): Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo }>> {
      try {
        const saved = localStorage.getItem(LS_GLOSSARY_KEY);
        const data = saved
          ? validateGlossaryData(JSON.parse(saved) as unknown)
          : createSeedGlossaryData();
        if (!saved) {
          localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(data));
        }
        return { ok: true, data: { data, status: getStatus() } };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async saveGlossary(data: GlossaryData): Promise<ActionResult<DataStatusInfo>> {
      localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(data));
      return { ok: true, data: getStatus() };
    },
    async getDataStatus(): Promise<ActionResult<DataStatusInfo>> {
      return { ok: true, data: getStatus() };
    },
    async chooseDataDir() {
      return { ok: false, error: '手机/网页版数据保存在浏览器本地，请使用私密 Gist 同步或导入导出备份。' };
    },
    async openDataDir() {
      return { ok: false, error: '此功能仅桌面端可用。' };
    },
    async exportJson(data: GlossaryData): Promise<ActionResult<string>> {
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `lexinote-glossary-${dateStr}.json`;
        const saved = await exportNativeOrBrowserFile(
          filename,
          JSON.stringify(data, null, 2),
          'application/json;charset=utf-8',
          '导出 LexiNote JSON 备份'
        );
        return { ok: true, data: saved };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async importJson(mode: ImportMode) {
      try {
        const text = await pickBrowserJsonFile();
        if (!text) return { ok: true, canceled: true };
        const incoming = validateGlossaryData(JSON.parse(text) as unknown);
        const currentRaw = localStorage.getItem(LS_GLOSSARY_KEY);
        const current = currentRaw
          ? validateGlossaryData(JSON.parse(currentRaw) as unknown)
          : createSeedGlossaryData();

        if (mode === 'replace') {
          localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(incoming));
          return {
            ok: true,
            data: { data: incoming, status: getStatus(), importedCount: incoming.terms.length },
          };
        }

        const { merged, importedCount } = mergeGlossaryData(current, incoming);
        localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(merged));
        return { ok: true, data: { data: merged, status: getStatus(), importedCount } };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
    async exportMarkdown(data: GlossaryData): Promise<ActionResult<string>> {
      try {
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `LexiNote-${dateStr}.md`;
        const md = exportGlossaryToMarkdown(data);
        const saved = await exportNativeOrBrowserFile(
          filename,
          md,
          'text/markdown;charset=utf-8',
          '导出 LexiNote Markdown 词典'
        );
        return { ok: true, data: saved };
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
      localStorage.setItem(LS_PREFS_KEY, JSON.stringify(normalizePreferences(prefs)));
      return { ok: true };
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
      const res = await this.generateWithAI({ term: 'Cache', domainName: '计算机' });
      if (!res.ok || !res.data) return { ok: false, error: res.error ?? '测试失败' };
      return { ok: true, data: `连接成功！测试返回译名：${res.data.zhTranslation}` };
    },
    async generateWithAI(req: AIGenerateRequest): Promise<ActionResult<AIGenerateResult>> {
      try {
        const ai = readAI();
        if (!ai.enabled) return { ok: false, error: 'AI 辅助尚未开启。' };
        if (!ai.apiKey) return { ok: false, error: '请先在设置中填入 API Key。' };

        const prompt = req.domainName
          ? `专业名词：${req.term}\n所属领域：${req.domainName}\n请用 JSON 返回 {"zhTranslation":"中文译名","plainExplanation":"2-4句大白话解释","noteSuggestion":"一句简短备注"}`
          : `专业名词：${req.term}\n请用 JSON 返回 {"zhTranslation":"中文译名","plainExplanation":"2-4句大白话解释","noteSuggestion":"一句简短备注"}`;

        let raw = '';
        if (ai.provider === 'gemini') {
          const endpoint = `${ai.baseUrl || 'https://generativelanguage.googleapis.com/v1beta'}/models/${encodeURIComponent(ai.model || 'gemini-2.5-flash')}:generateContent`;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': ai.apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.4, responseMimeType: 'application/json' },
            }),
          });
          if (!res.ok) throw new Error(`请求失败 (${res.status})`);
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          raw = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
        } else {
          const endpoint = `${ai.baseUrl || 'https://api.openai.com/v1'}/chat/completions`;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${ai.apiKey}`,
            },
            body: JSON.stringify({
              model: ai.model || 'gpt-4o-mini',
              temperature: 0.4,
              messages: [{ role: 'user', content: prompt }],
            }),
          });
          if (!res.ok) throw new Error(`请求失败 (${res.status})`);
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          raw = json.choices?.[0]?.message?.content ?? '';
        }

        return { ok: true, data: parseAIResponse(raw) };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '浏览器端请求失败（可能是跨域限制）',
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
        });
        localStorage.setItem(LS_GLOSSARY_KEY, JSON.stringify(result.merged));
        localStorage.setItem(
          LS_SYNC_KEY,
          JSON.stringify({
            ...s,
            gistId: result.gistId,
            lastSyncedAt: result.syncedAt,
          })
        );
        return {
          ok: true,
          data: {
            data: result.merged,
            status: getStatus(),
            gistId: result.gistId,
            syncedAt: result.syncedAt,
            summary: result.summary,
          },
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}

export const lexinoteApi: LexiNoteApi = window.lexinote ?? createMobileNativeApi();
