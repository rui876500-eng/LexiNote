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

function makeHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

async function readGistPayload(
  gist: GitHubGistResponse,
  token: string
): Promise<GlossaryData | null> {
  const file =
    gist.files?.[GIST_FILENAME] ??
    gist.files?.[LEGACY_GIST_FILENAME] ??
    Object.values(gist.files ?? {}).find((f) => f?.filename?.endsWith('.json'));
  if (!file) return null;

  let rawText = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(25000),
    });
    if (!rawRes.ok) {
      throw new Error(`下载远端 Gist 内容失败 (${rawRes.status})`);
    }
    rawText = await rawRes.text();
  }

  if (!rawText.trim()) return null;
  return validateGlossaryData(JSON.parse(rawText) as unknown);
}

async function findExistingGistId(token: string): Promise<string | null> {
  const res = await fetch(`${GITHUB_API_BASE}/gists?per_page=50`, {
    headers: makeHeaders(token),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`查询 GitHub Gist 列表失败 (${res.status})：${detail.slice(0, 120)}`);
  }
  const list = (await res.json()) as GitHubGistResponse[];
  const found = list.find(
    (g) => Boolean(g.files?.[GIST_FILENAME] || g.files?.[LEGACY_GIST_FILENAME])
  );
  return found?.id ?? null;
}

async function createSecretGist(token: string, data: GlossaryData): Promise<string> {
  const res = await fetch(`${GITHUB_API_BASE}/gists`, {
    method: 'POST',
    headers: makeHeaders(token),
    signal: AbortSignal.timeout(25000),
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
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`创建私密 Gist 失败 (${res.status})：${detail.slice(0, 140)}`);
  }
  const created = (await res.json()) as GitHubGistResponse;
  return created.id;
}

async function patchSecretGist(
  token: string,
  gistId: string,
  data: GlossaryData
): Promise<void> {
  const res = await fetch(`${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: makeHeaders(token),
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: JSON.stringify(data, null, 2),
        },
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`上传同步数据到 Gist 失败 (${res.status})：${detail.slice(0, 140)}`);
  }
}

export async function performGistTwoWaySync(params: {
  token: string;
  gistId?: string;
  localData: GlossaryData;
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

  let gistId = params.gistId?.trim() || '';
  if (!gistId) {
    gistId = (await findExistingGistId(token)) ?? '';
  }

  const nowIso = new Date().toISOString();

  // First-time sync: create secret gist with local data
  if (!gistId) {
    const createdId = await createSecretGist(token, params.localData);
    return {
      merged: params.localData,
      gistId: createdId,
      syncedAt: nowIso,
      summary: `首次同步完成：已自动创建私密 Gist 并上传 ${params.localData.terms.length} 条词条。`,
    };
  }

  // Fetch remote gist
  const getRes = await fetch(`${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`, {
    headers: makeHeaders(token),
    signal: AbortSignal.timeout(25000),
  });
  if (!getRes.ok) {
    const detail = await getRes.text().catch(() => '');
    throw new Error(`读取私密 Gist 失败 (${getRes.status})：${detail.slice(0, 140)}`);
  }
  const gist = (await getRes.json()) as GitHubGistResponse;
  const remoteData = await readGistPayload(gist, token);

  if (!remoteData) {
    await patchSecretGist(token, gistId, params.localData);
    return {
      merged: params.localData,
      gistId,
      syncedAt: nowIso,
      summary: `远端 Gist 为空，已上传本地 ${params.localData.terms.length} 条词条。`,
    };
  }

  const { merged, stats } = syncMergeGlossaryData(params.localData, remoteData);
  await patchSecretGist(token, gistId, merged);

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
