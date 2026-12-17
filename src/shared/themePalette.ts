import {
  CustomThemeColors,
  CustomThemeItem,
  DEFAULT_UI_PREFERENCES,
  PresetThemeId,
  UIPreferences,
} from './types';

export interface PresetThemeSpec {
  id: PresetThemeId;
  name: string;
  desc: string;
  isDark: boolean;
  colors: CustomThemeColors;
}

export const PRESET_THEMES: PresetThemeSpec[] = [
  {
    id: 'celadon',
    name: '青瓷白',
    desc: '默认浅色 · 极淡天青汝窑白，清爽不刺眼',
    isDark: false,
    colors: {
      canvas: '#F4F7F7',
      sidebar: '#E8F0F0',
      surface: '#FFFFFF',
      text: '#202C2E',
      accent: '#3B7478',
    },
  },
  {
    id: 'cloud',
    name: '月白灰',
    desc: '极简纯净云灰白，零色偏、耐看百搭',
    isDark: false,
    colors: {
      canvas: '#F6F7F8',
      sidebar: '#ECEFF2',
      surface: '#FFFFFF',
      text: '#22252A',
      accent: '#4C6882',
    },
  },
  {
    id: 'forest',
    name: '林雾绿',
    desc: '清透竹雾浅绿，自然舒缓护眼',
    isDark: false,
    colors: {
      canvas: '#F2F6F3',
      sidebar: '#E6EFE9',
      surface: '#FAFCFB',
      text: '#1E2B24',
      accent: '#356B55',
    },
  },
  {
    id: 'pine-night',
    name: '松烟深绿',
    desc: '默认深色 · 森林静谧深绿，夜间柔和护眼',
    isDark: true,
    colors: {
      canvas: '#161F1C',
      sidebar: '#111815',
      surface: '#1E2924',
      text: '#DCE6E0',
      accent: '#6CA68D',
    },
  },
  {
    id: 'slate-night',
    name: '静夜青灰',
    desc: '低眩光深蓝青灰，沉静不压抑',
    isDark: true,
    colors: {
      canvas: '#181D22',
      sidebar: '#13171B',
      surface: '#20272E',
      text: '#DFE6ED',
      accent: '#73A2B8',
    },
  },
];

export const PRESET_THEME_MAP: Record<PresetThemeId, PresetThemeSpec> = Object.fromEntries(
  PRESET_THEMES.map((t) => [t.id, t])
) as Record<PresetThemeId, PresetThemeSpec>;

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 128,
    Number.isFinite(g) ? g : 128,
    Number.isFinite(b) ? b : 128,
  ];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return toHex(
    r1 + (r2 - r1) * ratioB,
    g1 + (g2 - g1) * ratioB,
    b1 + (b2 - b1) * ratioB
  );
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function deriveThemeVariables(colors: CustomThemeColors): Record<string, string> {
  const darkCanvas = getRelativeLuminance(colors.canvas) < 0.32;
  const accentLum = getRelativeLuminance(colors.accent);
  const listBg = mixHex(colors.canvas, colors.sidebar, 0.48);

  return {
    '--bg-canvas': colors.canvas,
    '--bg-sidebar': colors.sidebar,
    '--bg-list': listBg,
    '--bg-surface': colors.surface,
    '--bg-hover': rgba(colors.text, darkCanvas ? 0.06 : 0.045),
    '--bg-active': rgba(colors.accent, darkCanvas ? 0.19 : 0.12),
    '--border-subtle': rgba(colors.text, darkCanvas ? 0.1 : 0.095),
    '--border-strong': rgba(colors.text, darkCanvas ? 0.2 : 0.18),
    '--text-primary': colors.text,
    '--text-secondary': rgba(colors.text, darkCanvas ? 0.74 : 0.72),
    '--text-muted': rgba(colors.text, darkCanvas ? 0.5 : 0.52),
    '--accent': colors.accent,
    '--accent-hover': darkCanvas
      ? mixHex(colors.accent, '#FFFFFF', 0.12)
      : mixHex(colors.accent, '#000000', 0.12),
    '--accent-soft': rgba(colors.accent, darkCanvas ? 0.18 : 0.12),
    '--accent-foreground': accentLum > 0.42 ? '#111917' : '#FFFFFF',
    '--pin-color': colors.accent,
    '--star-color': darkCanvas ? '#D9A94E' : '#C28B2C',
    '--danger': darkCanvas ? '#D4716A' : '#B54D45',
    '--danger-soft': darkCanvas ? 'rgba(212, 113, 106, 0.16)' : 'rgba(181, 77, 69, 0.10)',
    '--tag-bg': rgba(colors.text, darkCanvas ? 0.085 : 0.055),
    '--scrollbar-thumb': rgba(colors.text, darkCanvas ? 0.18 : 0.16),
  };
}

