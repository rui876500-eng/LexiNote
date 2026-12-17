import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  FolderOpen,
  Loader2,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PRESET_THEMES, resolveActiveThemeColors } from '../../shared/themePalette';
import {
  AIProvider,
  AISettingsPublic,
  CustomThemeColors,
  CustomThemeItem,
  DataStatusInfo,
  FontScale,
  GlossaryData,
  ImportMode,
  SyncSettingsPublic,
  ThemeMode,
  UIPreferences,
} from '../../shared/types';
import { lexinoteApi } from '../api';

interface SettingsModalProps {
  open: boolean;
  fullScreen?: boolean;
  initialTab?: 'appearance' | 'sync' | 'ai';
  preferences: UIPreferences;
  systemPrefersDark: boolean;
  dataStatus: DataStatusInfo | null;
  glossaryData: GlossaryData;
  aiSettings: AISettingsPublic | null;
  syncSettings: SyncSettingsPublic | null;
  syncing: boolean;
  onClose: () => void;
  onUpdatePreferences: (patch: Partial<UIPreferences>) => void;
  onResetLayout: () => void;
  onDataReplaced: (data: GlossaryData, status: DataStatusInfo, message: string) => void;
  onAISettingsUpdated: (settings: AISettingsPublic) => void;
  onSyncSettingsUpdated: (settings: SyncSettingsPublic) => void;
  onRunSync: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const FONT_SCALES: Array<{ id: FontScale; label: string }> = [
  { id: 'sm', label: '紧凑' },
  { id: 'md', label: '标准' },
  { id: 'lg', label: '舒适大字' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  fullScreen = false,
  initialTab = 'appearance',
  preferences,
  systemPrefersDark,
  dataStatus,
  glossaryData,
  aiSettings,
  syncSettings,
  syncing,
  onClose,
  onUpdatePreferences,
  onResetLayout,
  onDataReplaced,
  onAISettingsUpdated,
  onSyncSettingsUpdated,
  onRunSync,
  onNotify,
}) => {
  const [tab, setTab] = useState<'appearance' | 'sync' | 'ai'>(initialTab);

  // Custom theme editor state
  const [customName, setCustomName] = useState('我的配色');
  const [customColors, setCustomColors] = useState<CustomThemeColors>(() =>
    resolveActiveThemeColors(preferences, systemPrefersDark)
  );

  // Gist Sync form state
  const [syncTokenInput, setSyncTokenInput] = useState('');
  const [syncGistId, setSyncGistId] = useState('');
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  // AI form state
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiProvider, setAiProvider] = useState<AIProvider>('openai-compatible');
  const [aiBaseUrl, setAiBaseUrl] = useState('https://api.openai.com/v1');
  const [aiModel, setAiModel] = useState('gpt-4o-mini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setAiFeedback(null);
      setSyncFeedback(null);
      setApiKeyInput('');
      setSyncTokenInput('');
      setCustomColors(resolveActiveThemeColors(preferences, systemPrefersDark));
      if (aiSettings) {
        setAiEnabled(aiSettings.enabled);
        setAiProvider(aiSettings.provider);
        setAiBaseUrl(aiSettings.baseUrl);
        setAiModel(aiSettings.model);
      }
      if (syncSettings) {
        setSyncGistId(syncSettings.gistId);
      }
    }
  }, [open, initialTab, aiSettings, syncSettings]);

  if (!open) return null;

  const allSelectableThemes = [
    ...PRESET_THEMES.map((t) => ({ id: t.id, label: `预设 · ${t.name}` })),
    ...preferences.customThemes.map((c) => ({ id: c.id, label: `自定义 · ${c.name}` })),
  ];

  const handleSaveCustomTheme = (setAsDefault: boolean) => {
    const cleanName = customName.trim() || `自定义 ${preferences.customThemes.length + 1}`;
    const newItem: CustomThemeItem = {
      id: `custom-${Date.now()}`,
      name: cleanName,
      colors: { ...customColors },
    };
    const nextList = [...preferences.customThemes, newItem];
    onUpdatePreferences({
      customThemes: nextList,
      ...(setAsDefault ? { themeMode: 'custom', activeCustomThemeId: newItem.id } : {}),
    });
    onNotify(setAsDefault ? `已保存「${cleanName}」并设为默认配色` : `已保存自定义配色「${cleanName}」`);
  };

  const handleDeleteCustomTheme = (id: string) => {
    const nextList = preferences.customThemes.filter((c) => c.id !== id);
    const patch: Partial<UIPreferences> = { customThemes: nextList };
    if (preferences.activeCustomThemeId === id) {
      if (nextList.length > 0) {
        patch.activeCustomThemeId = nextList[0].id;
      } else {
        patch.activeCustomThemeId = null;
        if (preferences.themeMode === 'custom') patch.themeMode = 'preset';
      }
    }
    if (preferences.systemLightTheme === id) patch.systemLightTheme = 'celadon';
    if (preferences.systemDarkTheme === id) patch.systemDarkTheme = 'pine-night';
    onUpdatePreferences(patch);
  };

  const handleSaveSync = async (clearToken = false) => {
    setSyncSaving(true);
    setSyncFeedback(null);
    const res = await lexinoteApi.saveSyncSettings({
      gistId: syncGistId,
      token: syncTokenInput.trim() || undefined,
      clearToken,
    });
    setSyncSaving(false);
    if (!res.ok || !res.data) {
      setSyncFeedback(res.error ?? '保存失败');
      return;
    }
    onSyncSettingsUpdated(res.data);
    setSyncTokenInput('');
    setSyncFeedback(clearToken ? '已清除本地保存的 GitHub Token。' : '同步配置已保存。');
  };

  const handleSyncClick = async () => {
    setSyncFeedback(null);
    if (syncTokenInput.trim() || syncGistId !== (syncSettings?.gistId ?? '')) {
      const saved = await lexinoteApi.saveSyncSettings({
        gistId: syncGistId,
        token: syncTokenInput.trim() || undefined,
      });
      if (saved.ok && saved.data) {
        onSyncSettingsUpdated(saved.data);
        setSyncTokenInput('');
      }
    }
    await onRunSync();
  };

  const handleProviderSwitch = (next: AIProvider) => {
    setAiProvider(next);
    if (next === 'gemini') {
      if (!aiBaseUrl || aiBaseUrl.includes('openai')) {
        setAiBaseUrl('https://generativelanguage.googleapis.com/v1beta');
      }
      if (!aiModel || aiModel.startsWith('gpt-')) {
        setAiModel('gemini-2.5-flash');
      }
    } else {
      if (!aiBaseUrl || aiBaseUrl.includes('googleapis')) {
        setAiBaseUrl('https://api.openai.com/v1');
      }
      if (!aiModel || aiModel.startsWith('gemini')) {
        setAiModel('gpt-4o-mini');
      }
    }
  };

  const handleSaveAI = async (clearKey = false) => {
    setAiSaving(true);
    setAiFeedback(null);
    const res = await lexinoteApi.saveAISettings({
      enabled: aiEnabled,
      provider: aiProvider,
      baseUrl: aiBaseUrl,
      model: aiModel,
      apiKey: apiKeyInput.trim() || undefined,
      clearApiKey: clearKey,
    });
    setAiSaving(false);

    if (!res.ok || !res.data) {
      setAiFeedback(res.error ?? '保存失败');
      return;
    }
    onAISettingsUpdated(res.data);
    setApiKeyInput('');
    setAiFeedback(clearKey ? '已清除本地保存的 API Key。' : 'AI 配置已保存。');
  };

  const handleTestAI = async () => {
    setAiTesting(true);
    setAiFeedback(null);
    const saved = await lexinoteApi.saveAISettings({
      enabled: aiEnabled,
      provider: aiProvider,
      baseUrl: aiBaseUrl,
      model: aiModel,
      apiKey: apiKeyInput.trim() || undefined,
    });
    if (saved.ok && saved.data) {
      onAISettingsUpdated(saved.data);
      setApiKeyInput('');
    }
    const res = await lexinoteApi.testAIConnection();
    setAiTesting(false);
    setAiFeedback(res.ok ? (res.data ?? '连接成功！') : (res.error ?? '连接失败'));
  };

  const handleChooseDir = async () => {
    const res = await lexinoteApi.chooseDataDir();
    if (res.canceled) return;
    if (!res.ok || !res.data) {
      onNotify(res.error ?? '更改目录失败');
      return;
    }
    onDataReplaced(res.data.data, res.data.status, `词库目录已切换至：${res.data.status.dataDir}`);
  };

  const handleExportJson = async () => {
    const res = await lexinoteApi.exportJson(glossaryData);
    if (res.canceled) return;
    onNotify(res.ok ? `已导出 JSON 备份：${res.data}` : (res.error ?? '导出失败'));
  };

  const handleExportMarkdown = async () => {
    const res = await lexinoteApi.exportMarkdown(glossaryData);
    if (res.canceled) return;
    onNotify(res.ok ? `已导出 Markdown 文档：${res.data}` : (res.error ?? '导出失败'));
  };

  const handleImportJson = async (mode: ImportMode) => {
    const res = await lexinoteApi.importJson(mode);
    if (res.canceled) return;
    if (!res.ok || !res.data) {
      onNotify(res.error ?? '导入失败');
      return;
    }
    const label = mode === 'merge' ? '合并导入' : '覆盖恢复';
    onDataReplaced(
      res.data.data,
      res.data.status,
      `${label}成功，处理了 ${res.data.importedCount} 条词条。`
    );
  };

  const panelContent = (
    <div
      className={
        fullScreen
          ? 'flex h-full w-full flex-col overflow-hidden'
          : 'flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl'
      }
      style={{
        backgroundColor: 'var(--bg-canvas)',
        border: fullScreen ? 'none' : '1px solid var(--border-strong)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div
        className="flex h-12 shrink-0 items-center justify-between px-5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <span className="text-[14px] font-semibold">偏好与设置</span>
        {!fullScreen && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div
        className="flex shrink-0 items-center gap-1 overflow-x-auto px-4 sm:px-5 pt-2"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        {[
          { id: 'appearance' as const, label: '外观与配色', icon: <Palette size={14} /> },
          { id: 'sync' as const, label: '同步与备份', icon: <Cloud size={14} /> },
          { id: 'ai' as const, label: 'AI 辅助（可选）', icon: <Sparkles size={14} /> },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] transition-colors cursor-pointer"
              style={{
                borderColor: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: active ? 500 : 400,
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-5 space-y-5 text-[13px]">
        {tab === 'appearance' && (
          <>
            {/* Theme Mode Switcher */}
            <section className="space-y-2.5">
              <div className="font-medium">配色模式</div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'preset', label: '精选配色' },
                    { id: 'system', label: '跟随系统浅/深色' },
                    { id: 'custom', label: '使用自定义配色' },
                  ] as Array<{ id: ThemeMode; label: string }>
                ).map((m) => {
                  const active = preferences.themeMode === m.id;
                  const disabled = m.id === 'custom' && preferences.customThemes.length === 0;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (m.id === 'custom') {
                          onUpdatePreferences({
                            themeMode: 'custom',
                            activeCustomThemeId:
                              preferences.activeCustomThemeId ??
                              preferences.customThemes[0]?.id ??
                              null,
                          });
                        } else {
                          onUpdatePreferences({ themeMode: m.id });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors cursor-pointer disabled:opacity-40"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      {m.id === 'system' && <Monitor size={13} />}
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* System Auto-Follow Pair */}
            {preferences.themeMode === 'system' && (
              <section
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg p-3.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    系统为浅色时使用
                  </label>
                  <select
                    value={preferences.systemLightTheme}
                    onChange={(e) => onUpdatePreferences({ systemLightTheme: e.target.value })}
                    className="w-full rounded-md px-2.5 py-1.5 text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {allSelectableThemes.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    系统为深色时使用
                  </label>
                  <select
                    value={preferences.systemDarkTheme}
                    onChange={(e) => onUpdatePreferences({ systemDarkTheme: e.target.value })}
                    className="w-full rounded-md px-2.5 py-1.5 text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {allSelectableThemes.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            )}

            {/* 5 Curated Presets */}
            <section className="space-y-2.5">
              <div className="font-medium">精选内置配色（点击即切换）</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRESET_THEMES.map((card) => {
                  const active =
                    preferences.themeMode === 'preset' && preferences.theme === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() =>
                        onUpdatePreferences({ themeMode: 'preset', theme: card.id })
                      }
                      className="flex items-center gap-3 rounded-lg p-3 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: card.colors.canvas,
                        color: card.colors.text,
                        border: active
                          ? `2px solid ${card.colors.accent}`
                          : '1px solid var(--border-subtle)',
                      }}
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border"
                        style={{
                          backgroundColor: card.colors.surface,
                          borderColor: 'rgba(128,128,128,0.2)',
                        }}
                      >
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: card.colors.accent }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium">{card.name}</div>
                        <div className="text-[11px] opacity-75">{card.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Custom Theme Studio */}
            <section
              className="rounded-lg p-4 space-y-3.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">自定义配色（可保存并设为默认）</div>
                  <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    自由微调 5 个核心色，保存后下次打开自动沿用
                  </div>
                </div>
              </div>

              {/* Saved Custom Themes */}
              {preferences.customThemes.length > 0 && (
                <div className="space-y-1.5">
                  {preferences.customThemes.map((ct) => {
                    const active =
                      preferences.themeMode === 'custom' &&
                      preferences.activeCustomThemeId === ct.id;
                    return (
                      <div
                        key={ct.id}
                        className="flex items-center justify-between gap-2 rounded-md px-3 py-2"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          border: active
                            ? '1.5px solid var(--accent)'
                            : '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-4 w-4 rounded-full shrink-0 border"
                            style={{
                              backgroundColor: ct.colors.canvas,
                              borderColor: ct.colors.accent,
                            }}
                          />
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: ct.colors.accent }}
                          />
                          <span className="truncate text-[12.5px] font-medium">{ct.name}</span>
                          {active && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10.5px]"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              当前默认
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!active && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdatePreferences({
                                  themeMode: 'custom',
                                  activeCustomThemeId: ct.id,
                                })
                              }
                              className="rounded px-2 py-0.5 text-[11.5px] cursor-pointer"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              设为默认
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomName(ct.name);
                              setCustomColors({ ...ct.colors });
                            }}
                            className="rounded px-2 py-0.5 text-[11.5px] cursor-pointer"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            载入微调
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomTheme(ct.id)}
                            title="删除此自定义配色"
                            className="rounded p-1 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 5 Color Pickers */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {(
                  [
                    { key: 'canvas', label: '阅读背景' },
                    { key: 'sidebar', label: '侧栏底色' },
                    { key: 'surface', label: '卡片表面' },
                    { key: 'text', label: '主文字' },
                    { key: 'accent', label: '点缀色' },
                  ] as Array<{ key: keyof CustomThemeColors; label: string }>
                ).map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <input
                      type="color"
                      value={customColors[field.key]}
                      onChange={(e) =>
                        setCustomColors((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="text-[11.5px] truncate">{field.label}</span>
                  </label>
                ))}
              </div>

              {/* Mini Preview Strip of Custom Colors */}
              <div
                className="flex items-center justify-between rounded-md px-3 py-2 text-[12px]"
                style={{
                  backgroundColor: customColors.canvas,
                  color: customColors.text,
                  border: `1px solid ${customColors.accent}`,
                }}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="rounded px-2 py-0.5 text-[11px]"
                    style={{ backgroundColor: customColors.surface, color: customColors.text }}
                  >
                    卡片预览 · 幂等性
                  </span>
                </span>
                <span
                  className="rounded px-2 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: customColors.accent, color: '#FFFFFF' }}
                >
                  点缀按钮
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="给这套配色起个名字..."
                  className="min-w-32 flex-1 rounded-md px-2.5 py-1.5 text-[12.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleSaveCustomTheme(true)}
                  className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  <Plus size={13} />
                  <span>保存并设为默认</span>
                </button>
              </div>
            </section>

            {/* Font Scale & Layout Reset */}
            <section className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="font-medium">阅读字号</div>
                <div className="flex items-center gap-2">
                  {FONT_SCALES.map((fs) => {
                    const active = preferences.fontScale === fs.id;
                    return (
                      <button
                        key={fs.id}
                        type="button"
                        onClick={() => onUpdatePreferences({ fontScale: fs.id })}
                        className="rounded-md px-3 py-1 text-[12px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: active ? 'var(--accent)' : 'var(--text-secondary)',
                          border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        {fs.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {lexinoteApi.isDesktop && (
                <button
                  type="button"
                  onClick={onResetLayout}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[12px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>恢复三栏默认宽度</span>
                </button>
              )}
            </section>
          </>
        )}

        {tab === 'sync' && (
          <>
            {/* Private GitHub Gist Two-Way Sync */}
            <section
              className="rounded-lg p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">私密 GitHub Gist 双向同步（电脑 ↔ 手机）</div>
                  <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    在 GitHub 生成仅勾选 <code className="font-mono">gist</code> 权限的个人令牌，两端填同一令牌即可一键智能合并
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                      GitHub Token（{syncSettings?.hasToken ? '已保存，留空保持不变' : '未配置'}）
                    </label>
                    {syncSettings?.hasToken && (
                      <button
                        type="button"
                        onClick={() => handleSaveSync(true)}
                        className="text-[11.5px] underline cursor-pointer"
                        style={{ color: 'var(--danger)' }}
                      >
                        清除令牌
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    value={syncTokenInput}
                    onChange={(e) => setSyncTokenInput(e.target.value)}
                    placeholder={syncSettings?.hasToken ? '••••••••••••••••' : '粘贴仅含 gist 权限的 Token'}
                    className="w-full rounded-md px-3 py-1.5 font-mono text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    私密 Gist ID（选填：留空首次同步会自动查找或创建）
                  </label>
                  <input
                    type="text"
                    value={syncGistId}
                    onChange={(e) => setSyncGistId(e.target.value)}
                    placeholder="首次同步成功后会自动回填"
                    className="w-full rounded-md px-3 py-1.5 font-mono text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>
              </div>

              {syncSettings?.lastSyncedAt && (
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  上次同步：{new Date(syncSettings.lastSyncedAt).toLocaleString('zh-CN')}
                </div>
              )}

              {syncFeedback && (
                <div
                  className="rounded-md px-3 py-2 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {syncFeedback}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleSyncClick}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  <span>{syncing ? '同步中...' : '立即双向同步'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSync(false)}
                  disabled={syncSaving}
                  className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Check size={13} />
                  <span>仅保存配置</span>
                </button>
              </div>
            </section>

            {/* Local Data Dir (Desktop Only) */}
            {lexinoteApi.isDesktop && (
              <section
                className="rounded-lg p-3.5 space-y-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  本机词库文件夹（已保留 {dataStatus?.backupCount ?? 0} 份自动历史备份）
                </div>
                <div className="break-all font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>
                  {dataStatus?.dataDir ?? '加载中...'}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void lexinoteApi.openDataDir()}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <FolderOpen size={13} />
                    <span>打开文件夹</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleChooseDir}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    <span>更换存放目录</span>
                  </button>
                </div>
              </section>
            )}

            {/* Universal Import / Export */}
            <section className="space-y-2.5">
              <div className="font-medium">手动导入与导出（离线兜底）</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Download size={13} />
                  <span>导出 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Download size={13} />
                  <span>导出 Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleImportJson('merge')}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Upload size={13} />
                  <span>合并导入 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleImportJson('replace')}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                  }}
                >
                  <Upload size={13} />
                  <span>覆盖恢复 JSON</span>
                </button>
              </div>
            </section>
          </>
        )}

        {tab === 'ai' && (
          <>
            <div
              className="flex items-center justify-between gap-3 rounded-lg p-3.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="font-medium">开启 AI 草稿辅助（默认关闭）</div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  LexiNote 以你自己写大白话为主；关闭时编辑页面完全不显示 AI 入口，保持界面极度干净
                </div>
              </div>
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer"
              />
            </div>

            {aiEnabled && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    接口协议类型
                  </label>
                  <select
                    value={aiProvider}
                    onChange={(e) => handleProviderSwitch(e.target.value as AIProvider)}
                    className="w-full rounded-md px-3 py-2 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <option value="openai-compatible">
                      OpenAI 兼容接口（OpenAI / DeepSeek / 本地 Ollama）
                    </option>
                    <option value="gemini">Google Gemini 原生接口</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    接口地址（Base URL）
                  </label>
                  <input
                    type="text"
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    className="w-full rounded-md px-3 py-2 font-mono text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    模型名称（Model）
                  </label>
                  <input
                    type="text"
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="w-full rounded-md px-3 py-2 font-mono text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                      API Key（{aiSettings?.hasApiKey ? '已保存，留空不变' : '未配置'}）
                    </label>
                    {aiSettings?.hasApiKey && (
                      <button
                        type="button"
                        onClick={() => handleSaveAI(true)}
                        className="text-[11.5px] underline cursor-pointer"
                        style={{ color: 'var(--danger)' }}
                      >
                        清除密钥
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={aiSettings?.hasApiKey ? '••••••••••••••••' : '输入 API Key'}
                    className="w-full rounded-md px-3 py-2 font-mono text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>
              </div>
            )}

            {aiFeedback && (
              <div
                className="rounded-md px-3 py-2 text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {aiFeedback}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSaveAI(false)}
                disabled={aiSaving}
                className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-foreground)',
                }}
              >
                {aiSaving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                <span>保存设置</span>
              </button>
              {aiEnabled && (
                <button
                  type="button"
                  onClick={handleTestAI}
                  disabled={aiTesting}
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {aiTesting && <Loader2 size={13} className="animate-spin" />}
                  <span>测试连通性</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );

  if (fullScreen) {
    return panelContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.35)' }}
      onClick={onClose}
    >
      {panelContent}
    </div>
  );
};
