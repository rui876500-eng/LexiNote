import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Cloud,
  Download,
  FolderOpen,
  Loader2,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getReadableForeground,
  PRESET_THEMES,
  resolveActiveThemeColors,
} from '../../shared/themePalette';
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
  UIPreferences,
} from '../../shared/types';
import { lexinoteApi } from '../api';
import { copyTextToClipboard } from '../utils/clipboard';

export interface SyncActionOutcome {
  ok: boolean;
  message: string;
}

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
  onRunSync: () => Promise<SyncActionOutcome>;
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

  // Custom theme editor state (supports in-place edit via editingCustomId)
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customName, setCustomName] = useState('我的配色');
  const [customColors, setCustomColors] = useState<CustomThemeColors>(() =>
    resolveActiveThemeColors(preferences, systemPrefersDark)
  );

  // Gist Sync form state
  const [syncTokenInput, setSyncTokenInput] = useState('');
  const [syncGistId, setSyncGistId] = useState('');
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClearToken, setConfirmClearToken] = useState(false);

  // Destructive import / paste fallback state
  const [confirmReplaceImport, setConfirmReplaceImport] = useState(false);
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [pasteJsonText, setPasteJsonText] = useState('');
  const [confirmReplacePaste, setConfirmReplacePaste] = useState(false);

  // AI form state
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiProvider, setAiProvider] = useState<AIProvider>('openai-compatible');
  const [aiBaseUrl, setAiBaseUrl] = useState('https://api.openai.com/v1');
  const [aiModel, setAiModel] = useState('gpt-4o-mini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmClearKey, setConfirmClearKey] = useState(false);

  const wasOpenRef = useRef(false);

  // Reset modal tab and transient banners ONLY on open transition (false -> true).
  // Never depend on aiSettings / syncSettings so saving/testing/syncing never kicks user back!
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setTab(initialTab);
      setAiFeedback(null);
      setSyncFeedback(null);
      setApiKeyInput('');
      setSyncTokenInput('');
      setEditingCustomId(null);
      setConfirmClearToken(false);
      setConfirmClearKey(false);
      setConfirmReplaceImport(false);
      setConfirmReplacePaste(false);
      setPasteImportOpen(false);
      setPasteJsonText('');
      setCustomColors(resolveActiveThemeColors(preferences, systemPrefersDark));
    }
    wasOpenRef.current = open;
  }, [open, initialTab, preferences, systemPrefersDark]);

  // Sync persisted AI fields independently without resetting active tab or feedback
  useEffect(() => {
    if (!aiSettings) return;
    setAiEnabled(aiSettings.enabled);
    setAiProvider(aiSettings.provider);
    setAiBaseUrl(aiSettings.baseUrl);
    setAiModel(aiSettings.model);
  }, [aiSettings]);

  // Sync persisted Gist ID independently without resetting active tab or feedback
  useEffect(() => {
    if (!syncSettings) return;
    setSyncGistId(syncSettings.gistId);
  }, [syncSettings]);

  // Close Settings modal cleanly on Escape without bleeding through to background views
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const allSelectableThemes = [
    ...PRESET_THEMES.map((t) => ({ id: t.id, label: `默认 · ${t.name}` })),
    ...preferences.customThemes.map((c) => ({ id: c.id, label: `自定义 · ${c.name}` })),
  ];

  const handleSaveNewCustomTheme = (setAsDefault: boolean) => {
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
    setEditingCustomId(null);
    onNotify(
      setAsDefault ? `已保存「${cleanName}」并设为默认配色` : `已保存自定义配色「${cleanName}」`
    );
  };

  const handleUpdateExistingCustomTheme = () => {
    if (!editingCustomId) return;
    const cleanName = customName.trim() || '我的配色';
    const nextList = preferences.customThemes.map((item) =>
      item.id === editingCustomId
        ? { ...item, name: cleanName, colors: { ...customColors } }
        : item
    );
    onUpdatePreferences({
      customThemes: nextList,
      themeMode: 'custom',
      activeCustomThemeId: editingCustomId,
    });
    setEditingCustomId(null);
    onNotify(`已更新自定义配色「${cleanName}」`);
  };

  const handleDeleteCustomTheme = (id: string) => {
    const nextList = preferences.customThemes.filter((c) => c.id !== id);
    const patch: Partial<UIPreferences> = { customThemes: nextList };
    if (preferences.activeCustomThemeId === id) {
      if (nextList.length > 0) {
        patch.activeCustomThemeId = nextList[0].id;
      } else {
        patch.activeCustomThemeId = null;
        if (preferences.themeMode === 'custom') patch.themeMode = 'system';
      }
    }
    if (preferences.systemLightTheme === id) patch.systemLightTheme = 'light';
    if (preferences.systemDarkTheme === id) patch.systemDarkTheme = 'dark';
    if (editingCustomId === id) setEditingCustomId(null);
    onUpdatePreferences(patch);
  };

  const handleSaveSync = async (clearToken = false) => {
    setSyncSaving(true);
    setSyncFeedback(null);
    setConfirmClearToken(false);
    const res = await lexinoteApi.saveSyncSettings({
      gistId: syncGistId,
      token: syncTokenInput.trim() || undefined,
      clearToken,
    });
    setSyncSaving(false);
    if (!res.ok || !res.data) {
      setSyncFeedback({ ok: false, text: res.error ?? '保存失败' });
      return;
    }
    onSyncSettingsUpdated(res.data);
    setSyncTokenInput('');
    setSyncFeedback({
      ok: true,
      text: clearToken ? '已清除本地保存的 GitHub Token。' : '同步配置已保存。',
    });
  };

  const handleSyncClick = async () => {
    setSyncFeedback(null);
    setConfirmClearToken(false);
    if (syncTokenInput.trim() || syncGistId !== (syncSettings?.gistId ?? '')) {
      const saved = await lexinoteApi.saveSyncSettings({
        gistId: syncGistId,
        token: syncTokenInput.trim() || undefined,
      });
      if (!saved.ok || !saved.data) {
        setSyncFeedback({ ok: false, text: saved.error ?? '保存同步配置失败' });
        return;
      }
      onSyncSettingsUpdated(saved.data);
      setSyncTokenInput('');
    }
    const outcome = await onRunSync();
    setSyncFeedback({ ok: outcome.ok, text: outcome.message });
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

  // Immediate persistence when toggling AI on/off so writing view reacts right away
  const handleToggleAiEnabled = async (nextEnabled: boolean) => {
    setAiEnabled(nextEnabled);
    setAiFeedback(null);
    const res = await lexinoteApi.saveAISettings({
      enabled: nextEnabled,
      provider: aiProvider,
      baseUrl: aiBaseUrl,
      model: aiModel,
      apiKey: apiKeyInput.trim() || undefined,
    });
    if (res.ok && res.data) {
      onAISettingsUpdated(res.data);
      if (apiKeyInput.trim()) setApiKeyInput('');
      setAiFeedback({
        ok: true,
        text: nextEnabled
          ? '已开启 AI 草稿辅助（如需调用远程模型请确认下方接口与密钥）。'
          : '已关闭 AI 草稿辅助，写作界面将保持完全纯净。',
      });
    } else {
      setAiFeedback({ ok: false, text: res.error ?? '切换失败' });
    }
  };

  const handleSaveAI = async (clearKey = false) => {
    setAiSaving(true);
    setAiFeedback(null);
    setConfirmClearKey(false);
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
      setAiFeedback({ ok: false, text: res.error ?? '保存失败' });
      return;
    }
    onAISettingsUpdated(res.data);
    setApiKeyInput('');
    setAiFeedback({
      ok: true,
      text: clearKey ? '已清除本地保存的 API Key。' : 'AI 配置已保存。',
    });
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
    setAiFeedback({
      ok: res.ok,
      text: res.ok ? (res.data ?? '连接成功！') : (res.error ?? '连接失败'),
    });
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
    if (res.ok) {
      const msg = `已导出 JSON 备份：${res.data}`;
      setSyncFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else {
      const err = res.error ?? '导出失败';
      setSyncFeedback({ ok: false, text: err });
      onNotify(err);
    }
  };

  const handleCopyJsonText = async () => {
    const jsonText = JSON.stringify(glossaryData, null, 2);
    const ok = await copyTextToClipboard(jsonText);
    if (ok) {
      setSyncFeedback({
        ok: true,
        text: `已复制全部词库 JSON 文本（共 ${glossaryData.terms.length} 条词条），可直接粘贴保存到备忘录或发给电脑。`,
      });
      onNotify('已复制 JSON 备份文本到剪贴板');
    } else {
      setSyncFeedback({ ok: false, text: '复制剪贴板失败，请改用「导出 JSON」或私密 Gist 同步。' });
    }
  };

  const handleExportMarkdown = async () => {
    const res = await lexinoteApi.exportMarkdown(glossaryData);
    if (res.canceled) return;
    if (res.ok) {
      const msg = `已导出 Markdown 文档：${res.data}`;
      setSyncFeedback({ ok: true, text: msg });
      onNotify(msg);
    } else {
      const err = res.error ?? '导出失败';
      setSyncFeedback({ ok: false, text: err });
      onNotify(err);
    }
  };

  const handleImportJson = async (mode: ImportMode) => {
    setConfirmReplaceImport(false);
    const res = await lexinoteApi.importJson(mode);
    if (res.canceled) return;
    if (!res.ok || !res.data) {
      setSyncFeedback({ ok: false, text: res.error ?? '导入失败' });
      onNotify(res.error ?? '导入失败');
      return;
    }
    const label = mode === 'merge' ? '合并导入' : '覆盖恢复';
    const msg = `${label}成功，处理了 ${res.data.importedCount} 条词条。`;
    setSyncFeedback({ ok: true, text: msg });
    onDataReplaced(res.data.data, res.data.status, msg);
  };

  const handleImportJsonText = async (mode: ImportMode) => {
    setConfirmReplacePaste(false);
    const res = await lexinoteApi.importJsonText(pasteJsonText, mode);
    if (!res.ok || !res.data) {
      setSyncFeedback({ ok: false, text: res.error ?? '导入失败' });
      onNotify(res.error ?? '导入失败');
      return;
    }
    const label = mode === 'merge' ? '合并导入' : '覆盖恢复';
    const msg = `${label}成功，处理了 ${res.data.importedCount} 条词条。`;
    setPasteJsonText('');
    setPasteImportOpen(false);
    setSyncFeedback({ ok: true, text: msg });
    onDataReplaced(res.data.data, res.data.status, msg);
  };

  const previewAccentFg = getReadableForeground(customColors.accent);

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
        className={`flex shrink-0 items-center justify-between ${
          fullScreen ? 'h-14 px-3' : 'h-12 px-5'
        }`}
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {fullScreen && (
            <button
              type="button"
              onClick={onClose}
              aria-label="返回词条列表"
              className="tap-press inline-flex h-10 items-center gap-1 rounded-lg px-2 text-[15px] font-medium cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={19} />
              <span>返回</span>
            </button>
          )}
          <span className={`${fullScreen ? 'text-[16px]' : 'text-[14px]'} font-semibold truncate`}>
            偏好与设置
          </span>
        </div>
        {!fullScreen && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="hover-surface rounded-md p-1 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Tabs (3-col equal width on mobile so zero clipping/overflow; natural flex on desktop) */}
      <div
        className={
          fullScreen
            ? 'grid shrink-0 grid-cols-3 px-2 pt-1'
            : 'flex shrink-0 items-center gap-1 px-5 pt-2'
        }
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        {[
          {
            id: 'appearance' as const,
            label: fullScreen ? '外观配色' : '外观与配色',
            icon: <Palette size={15} />,
          },
          {
            id: 'sync' as const,
            label: fullScreen ? '同步备份' : '同步与备份',
            icon: <Cloud size={15} />,
          },
          {
            id: 'ai' as const,
            label: fullScreen ? 'AI 辅助' : 'AI 辅助（可选）',
            icon: <Sparkles size={15} />,
          },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                fullScreen
                  ? 'tap-press py-2.5 text-[13.5px]'
                  : 'shrink-0 px-3 py-2 text-[13px]'
              }`}
              style={{
                borderColor: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                fontWeight: active ? 600 : 400,
              }}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div
        className={`flex-1 overflow-y-auto space-y-5 ${
          fullScreen ? 'px-4 py-5 pb-12 text-[14px]' : 'px-5 py-5 text-[13px]'
        }`}
      >
        {tab === 'appearance' && (
          <>
            {/* Theme Mode Switcher: Follow System (Default) / Light / Dark / Custom */}
            <section className="space-y-3">
              <div className="space-y-0.5">
                <div className="font-medium">默认配色模式</div>
                <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  默认跟随系统自动切换极简浅白与护眼深黑，也可手动固定或使用下方自定义配色
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    id: 'system',
                    label: '跟随系统',
                    icon: <Monitor size={15} />,
                    active: preferences.themeMode === 'system',
                    onClick: () => onUpdatePreferences({ themeMode: 'system' }),
                  },
                  {
                    id: 'light',
                    label: '极简浅白',
                    icon: <Sun size={15} />,
                    active: preferences.themeMode === 'preset' && preferences.theme === 'light',
                    onClick: () => onUpdatePreferences({ themeMode: 'preset', theme: 'light' }),
                  },
                  {
                    id: 'dark',
                    label: '护眼深黑',
                    icon: <Moon size={15} />,
                    active: preferences.themeMode === 'preset' && preferences.theme === 'dark',
                    onClick: () => onUpdatePreferences({ themeMode: 'preset', theme: 'dark' }),
                  },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={m.onClick}
                    className={`tap-press flex items-center justify-center gap-1.5 rounded-xl transition-colors cursor-pointer ${
                      fullScreen ? 'py-2.5 text-[13.5px]' : 'py-2 text-[12.5px]'
                    } font-medium`}
                    style={{
                      backgroundColor: m.active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      color: m.active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      border: `1.5px solid ${m.active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {/* Minimalist Light & Dark Preview Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                {PRESET_THEMES.map((card) => {
                  const active =
                    preferences.themeMode === 'preset' && preferences.theme === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onUpdatePreferences({ themeMode: 'preset', theme: card.id })}
                      className="tap-press flex items-center gap-2.5 rounded-xl p-3 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: card.colors.canvas,
                        color: card.colors.text,
                        border: active
                          ? `2px solid ${card.colors.accent}`
                          : '1px solid var(--border-subtle)',
                      }}
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          backgroundColor: card.colors.surface,
                          borderColor: 'rgba(128,128,128,0.22)',
                        }}
                      >
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: card.colors.accent }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium truncate">{card.name}</div>
                        <div className="text-[11px] opacity-70 truncate">
                          {card.isDark ? '夜间护眼深黑' : '日间极简浅白'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* System Auto-Follow Pair (shown when custom themes exist or user wants to map custom themes) */}
              {preferences.themeMode === 'system' && preferences.customThemes.length > 0 && (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="space-y-1">
                    <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      系统浅色时自动使用
                    </label>
                    <select
                      value={preferences.systemLightTheme}
                      onChange={(e) => onUpdatePreferences({ systemLightTheme: e.target.value })}
                      className="w-full rounded-lg px-2.5 py-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {allSelectableThemes.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      系统深色时自动使用
                    </label>
                    <select
                      value={preferences.systemDarkTheme}
                      onChange={(e) => onUpdatePreferences({ systemDarkTheme: e.target.value })}
                      className="w-full rounded-lg px-2.5 py-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {allSelectableThemes.map((opt) => (
                        <option
                          key={opt.id}
                          value={opt.id}
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </section>

            {/* Custom Theme Studio */}
            <section
              className="rounded-xl p-4 space-y-3.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">自定义配色工作台（保留自由定制）</div>
                  <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    自由调节 5 个核心色，支持保存多套方案、原地微调并一键设为默认
                  </div>
                </div>
              </div>

              {/* Saved Custom Themes */}
              {preferences.customThemes.length > 0 && (
                <div className="space-y-2">
                  {preferences.customThemes.map((ct) => {
                    const active =
                      preferences.themeMode === 'custom' &&
                      preferences.activeCustomThemeId === ct.id;
                    const isBeingEdited = editingCustomId === ct.id;
                    return (
                      <div
                        key={ct.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          border:
                            active || isBeingEdited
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
                            className="h-3.5 w-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: ct.colors.accent }}
                          />
                          <span className="truncate text-[13px] font-medium">{ct.name}</span>
                          {active && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[11px]"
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
                              className="tap-press rounded-lg px-2.5 py-1 text-[12px] font-medium cursor-pointer"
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
                              setEditingCustomId(ct.id);
                              setCustomName(ct.name);
                              setCustomColors({ ...ct.colors });
                            }}
                            className="tap-press rounded-lg px-2.5 py-1 text-[12px] cursor-pointer"
                            style={{
                              backgroundColor: isBeingEdited ? 'var(--accent-soft)' : 'transparent',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {isBeingEdited ? '微调中' : '微调'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomTheme(ct.id)}
                            title="删除此自定义配色"
                            aria-label={`删除自定义配色 ${ct.name}`}
                            className="tap-press rounded-lg p-1.5 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 5 Color Pickers (2-col touch grid on mobile, 5-col on desktop) */}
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
                    className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-2.5 py-2 cursor-pointer"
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
                      className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium truncate">{field.label}</div>
                      <div
                        className="font-mono text-[10.5px] uppercase truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {customColors[field.key]}
                      </div>
                    </div>
                  </label>
                ))}
              </div>

              {/* Mini Preview Strip with WCAG-readable accent foreground */}
              <div
                className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-[12.5px]"
                style={{
                  backgroundColor: customColors.canvas,
                  color: customColors.text,
                  border: `1px solid ${customColors.accent}`,
                }}
              >
                <span
                  className="rounded-lg px-2.5 py-1 text-[12px]"
                  style={{ backgroundColor: customColors.surface, color: customColors.text }}
                >
                  卡片预览 · 幂等性
                </span>
                <span
                  className="rounded-lg px-2.5 py-1 text-[12px] font-medium"
                  style={{
                    backgroundColor: customColors.accent,
                    color: previewAccentFg,
                  }}
                >
                  点缀按钮
                </span>
              </div>

              {/* Save / Update Controls */}
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="给这套配色起个名字..."
                  className="w-full rounded-xl px-3 py-2 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  {editingCustomId ? (
                    <>
                      <button
                        type="button"
                        onClick={handleUpdateExistingCustomTheme}
                        className="tap-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-foreground)',
                        }}
                      >
                        <Check size={14} />
                        <span>更新当前方案</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveNewCustomTheme(true)}
                        className="tap-press inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <Plus size={14} />
                        <span>另存为新方案</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCustomId(null)}
                        className="tap-press rounded-xl px-3 py-2 text-[13px] cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        取消微调
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSaveNewCustomTheme(true)}
                        className="tap-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-foreground)',
                        }}
                      >
                        <Plus size={14} />
                        <span>保存并设为默认</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveNewCustomTheme(false)}
                        className="tap-press inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <span>仅保存方案</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Font Scale & Desktop Layout Reset */}
            <section className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2 w-full sm:w-auto">
                <div className="font-medium">阅读字号</div>
                <div className="grid grid-cols-3 sm:flex items-center gap-2">
                  {FONT_SCALES.map((fs) => {
                    const active = preferences.fontScale === fs.id;
                    return (
                      <button
                        key={fs.id}
                        type="button"
                        onClick={() => onUpdatePreferences({ fontScale: fs.id })}
                        className={`tap-press rounded-xl font-medium transition-colors cursor-pointer ${
                          fullScreen ? 'py-2.5 text-[13.5px]' : 'px-3.5 py-1.5 text-[12.5px]'
                        }`}
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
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
                  className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] cursor-pointer"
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
              className="rounded-xl p-4 space-y-3.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="font-medium">私密 GitHub Gist 双向同步（电脑 ↔ 手机）</div>
                <div className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  在 GitHub 生成仅勾选 <code className="font-mono">gist</code> 权限的个人令牌，两端填同一令牌即可一键双向智能合并
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                      GitHub Token（{syncSettings?.hasToken ? '已保存，留空保持不变' : '未配置'}）
                    </label>
                    {syncSettings?.hasToken &&
                      (confirmClearToken ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSaveSync(true)}
                            className="tap-press rounded px-2 py-0.5 text-[12px] font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
                          >
                            确认清除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearToken(false)}
                            className="tap-press rounded px-1.5 py-0.5 text-[12px] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearToken(true)}
                          className="tap-press text-[12px] underline cursor-pointer"
                          style={{ color: 'var(--danger)' }}
                        >
                          清除令牌
                        </button>
                      ))}
                  </div>
                  <input
                    type="password"
                    value={syncTokenInput}
                    onChange={(e) => setSyncTokenInput(e.target.value)}
                    placeholder={
                      syncSettings?.hasToken ? '••••••••••••••••' : '粘贴仅含 gist 权限的 Token'
                    }
                    className="w-full rounded-xl px-3 py-2 font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    私密 Gist ID（选填：留空首次同步会自动查找或创建）
                  </label>
                  <input
                    type="text"
                    value={syncGistId}
                    onChange={(e) => setSyncGistId(e.target.value)}
                    placeholder="首次同步成功后会自动回填"
                    className="w-full rounded-xl px-3 py-2 font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>
              </div>

              {syncSettings?.lastSyncedAt && (
                <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  上次同步：{new Date(syncSettings.lastSyncedAt).toLocaleString('zh-CN')}
                </div>
              )}

              {syncFeedback && (
                <div
                  className="rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed break-words whitespace-pre-wrap"
                  style={{
                    backgroundColor: syncFeedback.ok ? 'var(--bg-canvas)' : 'var(--danger-soft)',
                    border: `1px solid ${syncFeedback.ok ? 'var(--border-subtle)' : 'var(--danger)'}`,
                    color: syncFeedback.ok ? 'var(--text-primary)' : 'var(--danger)',
                  }}
                >
                  {syncFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void handleSyncClick()}
                  disabled={syncing}
                  className="tap-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  {syncing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  <span>{syncing ? '同步中...' : '立即双向同步'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveSync(false)}
                  disabled={syncSaving}
                  className="tap-press inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Check size={14} />
                  <span>仅保存配置</span>
                </button>
              </div>
            </section>

            {/* Local Storage & Auto-Backup Status (Both Desktop & Mobile Native) */}
            <section
              className="rounded-xl p-4 space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                {lexinoteApi.isDesktop ? '本机词库文件夹' : '本机存储与自动备份'}（已保留{' '}
                {dataStatus?.backupCount ?? 0} 份自动历史备份）
              </div>
              <div className="break-all font-mono text-[12px]" style={{ color: 'var(--text-primary)' }}>
                {dataStatus?.dataDir ?? '加载中...'}
              </div>
              {lexinoteApi.isDesktop && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void lexinoteApi.openDataDir()}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] cursor-pointer"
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
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    <span>更换存放目录</span>
                  </button>
                </div>
              )}
            </section>

            {/* Universal Import / Export & Offline Clipboard Fallback */}
            <section className="space-y-3">
              <div className="font-medium">手动导入与导出（离线兜底）</div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportJson()}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Download size={14} />
                  <span>导出 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportMarkdown()}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Download size={14} />
                  <span>导出 Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyJsonText()}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <ClipboardCopy size={14} />
                  <span>复制 JSON 文本</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleImportJson('merge')}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Upload size={14} />
                  <span>合并导入 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReplaceImport((prev) => !prev)}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    color: 'var(--danger)',
                  }}
                >
                  <Upload size={14} />
                  <span>覆盖恢复 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPasteImportOpen((prev) => !prev)}
                  className="tap-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-[13px] cursor-pointer"
                  style={{
                    backgroundColor: pasteImportOpen ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: pasteImportOpen ? 'var(--accent)' : 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <ClipboardPaste size={14} />
                  <span>粘贴 JSON 导入</span>
                </button>
              </div>

              {confirmReplaceImport && (
                <div
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--danger-soft)',
                    border: '1px solid var(--danger)',
                  }}
                >
                  <div className="text-[12.5px] leading-relaxed" style={{ color: 'var(--danger)' }}>
                    覆盖恢复会用所选文件替换当前全部词条（系统会先自动留存一份历史备份）。确定继续选择文件吗？
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleImportJson('replace')}
                      className="tap-press rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
                    >
                      确定覆盖恢复
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReplaceImport(false)}
                      className="tap-press rounded-lg px-3 py-1.5 text-[12.5px] cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}

              {pasteImportOpen && (
                <div
                  className="rounded-xl p-3.5 space-y-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    若手机文件管理器无法定位 JSON 文件，可直接把之前复制的 JSON 文本粘贴到下方导入：
                  </div>
                  <textarea
                    rows={4}
                    value={pasteJsonText}
                    onChange={(e) => setPasteJsonText(e.target.value)}
                    placeholder='{"schemaVersion": 1, "domains": [...], "terms": [...]}'
                    className="w-full rounded-xl px-3 py-2 font-mono text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleImportJsonText('merge')}
                      disabled={!pasteJsonText.trim()}
                      className="tap-press rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium cursor-pointer disabled:opacity-40"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-foreground)',
                      }}
                    >
                      合并导入文本
                    </button>
                    {confirmReplacePaste ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleImportJsonText('replace')}
                          className="tap-press rounded-lg px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
                          style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
                        >
                          确认覆盖恢复
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReplacePaste(false)}
                          className="tap-press rounded-lg px-2.5 py-1.5 text-[12.5px] cursor-pointer"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmReplacePaste(true)}
                        disabled={!pasteJsonText.trim()}
                        className="tap-press rounded-lg px-3 py-1.5 text-[12.5px] cursor-pointer disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--danger-soft)',
                          color: 'var(--danger)',
                        }}
                      >
                        覆盖恢复文本
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'ai' && (
          <>
            <label
              className="flex items-center justify-between gap-3 rounded-xl p-4 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="font-medium">开启 AI 草稿辅助（默认关闭，即时生效）</div>
                <div className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  默认关闭，开启后编辑页可按需使用 AI 草稿辅助；关闭时编辑页面完全隐藏 AI 入口，保持界面极度干净
                </div>
              </div>
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => void handleToggleAiEnabled(e.target.checked)}
                className="h-5 w-5 shrink-0 cursor-pointer accent-current"
              />
            </label>

            {aiEnabled && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    接口协议类型
                  </label>
                  <select
                    value={aiProvider}
                    onChange={(e) => handleProviderSwitch(e.target.value as AIProvider)}
                    className="w-full rounded-xl px-3 py-2.5 text-[13.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <option
                      value="openai-compatible"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      OpenAI 兼容接口（OpenAI / DeepSeek / 局域网 Ollama）
                    </option>
                    <option
                      value="gemini"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Google Gemini 原生接口
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    接口地址（Base URL，支持第三方中转与局域网 HTTP Ollama）
                  </label>
                  <input
                    type="text"
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1 或 http://192.168.1.x:11434/v1"
                    className="w-full rounded-xl px-3 py-2.5 font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                    模型名称（Model）
                  </label>
                  <input
                    type="text"
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    className="w-full rounded-xl px-3 py-2.5 font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                      API Key（{aiSettings?.hasApiKey ? '已保存，留空不变' : '局域网 Ollama 可留空'}）
                    </label>
                    {aiSettings?.hasApiKey &&
                      (confirmClearKey ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleSaveAI(true)}
                            className="tap-press rounded px-2 py-0.5 text-[12px] font-medium cursor-pointer"
                            style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
                          >
                            确认清除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearKey(false)}
                            className="tap-press rounded px-1.5 py-0.5 text-[12px] cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearKey(true)}
                          className="tap-press text-[12px] underline cursor-pointer"
                          style={{ color: 'var(--danger)' }}
                        >
                          清除密钥
                        </button>
                      ))}
                  </div>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={aiSettings?.hasApiKey ? '••••••••••••••••' : '输入 API Key'}
                    className="w-full rounded-xl px-3 py-2.5 font-mono text-[13px] outline-none"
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
                className="rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed break-words whitespace-pre-wrap"
                style={{
                  backgroundColor: aiFeedback.ok ? 'var(--bg-surface)' : 'var(--danger-soft)',
                  border: `1px solid ${aiFeedback.ok ? 'var(--border-subtle)' : 'var(--danger)'}`,
                  color: aiFeedback.ok ? 'var(--text-primary)' : 'var(--danger)',
                }}
              >
                {aiFeedback.text}
              </div>
            )}

            {aiEnabled && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleSaveAI(false)}
                  disabled={aiSaving}
                  className="tap-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  {aiSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>保存设置</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleTestAI()}
                  disabled={aiTesting}
                  className="tap-press inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {aiTesting && <Loader2 size={14} className="animate-spin" />}
                  <span>测试连通性</span>
                </button>
              </div>
            )}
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
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.38)' }}
      onClick={onClose}
    >
      {panelContent}
    </div>
  );
};
