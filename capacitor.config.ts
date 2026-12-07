import type { CapacitorConfig } from '@capacitor/cli'

// Native Android app: the same web build (dist/) packaged in its own WebView, so its data
// lives in the app's private storage instead of inside Chrome.
const config: CapacitorConfig = {
  appId: 'io.github.gteofilo.meutreino',
  appName: 'Meu Treino',
  webDir: 'dist',
  android: {
    backgroundColor: '#0f1012',
  },
}

export default config
