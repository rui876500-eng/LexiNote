import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { createSeedGlossaryData } from '../shared/seedData';
import { validateGlossaryData } from '../shared/termLogic';
import { DataStatusInfo, GlossaryData } from '../shared/types';

export const NATIVE_DATA_ROOT = 'lexinote';
export const NATIVE_GLOSSARY_PATH = `${NATIVE_DATA_ROOT}/glossary.json`;
export const NATIVE_STAGING_PATH = `${NATIVE_DATA_ROOT}/glossary.staging.json`;
export const NATIVE_BACKUPS_DIR = `${NATIVE_DATA_ROOT}/backups`;

const MAX_BACKUPS = 10;
const AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000;

export interface MobileFileAdapter {
  readText(path: string): Promise<string | null>;
  writeText(path: string, content: string): Promise<void>;
  listFiles(dirPath: string): Promise<string[]>;
  deleteFile(path: string): Promise<void>;
  mkdir(dirPath: string): Promise<void>;
}

export interface LegacyLocalStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function formatBackupTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

export function createCapacitorFileAdapter(): MobileFileAdapter {
  return {
    async readText(path: string): Promise<string | null> {
      try {
        const res = await Filesystem.readFile({
          path,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
        });
        return typeof res.data === 'string' ? res.data : await res.data.text();
      } catch {
        return null;
      }
    },
    async writeText(path: string, content: string): Promise<void> {
      await Filesystem.writeFile({
        path,
        data: content,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
    },
    async listFiles(dirPath: string): Promise<string[]> {
      try {
        const res = await Filesystem.readdir({
          path: dirPath,
          directory: Directory.Data,
        });
        return res.files.map((f) => f.name);
      } catch {
        return [];
      }
    },
    async deleteFile(path: string): Promise<void> {
      try {
        await Filesystem.deleteFile({
          path,
          directory: Directory.Data,
        });
      } catch {
        // ignore missing file cleanup
      }
    },
    async mkdir(dirPath: string): Promise<void> {
      try {
        await Filesystem.mkdir({
          path: dirPath,
          directory: Directory.Data,
          recursive: true,
        });
      } catch {
        // directory may already exist
      }
    },
  };
}

/**
 * Native Android local file storage with:
 * - Lossless automatic migration from legacy v2.1 localStorage
 * - Rolling auto-backups (up to 10 snapshots)
 * - Automatic fallback to newest valid backup if main file is ever corrupted
 * - Serialized write queue preventing out-of-order async overwrites
 */
export class MobileGlossaryFileStore {
  private readonly fs: MobileFileAdapter;
  private readonly legacyStorage: LegacyLocalStorageAdapter | null;
  private readonly legacyKey: string;
  private readonly nowProvider: () => number;

  private lastBackupMs = 0;
  private lastSavedAt: string | null = null;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(options: {
    fs: MobileFileAdapter;
    legacyStorage?: LegacyLocalStorageAdapter | null;
    legacyKey?: string;
    nowProvider?: () => number;
  }) {
    this.fs = options.fs;
    this.legacyStorage = options.legacyStorage ?? null;
    this.legacyKey = options.legacyKey ?? 'lexinote_glossary_v2';
    this.nowProvider = options.nowProvider ?? (() => Date.now());
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  async listBackups(): Promise<string[]> {
    const names = await this.fs.listFiles(NATIVE_BACKUPS_DIR);
    return names
      .filter((name) => name.startsWith('glossary-') && name.endsWith('.json'))
      .sort()
      .reverse();
  }

  async getStatus(): Promise<DataStatusInfo> {
    const backups = await this.listBackups();
    return {
      dataDir: '安卓原生应用私有文件存储（自动滚动备份）',
      glossaryFile: NATIVE_GLOSSARY_PATH,
      backupCount: backups.length,
      lastSavedAt: this.lastSavedAt,
    };
  }

  private async writeGlossaryDirect(data: GlossaryData): Promise<string> {
    const validated = validateGlossaryData(data);
    const serialized = JSON.stringify(validated, null, 2);
    await this.fs.mkdir(NATIVE_DATA_ROOT);
    // Write staging copy first, then main file so partial crashes leave a recoverable latest copy
    await this.fs.writeText(NATIVE_STAGING_PATH, serialized);
    await this.fs.writeText(NATIVE_GLOSSARY_PATH, serialized);
    await this.fs.deleteFile(NATIVE_STAGING_PATH);
    this.lastSavedAt = new Date(this.nowProvider()).toISOString();
    return serialized;
  }

  private async createBackupFromRaw(rawContent: string, force: boolean): Promise<void> {
    const now = this.nowProvider();
    if (!force && this.lastBackupMs > 0 && now - this.lastBackupMs < AUTO_BACKUP_INTERVAL_MS) {
      return;
    }

    await this.fs.mkdir(NATIVE_BACKUPS_DIR);
    const existing = new Set(await this.listBackups());
    const stamp = formatBackupTimestamp(new Date(now));
    let backupName = `glossary-${stamp}.json`;
    let suffix = 1;
    while (existing.has(backupName)) {
      backupName = `glossary-${stamp}-${suffix}.json`;
      suffix += 1;
    }

    await this.fs.writeText(`${NATIVE_BACKUPS_DIR}/${backupName}`, rawContent);
    this.lastBackupMs = now;

    const allBackups = await this.listBackups();
    if (allBackups.length > MAX_BACKUPS) {
      for (const stale of allBackups.slice(MAX_BACKUPS)) {
        await this.fs.deleteFile(`${NATIVE_BACKUPS_DIR}/${stale}`);
      }
    }
  }

  private tryParseLegacyLocalStorage(): GlossaryData | null {
    if (!this.legacyStorage) return null;
    try {
      const raw = this.legacyStorage.getItem(this.legacyKey);
      if (!raw || !raw.trim()) return null;
      return validateGlossaryData(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }

  private async tryReadValidGlossaryFile(path: string): Promise<GlossaryData | null> {
    const raw = await this.fs.readText(path);
    if (!raw || !raw.trim()) return null;
    try {
      return validateGlossaryData(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }

  private async recoverFromBackups(): Promise<GlossaryData | null> {
    const backups = await this.listBackups();
    for (const name of backups) {
      const recovered = await this.tryReadValidGlossaryFile(`${NATIVE_BACKUPS_DIR}/${name}`);
      if (recovered) return recovered;
    }
    return null;
  }

  async loadGlossary(): Promise<{ data: GlossaryData; status: DataStatusInfo; migrated: boolean }> {
    return this.enqueue(async () => {
      // 1. Try primary native file
      const primaryRaw = await this.fs.readText(NATIVE_GLOSSARY_PATH);
      if (primaryRaw !== null) {
        try {
          const parsed = validateGlossaryData(JSON.parse(primaryRaw) as unknown);
          if (!this.lastSavedAt) {
            this.lastSavedAt = new Date(this.nowProvider()).toISOString();
          }
          return { data: parsed, status: await this.getStatus(), migrated: false };
        } catch {
          // Main file exists but is corrupted — recover newest valid staging copy first, then rolling backups
          const stagingRecovered = await this.tryReadValidGlossaryFile(NATIVE_STAGING_PATH);
          if (stagingRecovered) {
            await this.writeGlossaryDirect(stagingRecovered);
            return { data: stagingRecovered, status: await this.getStatus(), migrated: false };
          }
          const recovered = await this.recoverFromBackups();
          if (recovered) {
            await this.writeGlossaryDirect(recovered);
            return { data: recovered, status: await this.getStatus(), migrated: false };
          }
          const legacyRecovered = this.tryParseLegacyLocalStorage();
          if (legacyRecovered) {
            await this.writeGlossaryDirect(legacyRecovered);
            return { data: legacyRecovered, status: await this.getStatus(), migrated: true };
          }
        }
      }

      // 2. Main file missing: recover valid staging file if a crash interrupted the first write
      const stagingRecovered = await this.tryReadValidGlossaryFile(NATIVE_STAGING_PATH);
      if (stagingRecovered) {
        await this.writeGlossaryDirect(stagingRecovered);
        return { data: stagingRecovered, status: await this.getStatus(), migrated: false };
      }

      // 3. Attempt lossless migration from legacy v2.1 localStorage
      const legacy = this.tryParseLegacyLocalStorage();
      if (legacy) {
        const serialized = await this.writeGlossaryDirect(legacy);
        await this.createBackupFromRaw(serialized, true);
        return { data: legacy, status: await this.getStatus(), migrated: true };
      }

      // 4. Check if backups exist even if primary file was missing
      const recovered = await this.recoverFromBackups();
      if (recovered) {
        await this.writeGlossaryDirect(recovered);
        return { data: recovered, status: await this.getStatus(), migrated: false };
      }

      // 5. Fresh install: initialize seed data
      const seed = createSeedGlossaryData();
      await this.writeGlossaryDirect(seed);
      return { data: seed, status: await this.getStatus(), migrated: false };
    });
  }

  async saveGlossary(data: GlossaryData, forceBackup = false): Promise<DataStatusInfo> {
    return this.enqueue(async () => {
      const existingRaw = await this.fs.readText(NATIVE_GLOSSARY_PATH);
      if (existingRaw && existingRaw.trim()) {
        await this.createBackupFromRaw(existingRaw, forceBackup);
      }
      await this.writeGlossaryDirect(data);
      return this.getStatus();
    });
  }
}
