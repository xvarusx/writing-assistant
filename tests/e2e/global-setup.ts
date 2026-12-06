import { execSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const MOCK_OLLAMA_ORIGIN = 'http://127.0.0.1:11435/*';

/**
 * Builds the extension, then grants the *built copy* access to the mock Ollama
 * origin. The source manifest is left untouched: the extra host permission
 * exists only in the disposable `dist/` used by the e2e run, so the shipped
 * extension never asks for a test-only origin.
 */
export default async function globalSetup(): Promise<void> {
  execSync('pnpm build', { stdio: 'inherit' });

  const manifestPath = path.resolve('dist/manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    host_permissions?: string[];
  };
  manifest.host_permissions = [
    ...new Set([...(manifest.host_permissions ?? []), MOCK_OLLAMA_ORIGIN]),
  ];
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
