import type {
  InsertionMethod,
  InsertionMethodChainResult,
  InsertionMethodContext,
} from './types.ts';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run insertion methods in priority order (lower priority value first). The
 * first method that reports success wins. A thrown error or a failed result
 * moves on to the next method, and every failure is kept so callers can explain
 * why the chain did not work.
 */
export async function runInsertionMethodChain(
  methods: readonly InsertionMethod[],
  context: InsertionMethodContext,
): Promise<InsertionMethodChainResult> {
  const ordered = methods
    .map((method, index) => ({ method, index }))
    .sort((a, b) => a.method.priority - b.method.priority || a.index - b.index)
    .map((entry) => entry.method);

  const errors: string[] = [];

  for (const method of ordered) {
    let applicable: boolean;
    try {
      applicable = method.applicable(context);
    } catch (error) {
      errors.push(`${method.type}: ${errorMessage(error)}`);
      continue;
    }
    if (!applicable) {
      continue;
    }

    try {
      const result = await method.execute(context);
      if (result.success) {
        return {
          success: true,
          method: method.type,
          ...(result.caretPosition !== undefined ? { caretPosition: result.caretPosition } : {}),
        };
      }
      errors.push(`${method.type}: ${result.error ?? 'failed'}`);
    } catch (error) {
      errors.push(`${method.type}: ${errorMessage(error)}`);
    }
  }

  return {
    success: false,
    error: errors.length > 0 ? errors.join('; ') : 'ALL_METHODS_FAILED',
  };
}
