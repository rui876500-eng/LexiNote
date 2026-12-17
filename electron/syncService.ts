import { safeStorage } from 'electron';
import { performGistTwoWaySync } from '../src/shared/gistSync';
import {
  GlossaryData,
  SyncRunResult,
  SyncSettingsPublic,
  SyncSettingsSaveInput,
} from '../src/shared/types';
import { GlossaryFileStore, StoredSyncConfig } from './store';

function decryptToken(sync: StoredSyncConfig): string {
  if (sync.encryptedTokenBase64 && safeStorage.isEncryptionAvailable()) {
    try {
      const buf = Buffer.from(sync.encryptedTokenBase64, 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return '';
    }
  }
  return sync.plainTokenFallback ?? '';
}

export function getPublicSyncSettings(store: GlossaryFileStore): SyncSettingsPublic {
  const { sync } = store.readConfig();
  return {
    gistId: sync.gistId,
    hasToken: Boolean(sync.encryptedTokenBase64 || sync.plainTokenFallback),
    lastSyncedAt: sync.lastSyncedAt,
    storageEncrypted: safeStorage.isEncryptionAvailable(),
  };
}

export function saveSyncSettings(
  store: GlossaryFileStore,
  input: SyncSettingsSaveInput
): SyncSettingsPublic {
  const cfg = store.readConfig();
  const nextSync: StoredSyncConfig = {
    ...cfg.sync,
    gistId: typeof input.gistId === 'string' ? input.gistId.trim() : cfg.sync.gistId,
  };

  if (input.clearToken) {
    delete nextSync.encryptedTokenBase64;
    delete nextSync.plainTokenFallback;
  } else if (typeof input.token === 'string' && input.token.trim()) {
    const trimmed = input.token.trim();
    if (safeStorage.isEncryptionAvailable()) {
      nextSync.encryptedTokenBase64 = safeStorage.encryptString(trimmed).toString('base64');
      delete nextSync.plainTokenFallback;
    } else {
      nextSync.plainTokenFallback = trimmed;
      delete nextSync.encryptedTokenBase64;
    }
  }

  cfg.sync = nextSync;
  store.writeConfig(cfg);
  return getPublicSyncSettings(store);
}

export async function runDesktopGistSync(
  store: GlossaryFileStore,
  localData: GlossaryData
): Promise<SyncRunResult> {
  const cfg = store.readConfig();
  const token = decryptToken(cfg.sync);
  if (!token) {
    throw new Error('请先在「设置 → 同步与备份」中填写具备 gist 权限的 GitHub Token。');
  }

  const result = await performGistTwoWaySync({
    token,
    gistId: cfg.sync.gistId,
    localData,
  });

  // Always create a local backup before applying remote-merged data
  const status = store.saveGlossary(result.merged, true);

  const freshCfg = store.readConfig();
  freshCfg.sync.gistId = result.gistId;
  freshCfg.sync.lastSyncedAt = result.syncedAt;
  store.writeConfig(freshCfg);

  return {
    data: result.merged,
    status,
    gistId: result.gistId,
    syncedAt: result.syncedAt,
    summary: result.summary,
  };
}