export function migrateLegacyThemeId(raw: unknown): PresetThemeId {
  if (typeof raw === 'string') {
    if (raw in PRESET_THEME_MAP) return raw as PresetThemeId;
    if (raw === 'paper') return 'celadon';
    if (raw === 'sepia') return 'cloud';
    if (raw === 'sage') return 'forest';
    if (raw === 'ink') return 'pine-night';
  }
  return 'celadon';
}

export function normalizePreferences(raw: Partial<UIPreferences> | undefined): UIPreferences {
  const safeTheme = migrateLegacyThemeId(raw?.theme);
  const customThemes: CustomThemeItem[] = Array.isArray(raw?.customThemes)
    ? raw!.customThemes.filter(
        (c): c is CustomThemeItem =>
          Boolean(
            c &&
              typeof c.id === 'string' &&
              typeof c.name === 'string' &&
              c.colors &&
              typeof c.colors.canvas === 'string'
          )
      )
    : [];

  const themeMode =
    raw?.themeMode === 'system' || raw?.themeMode === 'custom' || raw?.themeMode === 'preset'
      ? raw.themeMode
      : 'preset';

  const activeCustomThemeId =
    typeof raw?.activeCustomThemeId === 'string' &&
    customThemes.some((c) => c.id === raw.activeCustomThemeId)
      ? raw.activeCustomThemeId
      : customThemes[0]?.id ?? null;

  const validThemeRef = (ref: unknown, fallback: PresetThemeId): string => {
    if (typeof ref === 'string') {
      if (ref in PRESET_THEME_MAP) return ref;
      if (customThemes.some((c) => c.id === ref)) return ref;
    }
    return fallback;
  };

  return {
    ...DEFAULT_UI_PREFERENCES,
    ...raw,
    themeMode: themeMode === 'custom' && !activeCustomThemeId ? 'preset' : themeMode,
    theme: safeTheme,
    systemLightTheme: validThemeRef(raw?.systemLightTheme, 'celadon'),
    systemDarkTheme: validThemeRef(raw?.systemDarkTheme, 'pine-night'),
    activeCustomThemeId,
    customThemes,
    sidebarWidth: Math.min(340, Math.max(176, Math.round(raw?.sidebarWidth ?? DEFAULT_UI_PREFERENCES.sidebarWidth))),
    listWidth: Math.min(480, Math.max(240, Math.round(raw?.listWidth ?? DEFAULT_UI_PREFERENCES.listWidth))),
  };
}

export function resolveColorsByThemeRef(
  ref: string,
  customThemes: CustomThemeItem[]
): CustomThemeColors {
  if (ref in PRESET_THEME_MAP) {
    return PRESET_THEME_MAP[ref as PresetThemeId].colors;
  }
  const custom = customThemes.find((c) => c.id === ref);
  if (custom) return custom.colors;
  return PRESET_THEME_MAP.celadon.colors;
}

export function resolveActiveThemeColors(
  prefs: UIPreferences,
  systemPrefersDark: boolean
): CustomThemeColors {
  if (prefs.themeMode === 'system') {
    const targetRef = systemPrefersDark ? prefs.systemDarkTheme : prefs.systemLightTheme;
    return resolveColorsByThemeRef(targetRef, prefs.customThemes);
  }
  if (prefs.themeMode === 'custom' && prefs.activeCustomThemeId) {
    return resolveColorsByThemeRef(prefs.activeCustomThemeId, prefs.customThemes);
  }
  return resolveColorsByThemeRef(prefs.theme, prefs.customThemes);
}
