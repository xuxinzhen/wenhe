import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

const INLINE_FAVICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0B0D10"/><circle cx="32" cy="32" r="20" fill="none" stroke="#C8F53B" stroke-width="5"/><line x1="18" y1="34" x2="46" y2="34" stroke="#F4F6F8" stroke-width="5" stroke-linecap="round"/><circle cx="18" cy="25" r="4" fill="#C8F53B"/></svg>'
  );

export default defineConfig({
  define: {
    __IS_SINGLEFILE__: 'true',
  },
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile({
      removeViteModuleLoader: true,
    }),
    {
      name: 'inline-favicon-and-export-singlefile',
      transformIndexHtml(html) {
        return html
          .replace(/<link rel="apple-touch-icon"[^>]*>\s*/g, '')
          .replace(
            /<link rel="icon"[^>]*>/g,
            `<link rel="icon" type="image/svg+xml" href="${INLINE_FAVICON}" />`
          );
      },
      closeBundle() {
        const builtFile = path.resolve(__dirname, 'dist-single/index.html');
        const publicDir = path.resolve(__dirname, 'public');
        const targetFile = path.resolve(publicDir, 'wenhe-plank-standalone.html');
        if (fs.existsSync(builtFile)) {
          fs.mkdirSync(publicDir, {recursive: true});
          fs.copyFileSync(builtFile, targetFile);
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      'virtual:pwa-register': path.resolve(
        __dirname,
        'src/utils/pwaRegisterStub.ts'
      ),
    },
  },
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
  },
});
