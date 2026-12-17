import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rui876500.lexinote',
  appName: 'LexiNote',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
