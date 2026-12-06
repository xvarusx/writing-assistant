import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SHARED_DIR = join(process.cwd(), 'src', 'shared');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      return sourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

/** Drop comment-only lines so documentation mentions of `chrome.*` do not count. */
function codeLines(source: string): string[] {
  return source.split('\n').filter((line) => {
    const trimmed = line.trim();
    return !(trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('//'));
  });
}

describe('architecture: shared layer purity', () => {
  it('contains no runtime chrome.* access', () => {
    const offenders = sourceFiles(SHARED_DIR).filter((file) =>
      codeLines(readFileSync(file, 'utf8')).some((line) => /\bchrome\s*\./.test(line)),
    );

    expect(offenders).toEqual([]);
  });
});
