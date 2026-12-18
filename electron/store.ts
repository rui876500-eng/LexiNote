import fs from 'node:fs';
import path from 'node:path';
import { createSeedGlossaryData } from '../src/shared/seedData';
import {
  exportGlossaryToMarkdown,
  mergeGlossaryData,
  validateGlossaryData,
} from '../src/shared/termLogic';
import { normalizePreferences } from '../src/shared/themePalette';
import {
  AIProvider,
  DataStatusInfo,
  DEFAULT_UI_PREFERENCES,
  GlossaryData,
  ImportMode,
  UIPreferences,
} from '../src/shared/types';

export interface StoredAIConfig {
  enabled: boolean;
  provider: AIProvider;
  baseUrl: string;
  model: string;
  encryptedApiKeyBase64?: string;
  plainApiKeyFallback?: string;
}

export interface StoredSyncConfig {
  gistId: string;
  encryptedTokenBase64?: string;
  plainTokenFallback?: string;
  lastSyncedAt: string | null;
}

export interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
}

export interface AppConfigFile {
  dataDir: string;
  uiPreferences: UIPreferences;
  windowBounds?: WindowBounds;
  ai: StoredAIConfig;
  sync: StoredSyncConfig;
}

const MAX_BACKUPS = 10;
const AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000;

