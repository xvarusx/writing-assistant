import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function copyExtensionManifest(): Plugin {
  return {
    name: 'copy-extension-manifest',
    writeBundle(options) {
      const outDir = options.dir ? resolve(options.dir) : resolve('dist');
      const srcManifest = resolve('extension/manifest.json');
      const raw = readFileSync(srcManifest, 'utf8');
      JSON.parse(raw);
      mkdirSync(outDir, { recursive: true });
      copyFileSync(srcManifest, resolve(outDir, 'manifest.json'));
    },
  };
}

export default defineConfig({
  plugins: [copyExtensionManifest()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, 'popup.html'),
        options: resolve(import.meta.dirname, 'options.html'),
        'background/service-worker': resolve(
          import.meta.dirname,
          'src/background/service-worker.ts',
        ),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background/service-worker') {
            return 'background/service-worker.js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
