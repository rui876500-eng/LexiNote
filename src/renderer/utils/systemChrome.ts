import { Capacitor, registerPlugin } from '@capacitor/core';

export interface SystemChromeAppearance {
  topColor: string;
  bottomColor: string;
  darkTop: boolean;
  darkBottom: boolean;
}

interface SystemChromePlugin {
  setAppearance(options: SystemChromeAppearance): Promise<void>;
}

const SystemChrome = registerPlugin<SystemChromePlugin>('SystemChrome');

export async function applyNativeSystemChrome(appearance: SystemChromeAppearance): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SystemChrome.setAppearance(appearance);
  } catch {
    // Graceful no-op if native plugin isn't present in an older shell
  }
}