export function writeFileAtomic(targetPath: string, content: string): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf-8');
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch {
    fs.copyFileSync(tmpPath, targetPath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
  }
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

export class GlossaryFileStore {
  private readonly configDir: string;
  private readonly configPath: string;
  private lastBackupMs = 0;
  private lastSavedAt: string | null = null;

  constructor(configDir: string) {
    this.configDir = configDir;
    this.configPath = path.join(configDir, 'app-config.json');
    fs.mkdirSync(configDir, { recursive: true });
  }

  private createDefaultConfig(): AppConfigFile {
    return {
      dataDir: path.join(this.configDir, 'data'),
      uiPreferences: { ...DEFAULT_UI_PREFERENCES },
      ai: {
        enabled: false,
        provider: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
      },
      sync: {
        gistId: '',
        lastSyncedAt: null,
      },
    };
  }

  readConfig(): AppConfigFile {
    const defaults = this.createDefaultConfig();
    if (!fs.existsSync(this.configPath)) {
      writeFileAtomic(this.configPath, JSON.stringify(defaults, null, 2));
      return defaults;
    }

    try {
      const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf-8')) as Partial<AppConfigFile>;
      return {
        dataDir: typeof raw.dataDir === 'string' && raw.dataDir.trim() ? raw.dataDir : defaults.dataDir,
        uiPreferences: normalizePreferences(raw.uiPreferences),
        windowBounds: raw.windowBounds,
        ai: {
          ...defaults.ai,
          ...(raw.ai ?? {}),
        },
        sync: {
          ...defaults.sync,
          ...(raw.sync ?? {}),
        },
      };
    } catch {
      writeFileAtomic(this.configPath, JSON.stringify(defaults, null, 2));
      return defaults;
    }
  }

  writeConfig(config: AppConfigFile): void {
    writeFileAtomic(this.configPath, JSON.stringify(config, null, 2));
  }

  getDataDir(): string {
    const cfg = this.readConfig();
    fs.mkdirSync(cfg.dataDir, { recursive: true });
    return cfg.dataDir;
  }

  getGlossaryPath(dataDir?: string): string {
    return path.join(dataDir ?? this.getDataDir(), 'glossary.json');
  }

  getBackupsDir(dataDir?: string): string {
    return path.join(dataDir ?? this.getDataDir(), 'backups');
  }

  listBackups(dataDir?: string): string[] {
    const dir = this.getBackupsDir(dataDir);
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((name) => name.startsWith('glossary-') && name.endsWith('.json'))
      .sort()
      .reverse();
  }

  getDataStatus(): DataStatusInfo {
    const dataDir = this.getDataDir();
    const glossaryFile = this.getGlossaryPath(dataDir);
    const backups = this.listBackups(dataDir);
    let lastSavedAt = this.lastSavedAt;
    if (!lastSavedAt && fs.existsSync(glossaryFile)) {
      lastSavedAt = fs.statSync(glossaryFile).mtime.toISOString();
    }
    return {
      dataDir,
      glossaryFile,
      backupCount: backups.length,
      lastSavedAt,
    };
  }

  createBackupIfNeeded(force = false): void {
    const dataDir = this.getDataDir();
    const glossaryFile = this.getGlossaryPath(dataDir);
    if (!fs.existsSync(glossaryFile)) return;

    const now = Date.now();
    if (!force && now - this.lastBackupMs < AUTO_BACKUP_INTERVAL_MS) {
      return;
    }

    const backupsDir = this.getBackupsDir(dataDir);
    fs.mkdirSync(backupsDir, { recursive: true });

    const stamp = formatBackupTimestamp(new Date(now));
    let backupName = `glossary-${stamp}.json`;
    let backupPath = path.join(backupsDir, backupName);
    let suffix = 1;
    while (fs.existsSync(backupPath)) {
      backupName = `glossary-${stamp}-${suffix}.json`;
      backupPath = path.join(backupsDir, backupName);
      suffix += 1;
    }

    fs.copyFileSync(glossaryFile, backupPath);
    this.lastBackupMs = now;

    const allBackups = this.listBackups(dataDir);
    if (allBackups.length > MAX_BACKUPS) {
      for (const stale of allBackups.slice(MAX_BACKUPS)) {
        try {
          fs.unlinkSync(path.join(backupsDir, stale));
        } catch {
          // ignore
        }
      }
    }
  }

  /** If migrating from legacy v1 app folder (%APPDATA%/词匣/data/glossary.json), copy once safely */
  migrateLegacyGlossaryIfAvailable(legacyDir: string): void {
    const glossaryFile = this.getGlossaryPath();
    if (fs.existsSync(glossaryFile)) return;
    const legacyGlossary = path.join(legacyDir, 'data', 'glossary.json');
    if (fs.existsSync(legacyGlossary)) {
      try {
        const parsed = validateGlossaryData(
          JSON.parse(fs.readFileSync(legacyGlossary, 'utf-8')) as unknown
        );
        writeFileAtomic(glossaryFile, JSON.stringify(parsed, null, 2));
      } catch {
        // ignore invalid legacy file
      }
    }
  }

  loadGlossary(): { data: GlossaryData; status: DataStatusInfo } {
    const glossaryFile = this.getGlossaryPath();
    if (!fs.existsSync(glossaryFile)) {
      const seed = createSeedGlossaryData();
      writeFileAtomic(glossaryFile, JSON.stringify(seed, null, 2));
      this.lastSavedAt = new Date().toISOString();
      return { data: seed, status: this.getDataStatus() };
    }

    const raw = JSON.parse(fs.readFileSync(glossaryFile, 'utf-8')) as unknown;
    const validated = validateGlossaryData(raw);
    return { data: validated, status: this.getDataStatus() };
  }

  saveGlossary(data: GlossaryData, forceBackup = false): DataStatusInfo {
    const validated = validateGlossaryData(data);
    this.createBackupIfNeeded(forceBackup);
    const glossaryFile = this.getGlossaryPath();
    writeFileAtomic(glossaryFile, JSON.stringify(validated, null, 2));
    this.lastSavedAt = new Date().toISOString();
    return this.getDataStatus();
  }

  setDataDir(nextDir: string): { data: GlossaryData; status: DataStatusInfo } {
    const resolvedDir = path.resolve(nextDir);
    fs.mkdirSync(resolvedDir, { recursive: true });

    const targetGlossary = this.getGlossaryPath(resolvedDir);
    const currentGlossary = this.getGlossaryPath();

    if (fs.existsSync(targetGlossary)) {
      const parsed = JSON.parse(fs.readFileSync(targetGlossary, 'utf-8')) as unknown;
      validateGlossaryData(parsed);
    } else if (fs.existsSync(currentGlossary)) {
      fs.copyFileSync(currentGlossary, targetGlossary);
    }

    const cfg = this.readConfig();
    cfg.dataDir = resolvedDir;
    this.writeConfig(cfg);
    this.lastBackupMs = 0;

    return this.loadGlossary();
  }

  importFromJsonString(
    rawJson: string,
    mode: ImportMode
  ): { data: GlossaryData; status: DataStatusInfo; importedCount: number } {
    let raw: unknown;
    try {
      raw = JSON.parse(rawJson) as unknown;
    } catch {
      throw new Error('JSON 文本格式有误，无法解析，请确认内容完整无缺。');
    }
    const incoming = validateGlossaryData(raw);
    const { data: current } = this.loadGlossary();

    if (mode === 'replace') {
      const status = this.saveGlossary(incoming, true);
      return { data: incoming, status, importedCount: incoming.terms.length };
    }

    const { merged, importedCount } = mergeGlossaryData(current, incoming);
    const status = this.saveGlossary(merged, true);
    return { data: merged, status, importedCount };
  }

  importFromFile(
    filePath: string,
    mode: ImportMode
  ): { data: GlossaryData; status: DataStatusInfo; importedCount: number } {
    return this.importFromJsonString(fs.readFileSync(filePath, 'utf-8'), mode);
  }

  exportJsonToFile(data: GlossaryData, targetPath: string): string {
    const validated = validateGlossaryData(data);
    writeFileAtomic(targetPath, JSON.stringify(validated, null, 2));
    return targetPath;
  }

  exportMarkdownToFile(data: GlossaryData, targetPath: string): string {
    const validated = validateGlossaryData(data);
    const markdown = exportGlossaryToMarkdown(validated);
    writeFileAtomic(targetPath, markdown);
    return targetPath;
  }

  loadPreferences(): UIPreferences {
    return this.readConfig().uiPreferences;
  }

  savePreferences(prefs: UIPreferences): void {
    const cfg = this.readConfig();
    cfg.uiPreferences = normalizePreferences(prefs);
    this.writeConfig(cfg);
  }

  loadWindowBounds(): WindowBounds | undefined {
    return this.readConfig().windowBounds;
  }

  saveWindowBounds(bounds: WindowBounds): void {
    const cfg = this.readConfig();
    cfg.windowBounds = bounds;
    this.writeConfig(cfg);
  }
}
