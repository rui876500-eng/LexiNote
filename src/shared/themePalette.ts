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
    id: 'light',
    name: '极简浅白',
    desc: '默认浅色 · 干净通透的柔白底色，清爽专注阅读',
    isDark: false,
    colors: {
      canvas: '#F8F9FA',
      sidebar: '#F1F3F5',
      surface: '#FFFFFF',
      text: '#181A1F',
      accent: '#1F2329',
    },
  },
  {
    id: 'dark',
    name: '护眼深黑',
    desc: '默认深色 · 低眩光柔炭深黑，夜间温和护眼',
    isDark: true,
    colors: {
      canvas: '#121316',
      sidebar: '#0D0E11',
      surface: '#1C1E24',
      text: '#ECEDF0',
      accent: '#E4E7EC',
    },
  },
];

export const PRESET_THEME_MAP: Record<PresetThemeId, PresetThemeSpec> = Object.fromEntries(
  PRESET_THEMES.map((t) => [t.id, t])
) as Record<PresetThemeId, PresetThemeSpec>;

const LEGACY_LIGHT_PRESETS = new Set([
  'celadon',
  'cloud',
  'forest',
  'paper',
  'sepia',
  'sage',
]);

const LEGACY_DARK_PRESETS = new Set(['pine-night', 'slate-night', 'ink']);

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

function getContrastRatio(lumA: number, lumB: number): number {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

/** Pick dark or light text with higher WCAG contrast on the given background hex color. */
export function getReadableForeground(bgHex: string): string {
  const bgLum = getRelativeLuminance(bgHex);
  const darkLum = getRelativeLuminance('#111317');
  const lightLum = 1; // #FFFFFF
  return getContrastRatio(bgLum, darkLum) >= getContrastRatio(bgLum, lightLum)
    ? '#111317'
    : '#FFFFFF';
}

export function deriveThemeVariables(colors: CustomThemeColors): Record<string, string> {
  const darkCanvas = getRelativeLuminance(colors.canvas) < 0.32;
  const listBg = mixHex(colors.canvas, colors.sidebar, 0.48);

  return {
    '--bg-canvas': colors.canvas,
    '--bg-sidebar': colors.sidebar,
    '--bg-list': listBg,
    '--bg-surface': colors.surface,
    '--bg-hover': rgba(colors.text, darkCanvas ? 0.07 : 0.045),
    '--bg-active': rgba(colors.accent, darkCanvas ? 0.16 : 0.095),
    '--border-subtle': rgba(colors.text, darkCanvas ? 0.11 : 0.09),
    '--border-strong': rgba(colors.text, darkCanvas ? 0.22 : 0.18),
    '--text-primary': colors.text,
    '--text-secondary': rgba(colors.text, darkCanvas ? 0.76 : 0.72),
    '--text-muted': rgba(colors.text, darkCanvas ? 0.54 : 0.52),
    '--accent': colors.accent,
    '--accent-hover': darkCanvas
      ? mixHex(colors.accent, '#FFFFFF', 0.1)
      : mixHex(colors.accent, '#000000', 0.12),
    '--accent-soft': rgba(colors.accent, darkCanvas ? 0.15 : 0.09),
    '--accent-foreground': getReadableForeground(colors.accent),
    '--pin-color': colors.accent,
    '--star-color': darkCanvas ? '#E0B252' : '#C28B2C',
    '--danger': darkCanvas ? '#E0756D' : '#C0443B',
    '--danger-soft': darkCanvas ? 'rgba(224, 117, 109, 0.16)' : 'rgba(192, 68, 59, 0.10)',
    '--tag-bg': rgba(colors.text, darkCanvas ? 0.09 : 0.055),
    '--scrollbar-thumb': rgba(colors.text, darkCanvas ? 0.2 : 0.16),
  };
}

export function isLegacyColoredPreset(raw: unknown): boolean {
  return (
    typeof raw === 'string' && (LEGACY_LIGHT_PRESETS.has(raw) || LEGACY_DARK_PRESETS.has(raw))
  );
}

export function migrateLegacyThemeId(raw: unknown): PresetThemeId {
  if (typeof raw === 'string') {
    if (raw in PRESET_THEME_MAP) return raw as PresetThemeId;
    if (LEGACY_DARK_PRESETS.has(raw)) return 'dark';
    if (LEGACY_LIGHT_PRESETS.has(raw)) return 'light';
  }
  return 'light';
}

export function normalizePreferences(raw: Partial<UIPreferences> | undefined): UIPreferences {
  const safeTheme = migrateLegacyThemeId(raw?.theme);
  const customThemes: CustomThemeItem[] = Array.isArray(raw?.customThemes)
    ? raw.customThemes.filter(
        (c): c is CustomThemeItem =>
          Boolean(
            c &&
              typeof c.id === 'string' &&
              typeof c.name === 'string' &&
              c.colors &&
              typeof c.colors.canvas === 'string' &&
              typeof c.colors.sidebar === 'string' &&
              typeof c.colors.surface === 'string' &&
              typeof c.colors.text === 'string' &&
              typeof c.colors.accent === 'string'
          )
      )
    : [];

  const activeCustomThemeId =
    typeof raw?.activeCustomThemeId === 'string' &&
    customThemes.some((c) => c.id === raw.activeCustomThemeId)
      ? raw.activeCustomThemeId
      : customThemes[0]?.id ?? null;

  // Determine themeMode:
  // - Default is 'system' (follow OS light/dark).
  // - If upgrading from a legacy v2.1/v1 colored preset ('celadon', 'pine-night', etc.),
  //   smoothly migrate to 'system' monochrome.
  // - If user explicitly chose v2.2 'light' or 'dark', preserve 'preset'.
  // - If user has a valid 'custom' theme, preserve 'custom'.
  let themeMode = DEFAULT_UI_PREFERENCES.themeMode;
  if (raw?.themeMode === 'system') {
    themeMode = 'system';
  } else if (raw?.themeMode === 'custom') {
    themeMode = activeCustomThemeId ? 'custom' : 'system';
  } else if (raw?.themeMode === 'preset') {
    if (isLegacyColoredPreset(raw.theme)) {
      themeMode = 'system';
    } else if (raw.theme === 'light' || raw.theme === 'dark') {
      themeMode = 'preset';
    } else {
      themeMode = 'system';
    }
  }

  const validThemeRef = (ref: unknown, fallback: PresetThemeId): string => {
    if (typeof ref === 'string') {
      if (ref in PRESET_THEME_MAP) return ref;
      if (customThemes.some((c) => c.id === ref)) return ref;
      if (isLegacyColoredPreset(ref)) return migrateLegacyThemeId(ref);
    }
    return fallback;
  };

  return {
    ...DEFAULT_UI_PREFERENCES,
    ...raw,
    themeMode,
    theme: safeTheme,
    systemLightTheme: validThemeRef(raw?.systemLightTheme, 'light'),
    systemDarkTheme: validThemeRef(raw?.systemDarkTheme, 'dark'),
    activeCustomThemeId,
    customThemes,
    sidebarWidth: Math.min(
      340,
      Math.max(176, Math.round(raw?.sidebarWidth ?? DEFAULT_UI_PREFERENCES.sidebarWidth))
    ),
    listWidth: Math.min(
      480,
      Math.max(240, Math.round(raw?.listWidth ?? DEFAULT_UI_PREFERENCES.listWidth))
    ),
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
  return PRESET_THEME_MAP.light.colors;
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
