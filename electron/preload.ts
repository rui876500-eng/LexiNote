import { contextBridge, ipcRenderer } from 'electron';
import {
  AIGenerateRequest,
  AISettingsSaveInput,
  GlossaryData,
  ImportMode,
  LexiNoteApi,
  SyncSettingsSaveInput,
  UIPreferences,
} from '../src/shared/types';

const api: LexiNoteApi = {
  isDesktop: true,
  loadGlossary: () => ipcRenderer.invoke('glossary:load'),
  saveGlossary: (data: GlossaryData) => ipcRenderer.invoke('glossary:save', data),
  getDataStatus: () => ipcRenderer.invoke('glossary:status'),
  chooseDataDir: () => ipcRenderer.invoke('glossary:chooseDataDir'),
  openDataDir: () => ipcRenderer.invoke('glossary:openDataDir'),
  exportJson: (data: GlossaryData) => ipcRenderer.invoke('glossary:exportJson', data),
  importJson: (mode: ImportMode) => ipcRenderer.invoke('glossary:importJson', mode),
  importJsonText: (rawJson: string, mode: ImportMode) =>
    ipcRenderer.invoke('glossary:importJsonText', rawJson, mode),
  exportMarkdown: (data: GlossaryData) => ipcRenderer.invoke('glossary:exportMarkdown', data),
  loadPreferences: () => ipcRenderer.invoke('prefs:load'),
  savePreferences: (prefs: UIPreferences) => ipcRenderer.invoke('prefs:save', prefs),
  getAISettings: () => ipcRenderer.invoke('ai:getSettings'),
  saveAISettings: (input: AISettingsSaveInput) => ipcRenderer.invoke('ai:saveSettings', input),
  testAIConnection: () => ipcRenderer.invoke('ai:test'),
  generateWithAI: (req: AIGenerateRequest) => ipcRenderer.invoke('ai:generate', req),
  getSyncSettings: () => ipcRenderer.invoke('sync:getSettings'),
  saveSyncSettings: (input: SyncSettingsSaveInput) => ipcRenderer.invoke('sync:saveSettings', input),
  syncNow: (localData: GlossaryData) => ipcRenderer.invoke('sync:now', localData),
};

contextBridge.exposeInMainWorld('lexinote', api);
