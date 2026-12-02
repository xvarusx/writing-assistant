import { expect, type Page } from '@playwright/test';
import axe from 'axe-core';

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: Array<{ target: unknown }>;
}

interface AxeRuntime {
  run(
    context: unknown,
    options?: unknown,
  ): Promise<{ violations: AxeViolation[] }>;
}

/**
 * Axe cannot resolve elements that live in a closed shadow root through the
 * normal document context. The tuple form `[[root, '*']]` scopes the scan to
 * the exposed test-only shadow root instead.
 */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const roots = (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] })
      .__LW_SHADOW_ROOTS__;
    return (roots?.length ?? 0) > 0;
  });

  await page.addScriptTag({ content: axe.source });

  const violations = await page.evaluate(async () => {
    const runtime = window as unknown as {
      axe: AxeRuntime;
      __LW_SHADOW_ROOTS__?: ShadowRoot[];
    };
    const root = runtime.__LW_SHADOW_ROOTS__?.at(-1);
    if (!root) {
      throw new Error('No shadow root exposed for accessibility testing');
    }

    const results = await runtime.axe.run(
      { include: [[root, '*']] },
      { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    );

    return results.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.map((node) => node.target),
      }));
  });

  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
}
