// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type {
  InsertionMethod,
  InsertionMethodContext,
  InsertionMethodResult,
} from '../../src/shared/insertion/types.ts';
import { runInsertionMethodChain } from '../../src/shared/insertion/method-chain.ts';

function context(): InsertionMethodContext {
  return {
    element: document.createElement('div'),
    document,
    window,
    text: 'AI text',
    source: 'caret',
    selection: null,
  };
}

function method(
  type: InsertionMethod['type'],
  priority: number,
  execute: () => Promise<InsertionMethodResult>,
  applicable = true,
): InsertionMethod {
  return { type, priority, applicable: () => applicable, execute };
}

describe('runInsertionMethodChain', () => {
  it('runs methods in ascending priority order', async () => {
    const order: string[] = [];
    const result = await runInsertionMethodChain(
      [
        method('CLIPBOARD', 100, () => {
          order.push('CLIPBOARD');
          return Promise.resolve({ success: true });
        }),
        method('EXEC_COMMAND', 1, () => {
          order.push('EXEC_COMMAND');
          return Promise.resolve({ success: false, error: 'blocked' });
        }),
        method('DOM_MANIPULATION', 2, () => {
          order.push('DOM_MANIPULATION');
          return Promise.resolve({ success: true });
        }),
      ],
      context(),
    );

    expect(order).toEqual(['EXEC_COMMAND', 'DOM_MANIPULATION']);
    expect(result).toEqual({ success: true, method: 'DOM_MANIPULATION' });
  });

  it('skips methods that are not applicable', async () => {
    let clipboardRan = false;
    const result = await runInsertionMethodChain(
      [
        method('EXEC_COMMAND', 1, () => Promise.resolve({ success: true }), false),
        method('CLIPBOARD', 100, () => {
          clipboardRan = true;
          return Promise.resolve({ success: true });
        }),
      ],
      context(),
    );

    expect(clipboardRan).toBe(true);
    expect(result.method).toBe('CLIPBOARD');
  });

  it('continues after a thrown error and reports every failure', async () => {
    const result = await runInsertionMethodChain(
      [
        method('EXEC_COMMAND', 1, () => {
          throw new Error('exploded');
        }),
        method('DOM_MANIPULATION', 2, () =>
          Promise.resolve({ success: false, error: 'blocked' }),
        ),
      ],
      context(),
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('EXEC_COMMAND: exploded');
    expect(result.error).toContain('DOM_MANIPULATION: blocked');
  });

  it('returns ALL_METHODS_FAILED when nothing is applicable', async () => {
    const result = await runInsertionMethodChain(
      [method('EXEC_COMMAND', 1, () => Promise.resolve({ success: true }), false)],
      context(),
    );

    expect(result).toEqual({ success: false, error: 'ALL_METHODS_FAILED' });
  });
});
