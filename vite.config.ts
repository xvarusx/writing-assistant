import { copyFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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

      // Copy icons folder
      const srcIcons = resolve('extension/icons');
      const dstIcons = resolve(outDir, 'icons');
      if (existsSync(srcIcons)) {
        mkdirSync(dstIcons, { recursive: true });
        const fs = require('fs');
        for (const file of fs.readdirSync(srcIcons)) {
          copyFileSync(resolve(srcIcons, file), resolve(dstIcons, file));
        }
      }
    },
  };
}

function copySpellDictionaries(): Plugin {
  return {
    name: 'copy-spell-dictionaries',
    writeBundle(options) {
      const outDir = options.dir ? resolve(options.dir) : resolve('dist');
      const spellDir = resolve(outDir, 'spell');
      mkdirSync(spellDir, { recursive: true });

      // Dictionary files from npm packages
      const dicts = [
        { src: 'node_modules/dictionary-en/index.aff', dst: 'en.aff' },
        { src: 'node_modules/dictionary-en/index.dic', dst: 'en.dic' },
        { src: 'node_modules/dictionary-fr/index.aff', dst: 'fr.aff' },
        { src: 'node_modules/dictionary-fr/index.dic', dst: 'fr.dic' },
      ];

      for (const { src, dst } of dicts) {
        const srcPath = resolve(src);
        if (existsSync(srcPath)) {
          copyFileSync(srcPath, resolve(spellDir, dst));
        } else {
          console.warn(`[copy-spell-dictionaries] Missing: ${srcPath}`);
        }
      }

      // Third-party notices
      const notices = [
        { src: 'node_modules/dictionary-en/license', dst: 'THIRD_PARTY_NOTICES.txt' },
        { src: 'node_modules/dictionary-fr/license', dst: 'THIRD_PARTY_NOTICES.txt' },
      ];
      let noticeContent = '';
      for (const { src, dst } of notices) {
        const srcPath = resolve(src);
        if (existsSync(srcPath)) {
          noticeContent += `\n=== ${dst} from ${src} ===\n`;
          noticeContent += readFileSync(srcPath, 'utf8');
        }
      }
      if (noticeContent) {
        copyFileSync(resolve(outDir, 'manifest.json'), resolve(outDir, 'manifest.json')); // no-op to ensure dir exists
        // Write notices
        const fs = require('fs');
        fs.writeFileSync(resolve(spellDir, 'THIRD_PARTY_NOTICES.txt'), noticeContent.trim() + '\n');
      }
    },
  };
}

function fixHunspellInterop(): Plugin {
  return {
    name: 'fix-hunspell-interop',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('hunspell-asm') || id.includes('emscripten-wasm-loader')) {
        let next = code;
        if (next.includes("import * as nanoid from 'nanoid'")) {
          next = next.replaceAll("import * as nanoid from 'nanoid'", "import nanoid from 'nanoid'");
        }
        if (next.includes("import * as runtime from './lib/node/hunspell'")) {
          next = next.replaceAll("import * as runtime from './lib/node/hunspell'", "import runtime from './lib/browser/hunspell'");
        }
        if (next !== code) {
          return next;
        }
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), copyExtensionManifest(), copySpellDictionaries(), fixHunspellInterop()],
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
