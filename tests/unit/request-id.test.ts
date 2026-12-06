import { describe, expect, it } from 'vitest';
import { nextRequestId } from '../../src/shared/request-id.ts';

describe('nextRequestId', () => {
  it('returns strictly increasing integers', () => {
    const first = nextRequestId();
    const second = nextRequestId();
    const third = nextRequestId();

    expect(Number.isSafeInteger(first)).toBe(true);
    expect(second).toBeGreaterThan(first);
    expect(third).toBeGreaterThan(second);
  });
});
