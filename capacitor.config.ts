import type { CapacitorConfig } from '@capacitor/cli';

/**
 * WenHe APK = thin shell around the home PC server.
 *
 * The APK contains no business logic: the WebView simply loads the web app
 * served by the PC (`python -m server`).
 *
 * Phone and PC are usually NOT on the same LAN (PC on the campus network,
 * phone on cellular), so the shell points at the PC's Tailscale address
 * (100.64.0.0/10).  The phone must have Tailscale installed, logged into the
 * same account and switched on — then the address works from anywhere.
 *
 *   PowerShell:  $env:WENHE_SERVER_URL="https://100.125.195.65:8787"; npx cap sync android
 *   bash:        WENHE_SERVER_URL="https://100.125.195.65:8787" npx cap sync android
 *
 * The server prints the exact address on startup (IP and MagicDNS name).
 * Always use the HTTPS address (not the HTTP one): phone browsers / WebView
 * only allow camera access (getUserMedia) in a secure context.  Install the
 * server's local CA (server/certs/wenhe-ca.crt) on the phone once so the
 * WebView trusts it.
 */
const serverUrl = process.env.WENHE_SERVER_URL || 'https://100.125.195.65:8787';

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
