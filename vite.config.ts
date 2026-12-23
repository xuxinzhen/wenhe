import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    define: {
      __IS_SINGLEFILE__: 'false',
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: '稳核 Plank — 平板支撑训练',
          short_name: '稳核Plank',
          description:
            '专注暗黑风平板支撑训练指导应用，支持自由与目标倒计时、分级训练计划、30天打卡挑战、语音姿势提醒与离线记录。',
          theme_color: '#0B0D10',
          background_color: '#0B0D10',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2}'],
          globIgnores: [
            '**/wenhe-plank-standalone.html',
            '**/wenhe-plank-xiaomi14pro.apk',
          ],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/src\/assets\/images\/.*\.(?:jpg|jpeg|png|webp)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'plank-form-images-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/voices\/.*\.(?:mp3|wav|json)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wenhe-voice-packs-cache',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Serves /download-standalone and /download-apk as direct file attachments in dev preview
      {
        name: 'serve-download-attachments',
        configureServer(server) {
          server.middlewares.use('/download-standalone', (req, res, next) => {
            const filePath = path.resolve(
              __dirname,
              'public/wenhe-plank-standalone.html'
            );
            if (!fs.existsSync(filePath)) {
              next();
              return;
            }
            const stat = fs.statSync(filePath);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Length', String(stat.size));
            res.setHeader(
              'Content-Disposition',
              'attachment; filename="wenhe-plank-standalone.html"'
            );
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            fs.createReadStream(filePath).pipe(res);
          });

          server.middlewares.use('/download-apk', (req, res, next) => {
            const filePath = path.resolve(
              __dirname,
              'public/wenhe-plank-xiaomi14pro.apk'
            );
            if (!fs.existsSync(filePath)) {
              next();
              return;
            }
            const stat = fs.statSync(filePath);
            res.setHeader(
              'Content-Type',
              'application/vnd.android.package-archive'
            );
            res.setHeader('Content-Length', String(stat.size));
            res.setHeader(
              'Content-Disposition',
              'attachment; filename="wenhe-plank-xiaomi14pro.apk"'
            );
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            fs.createReadStream(filePath).pipe(res);
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Local WenHe server (python -m server) for REST + WebSocket coaching
      proxy: {
        '/api': { target: 'http://127.0.0.1:8788', changeOrigin: true },
        '/ws': { target: 'ws://127.0.0.1:8788', ws: true },
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
