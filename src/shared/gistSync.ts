import { syncMergeGlossaryData, validateGlossaryData } from './termLogic';
import { GlossaryData } from './types';

const GIST_FILENAME = 'lexinote-glossary.json';
const LEGACY_GIST_FILENAME = 'cixia-glossary.json';
const GITHUB_API_BASE = 'https://api.github.com';

interface GitHubGistFile {
  filename?: string;
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GitHubGistResponse {
  id: string;
  files: Record<string, GitHubGistFile>;
}

export interface HttpTransportRequest {
  url: string;
  method: 'GET' | 'POST' | 'PATCH';
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}

export interface HttpTransportResponse {
  status: number;
  text: string;
}

export type HttpTransport = (req: HttpTransportRequest) => Promise<HttpTransportResponse>;

export function appendCacheBuster(url: string, nonce = Date.now()): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_t=${nonce}`;
}

export const defaultFetchTransport: HttpTransport = async (req) => {
  const init: RequestInit & { cache?: string } = {
    method: req.method,
    headers: req.headers,
    body: req.body,
  };
  if (typeof globalThis !== 'undefined' && 'document' in globalThis) {
    init.cache = 'no-store';
  }
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    init.signal = AbortSignal.timeout(req.timeoutMs);
  }
  const res = await fetch(req.url, init as RequestInit);
  const text = await res.text().catch(() => '');
  return { status: res.status, text };
};

function makeHeaders(token: string, includeJsonContentType = true): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function formatGitHubError(action: string, status: number, rawBody: string): Error {
  let detail = rawBody.trim();
  try {
    const parsed = JSON.parse(rawBody) as { message?: string };
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      detail = parsed.message.trim();
    }
  } catch {
    // keep raw detail
  }

  let hint = '';
  if (status === 401) {
    hint = '（GitHub Token 无效或已过期，请重新生成并粘贴）';
  } else if (status === 403) {
    hint = '（Token 权限不足或触发限流，请确认已勾选 gist 权限）';
  } else if (status === 404) {
    hint = '（找不到对应的私密 Gist，可清空 Gist ID 后重试以自动发现或新建）';
  }

  const brief = detail ? `：${detail.slice(0, 140)}` : '';
  return new Error(`${action}失败 (${status})${hint}${brief}`);
}

function parseJsonResponse<T>(text: string, action: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${action}返回内容格式异常，请稍后重试。`);
  }
}

async function readGistPayload(
  gist: GitHubGistResponse,
  token: string,
  transport: HttpTransport
): Promise<GlossaryData | null> {
  const file =
    gist.files?.[GIST_FILENAME] ??
    gist.files?.[LEGACY_GIST_FILENAME] ??
    Object.values(gist.files ?? {}).find((f) => f?.filename?.endsWith('.json'));
  if (!file) return null;

  let rawText = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await transport({
      url: appendCacheBuster(file.raw_url),
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      timeoutMs: 25000,
    });
    if (rawRes.status < 200 || rawRes.status >= 300) {
      throw formatGitHubError('下载远端 Gist 内容', rawRes.status, rawRes.text);
    }
    rawText = rawRes.text;
  }

  if (!rawText.trim()) return null;
  return validateGlossaryData(parseJsonResponse<unknown>(rawText, '解析远端词库'));
}

async function findExistingGistId(
  token: string,
  transport: HttpTransport
): Promise<string | null> {
  const res = await transport({
    url: appendCacheBuster(`${GITHUB_API_BASE}/gists?per_page=50`),
    method: 'GET',
    headers: makeHeaders(token, false),
    timeoutMs: 20000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw formatGitHubError('查询 GitHub Gist 列表', res.status, res.text);
  }
  const list = parseJsonResponse<GitHubGistResponse[]>(res.text, '解析 Gist 列表');
  if (!Array.isArray(list)) return null;
  const found = list.find(
    (g) => Boolean(g.files?.[GIST_FILENAME] || g.files?.[LEGACY_GIST_FILENAME])
  );
  return found?.id ?? null;
}

async function createSecretGist(
  token: string,
  data: GlossaryData,
  transport: HttpTransport
): Promise<string> {
  const res = await transport({
    url: `${GITHUB_API_BASE}/gists`,
    method: 'POST',
    headers: makeHeaders(token, true),
    timeoutMs: 25000,
    body: JSON.stringify({
      description: 'LexiNote Private Glossary Sync',
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(data, null, 2),
        },
      },
    }),
  });
  if (res.status < 200 || res.status >= 300) {
    throw formatGitHubError('创建私密 Gist', res.status, res.text);
  }
  const created = parseJsonResponse<GitHubGistResponse>(res.text, '解析新建 Gist');
  return created.id;
}

