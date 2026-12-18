import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rui876500.lexinote',
  appName: 'LexiNote',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    adjustMarginsForEdgeToEdge: 'disable',
  },
};

export default config;
