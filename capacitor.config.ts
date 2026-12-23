import type { CapacitorConfig } from '@capacitor/cli';

/**
 * WenHe APK = thin shell around the home PC server.
 *
 * The APK contains no business logic: the WebView simply loads the web app
 * served by the PC (`python -m server`).  Set the address of your PC before
 * syncing / building:
 *
 *   PowerShell:  $env:WENHE_SERVER_URL="https://192.168.1.20:8787"; npx cap sync android
 *   bash:        WENHE_SERVER_URL="https://192.168.1.20:8787" npx cap sync android
 *
 * Use the HTTPS address printed by the server (not the HTTP one): phone
 * browsers / WebView only allow camera access (getUserMedia) in a secure
 * context.  Install the server's local CA (server/certs/wenhe-ca.crt) on the
 * phone once so the WebView trusts it.
 */
const serverUrl = process.env.WENHE_SERVER_URL || 'https://192.168.1.20:8787';

const config: CapacitorConfig = {
  appId: 'com.wenhe.plank',
  appName: '稳核Plank',
  webDir: 'dist',
  backgroundColor: '#0B0D10',
  android: {
    backgroundColor: '#0B0D10',
    allowMixedContent: true,
    webContentsDebuggingEnabled: false,
  },
  server: {
    url: serverUrl,
    cleartext: true,
    androidScheme: 'https',
  },
};

export default config;