async function patchSecretGist(
  token: string,
  gistId: string,
  data: GlossaryData,
  transport: HttpTransport
): Promise<void> {
  const res = await transport({
    url: `${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`,
    method: 'PATCH',
    headers: makeHeaders(token, true),
    timeoutMs: 25000,
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(data, null, 2),
        },
      },
    }),
  });
  if (res.status < 200 || res.status >= 300) {
    throw formatGitHubError('上传同步数据到 Gist', res.status, res.text);
  }
}

export async function performGistTwoWaySync(params: {
  token: string;
  gistId?: string;
  localData: GlossaryData;
  transport?: HttpTransport;
}): Promise<{
  merged: GlossaryData;
  gistId: string;
  syncedAt: string;
  summary: string;
}> {
  const token = params.token.trim();
  if (!token) {
    throw new Error('请先填写具有 gist 权限的 GitHub Token。');
  }

  const transport = params.transport ?? defaultFetchTransport;

  let gistId = params.gistId?.trim() || '';
  if (!gistId) {
    gistId = (await findExistingGistId(token, transport)) ?? '';
  }

  const nowIso = new Date().toISOString();

  // First-time sync: create secret gist with local data
  if (!gistId) {
    const createdId = await createSecretGist(token, params.localData, transport);
    return {
      merged: params.localData,
      gistId: createdId,
      syncedAt: nowIso,
      summary: `首次同步完成：已自动创建私密 Gist 并上传 ${params.localData.terms.length} 条词条。`,
    };
  }

  // Fetch remote gist (with cache-busting query param to avoid WebView HTTP cache)
  const getRes = await transport({
    url: appendCacheBuster(`${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`),
    method: 'GET',
    headers: makeHeaders(token, false),
    timeoutMs: 25000,
  });
  if (getRes.status < 200 || getRes.status >= 300) {
    throw formatGitHubError('读取私密 Gist', getRes.status, getRes.text);
  }
  const gist = parseJsonResponse<GitHubGistResponse>(getRes.text, '解析私密 Gist');
  const remoteData = await readGistPayload(gist, token, transport);

  if (!remoteData) {
    await patchSecretGist(token, gistId, params.localData, transport);
    return {
      merged: params.localData,
      gistId,
      syncedAt: nowIso,
      summary: `远端 Gist 为空，已上传本地 ${params.localData.terms.length} 条词条。`,
    };
  }

  const { merged, stats } = syncMergeGlossaryData(params.localData, remoteData);
  await patchSecretGist(token, gistId, merged, transport);

  const parts: string[] = [];
  if (stats.addedFromRemote > 0) parts.push(`拉取新增 ${stats.addedFromRemote} 条`);
  if (stats.updatedFromRemote > 0) parts.push(`更新 ${stats.updatedFromRemote} 条`);
  if (stats.deletedLocally > 0) parts.push(`同步删除 ${stats.deletedLocally} 条`);
  if (stats.pushedFromLocal > 0) parts.push(`推送本地变更 ${stats.pushedFromLocal} 条`);

  const summary =
    parts.length > 0
      ? `双向同步成功：${parts.join('，')}。`
      : '双向同步完成：两端词库已是最新一致状态。';

  return {
    merged,
    gistId,
    syncedAt: nowIso,
    summary,
  };
}
