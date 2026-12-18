export type PresetThemeId = 'light' | 'dark';
export type ThemeMode = 'preset' | 'system' | 'custom';
export type FontScale = 'sm' | 'md' | 'lg';
export type SortMode = 'manual' | 'alpha' | 'created' | 'updated' | 'views';
export type ImportMode = 'merge' | 'replace';
export type AIProvider = 'openai-compatible' | 'gemini';

export const UNCATEGORIZED_DOMAIN_ID = 'uncategorized';

export const DOMAIN_COLOR_PALETTE = [
  '#3B7478', // 青瓷绿
  '#4E8A6E', // 竹青绿
  '#4C6882', // 静谧蓝灰
  '#7D6188', // 浅灰紫
  '#8C6D46', // 温润棕褐
  '#A66358', // 陶土红
  '#5A7B8C', // 雾青蓝
  '#7A7D82', // 素灰
] as const;

export interface CustomThemeColors {
  canvas: string;
  sidebar: string;
  surface: string;
  text: string;
  accent: string;
}

export interface CustomThemeItem {
  id: string;
  name: string;
  colors: CustomThemeColors;
}

export interface DomainItem {
  id: string;
  name: string;
  color: string;
  order: number;
}

export const RELATION_PRESET_LABELS = [
  '相关',
  '对比',
  '易混淆',
  '属于',
  '包含',
  '前置概念',
  '应用场景',
  '类比',
] as const;

export interface TermRelation {
  id: string;
  targetLabel: string;   // 目标概念名（可关联已有词条，也可自由填写任意概念）
  relation: string;      // 关系标签（如：对比、属于、前置概念、应用场景、类比）
  targetTermId?: string; // 关联词库已有词条 ID（点击图谱节点可直接跳转）
}

export interface TermEntry {
  id: string;
  term: string;
  zhTranslation: string;
  plainExplanation: string;
  domainId: string;
  tags: string[];
  note: string;
  relations?: TermRelation[]; // 可选关系思维图谱节点（默认隐藏，主动展开）
  pinned: boolean;
  favorite: boolean;
  collapsed?: boolean; // 轻度隐藏：收拢到当前列表底端小箭头
  archived?: boolean;  // 深度收纳：移入侧边栏归档箱
  order: number;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GlossaryData {
  schemaVersion: 1;
  domains: DomainItem[];
  terms: TermEntry[];
  deletedIds?: Record<string, string>; // 跨端同步删除墓碑：termId -> deletedAt ISO
}

export type FilterView =
  | { type: 'all' }
  | { type: 'pinned' }
  | { type: 'favorite' }
  | { type: 'archived' }
  | { type: 'domain'; domainId: string }
  | { type: 'tag'; tag: string };

export interface UIPreferences {
  themeMode: ThemeMode;
  theme: PresetThemeId;
  systemLightTheme: string; // PresetThemeId 或 CustomThemeItem.id
  systemDarkTheme: string;  // PresetThemeId 或 CustomThemeItem.id
  activeCustomThemeId: string | null;
  customThemes: CustomThemeItem[];
  fontScale: FontScale;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  listWidth: number;
  sortMode: SortMode;
}

export const DEFAULT_UI_PREFERENCES: UIPreferences = {
  themeMode: 'system',
  theme: 'light',
  systemLightTheme: 'light',
  systemDarkTheme: 'dark',
  activeCustomThemeId: null,
  customThemes: [],
  fontScale: 'md',
  sidebarCollapsed: false,
  sidebarWidth: 224,
  listWidth: 320,
  sortMode: 'manual',
};

export interface AISettingsPublic {
  enabled: boolean;
  provider: AIProvider;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  storageEncrypted: boolean;
}

export interface AISettingsSaveInput {
  enabled: boolean;
  provider: AIProvider;
  baseUrl: string;
  model: string;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface AIGenerateRequest {
  term: string;
  domainName?: string;
}

export interface AIGenerateResult {
  zhTranslation: string;
  plainExplanation: string;
  noteSuggestion: string;
}

export interface SyncSettingsPublic {
  gistId: string;
  hasToken: boolean;
  lastSyncedAt: string | null;
  storageEncrypted: boolean;
}

export interface SyncSettingsSaveInput {
  gistId?: string;
  token?: string;
  clearToken?: boolean;
}

export interface SyncRunResult {
  data: GlossaryData;
  status: DataStatusInfo;
  gistId: string;
  syncedAt: string;
  summary: string;
}

export interface DataStatusInfo {
  dataDir: string;
  glossaryFile: string;
  backupCount: number;
  lastSavedAt: string | null;
}

export interface ActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  canceled?: boolean;
}

export interface LexiNoteApi {
  isDesktop: boolean;
  loadGlossary: () => Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo }>>;
  saveGlossary: (data: GlossaryData) => Promise<ActionResult<DataStatusInfo>>;
  getDataStatus: () => Promise<ActionResult<DataStatusInfo>>;
  chooseDataDir: () => Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo }>>;
  openDataDir: () => Promise<ActionResult>;
  exportJson: (data: GlossaryData) => Promise<ActionResult<string>>;
  importJson: (mode: ImportMode) => Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo; importedCount: number }>>;
  importJsonText: (
    rawJson: string,
    mode: ImportMode
  ) => Promise<ActionResult<{ data: GlossaryData; status: DataStatusInfo; importedCount: number }>>;
  exportMarkdown: (data: GlossaryData) => Promise<ActionResult<string>>;
  loadPreferences: () => Promise<ActionResult<UIPreferences>>;
  savePreferences: (prefs: UIPreferences) => Promise<ActionResult>;
  getAISettings: () => Promise<ActionResult<AISettingsPublic>>;
  saveAISettings: (input: AISettingsSaveInput) => Promise<ActionResult<AISettingsPublic>>;
  testAIConnection: () => Promise<ActionResult<string>>;
  generateWithAI: (req: AIGenerateRequest) => Promise<ActionResult<AIGenerateResult>>;
  getSyncSettings: () => Promise<ActionResult<SyncSettingsPublic>>;
  saveSyncSettings: (input: SyncSettingsSaveInput) => Promise<ActionResult<SyncSettingsPublic>>;
  syncNow: (localData: GlossaryData) => Promise<ActionResult<SyncRunResult>>;
}

declare global {
  interface Window {
    lexinote?: LexiNoteApi;
  }
}
