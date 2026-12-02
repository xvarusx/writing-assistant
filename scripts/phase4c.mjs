/**
 * Phase 4C — measured-vs-Penpot comparison.
 *
 * Visits Storybook stories, screenshots the rendered closed-shadow-root UI and
 * compares computed styles against the values measured in Penpot
 * (design-cache/components.json + inventory.md). Tolerance is 1px on sizes and
 * exact on token colours. Penpot PNGs are shown side by side for visual review;
 * they are never used as a pixel baseline.
 *
 * Usage: pnpm storybook (port 6006) && node scripts/phase4c.mjs
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'http://127.0.0.1:6006/iframe.html';
const OUT = path.resolve('reports/phase4c');
const SHOTS = path.join(OUT, 'screenshots');

const rgb = (hex) => {
  const value = hex.replace('#', '');
  return `rgb(${parseInt(value.slice(0, 2), 16)}, ${parseInt(value.slice(2, 4), 16)}, ${parseInt(value.slice(4, 6), 16)})`;
};

const LIGHT = {
  primary: rgb('#0B6E5B'),
  primaryFg: rgb('#FFFFFF'),
  foreground: rgb('#0A0A0A'),
  muted: rgb('#F5F5F5'),
  mutedFg: rgb('#6B6B6B'),
  border: rgb('#E5E5E5'),
  card: rgb('#FFFFFF'),
  popover: rgb('#FFFFFF'),
  destructive: rgb('#C81E1E'),
  success: rgb('#15803D'),
  translation: rgb('#2563EB'),
  translationBg: rgb('#EEF3FD'),
  generation: rgb('#7C3AED'),
  generationBg: rgb('#F3EDFD'),
};

const DARK = {
  primary: rgb('#3FB89F'),
  popover: rgb('#171717'),
  card: rgb('#171717'),
  foreground: rgb('#FAFAFA'),
  translation: rgb('#60A5FA'),
};

/**
 * @type {Array<{
 *   story: string,
 *   board: string,
 *   penpot: string,
 *   checks: Array<{name: string, selector: string, expect: Record<string, string|number>}>,
 * }>}
 */
const CASES = [
  {
    story: 'ui-button--primary',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Button / primary',
        selector: 'button',
        expect: {
          height: 36,
          paddingLeft: '12px',
          borderRadius: '6px',
          fontSize: '13px',
          fontWeight: '500',
          background: LIGHT.primary,
          color: LIGHT.primaryFg,
        },
      },
    ],
  },
  {
    story: 'ui-badge--translation',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Badge / translation',
        selector: 'span.inline-flex',
        expect: {
          height: 20,
          paddingLeft: '8px',
          borderRadius: '9999px',
          fontSize: '12px',
          fontWeight: '500',
          background: LIGHT.translationBg,
          color: LIGHT.translation,
        },
      },
    ],
  },
  {
    story: 'ui-input--default',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Input',
        selector: 'input',
        expect: {
          height: 36,
          paddingLeft: '12px',
          borderRadius: '6px',
          fontSize: '13px',
          borderColor: LIGHT.border,
        },
      },
    ],
  },
  {
    story: 'ui-switch--on',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Switch / on',
        selector: '[role=switch]',
        expect: { width: 32, height: 18, borderRadius: '9999px', background: LIGHT.primary },
      },
      {
        name: 'Switch thumb',
        selector: '[role=switch] > span',
        expect: { width: 14, height: 14 },
      },
    ],
  },
  {
    story: 'ui-tabs--active',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Tabs track',
        selector: '[role=tablist]',
        expect: { height: 32, borderRadius: '8px', background: LIGHT.muted },
      },
      {
        name: 'Tabs trigger / active',
        selector: '[role=tab][data-state=active]',
        expect: { height: 26, borderRadius: '6px', fontSize: '12px', fontWeight: '500' },
      },
    ],
  },
  {
    story: 'ui-tooltip--default',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Tooltip',
        selector: '[role=tooltip]',
        expect: {
          height: 26,
          paddingLeft: '9px',
          borderRadius: '6px',
          fontSize: '12px',
          background: LIGHT.foreground,
        },
      },
    ],
  },
  {
    story: 'ui-kbd--single',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Kbd',
        selector: 'kbd',
        expect: { height: 20, paddingLeft: '7px', borderRadius: '4px', fontSize: '11px' },
      },
    ],
  },
  {
    story: 'ui-alert--destructive',
    board: 'Components / Primitives',
    penpot: 'components__components-primitives-light.png',
    checks: [
      {
        name: 'Alert / destructive',
        selector: '[role=alert]',
        expect: { paddingLeft: '14px', paddingTop: '14px', borderRadius: '8px' },
      },
    ],
  },
  {
    story: 'extension-field-badge--translation',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Field Badge',
        selector: 'span.inline-flex',
        expect: { height: 20, paddingLeft: '8px', fontSize: '12px', fontWeight: '500' },
      },
      {
        name: 'Field Badge dot',
        selector: 'span.inline-flex > span[aria-hidden]',
        expect: { width: 6, height: 6 },
      },
    ],
  },
  {
    story: 'extension-hook-chip--default',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Hook Chip',
        selector: 'button',
        expect: {
          width: 116,
          height: 22,
          borderRadius: '6px',
          paddingLeft: '7px',
          background: LIGHT.generationBg,
          color: LIGHT.generation,
        },
      },
    ],
  },
  {
    story: 'extension-status-row--ok',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Status Row',
        selector: '[data-slot=status-row]',
        expect: { width: 260, height: 36, borderRadius: '6px', paddingLeft: '10px' },
      },
      {
        name: 'Status Dot',
        selector: '[data-slot=status-row] > span',
        expect: { width: 8, height: 8, background: LIGHT.success },
      },
    ],
  },
  {
    story: 'extension-suggestion-card--translation',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Suggestion Card',
        selector: '[class*="w-[336px]"]',
        expect: { width: 336, borderRadius: '10px', paddingLeft: '16px', paddingTop: '16px' },
      },
    ],
  },
  {
    story: 'extension-correction-menu--default',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Correction Menu',
        selector: '[class*="w-[260px]"]',
        expect: { width: 260, borderRadius: '10px', paddingLeft: '4px' },
      },
      {
        name: 'Suggestion Row / active',
        selector: '[role=option]',
        expect: { height: 32, borderRadius: '6px', paddingLeft: '10px', fontSize: '13px' },
      },
    ],
  },
  {
    story: 'extension-hook-card--idle',
    board: 'Components / Product',
    penpot: 'components__components-product-light.png',
    checks: [
      {
        name: 'Hook Card',
        selector: '[class*="w-[330px]"]',
        expect: { width: 330, borderRadius: '10px', paddingLeft: '14px', paddingTop: '14px' },
      },
      {
        name: 'Hook Card textarea',
        selector: 'textarea',
        expect: { height: 68, borderRadius: '6px', fontSize: '12px' },
      },
      {
        name: 'Tone Chip',
        selector: '[aria-pressed]',
        expect: { height: 20, borderRadius: '9999px', fontSize: '12px' },
      },
    ],
  },
  {
    story: 'screens-toolbar-popup--connected',
    board: 'Toolbar / Connected · light',
    penpot: 'toolbar-popup__toolbar-connected-light.png',
    checks: [
      {
        name: 'Toolbar shell',
        selector: '[class*="w-[320px]"]',
        expect: {
          width: 320,
          borderRadius: '12px',
          paddingLeft: '16px',
          paddingTop: '14px',
          paddingBottom: '14px',
        },
      },
      {
        name: 'Logo Mark',
        selector: 'header > span',
        expect: { width: 28, height: 28, borderRadius: '8px', background: LIGHT.primary },
      },
      {
        name: 'Toolbar status row',
        selector: '[data-slot=status-row]',
        expect: { width: 288, height: 36 },
      },
      {
        name: 'Toolbar primary action',
        selector: 'button.bg-primary',
        expect: { width: 288, height: 36 },
      },
    ],
  },
  {
    story: 'screens-toolbar-popup--connected',
    theme: 'dark',
    board: 'Toolbar / Connected · dark',
    penpot: 'toolbar-popup__toolbar-connected-dark.png',
    checks: [
      {
        name: 'Toolbar shell (dark)',
        selector: '[class*="w-[320px]"]',
        expect: { background: DARK.popover },
      },
      {
        name: 'Logo Mark (dark)',
        selector: 'header > span',
        expect: { background: DARK.primary },
      },
    ],
  },
  {
    story: 'screens-settings--general',
    board: 'Settings · light',
    penpot: 'settings__settings-light.png',
    checks: [
      {
        name: 'Settings shell',
        selector: '[class*="w-[560px]"]',
        expect: { width: 560, borderRadius: '12px', paddingLeft: '20px', paddingTop: '20px' },
      },
      {
        name: 'Tabs track',
        selector: '[role=tablist]',
        expect: { width: 520, height: 32, borderRadius: '8px' },
      },
      {
        name: 'Language toggle group',
        selector: '[role=radiogroup][aria-label=Language]',
        expect: { width: 520, height: 32 },
      },
    ],
  },
  {
    story: 'screens-settings--model',
    board: 'Settings / Model · light',
    penpot: 'settings__settings-model-light.png',
    checks: [
      {
        name: 'Ollama endpoint input',
        selector: 'input[aria-label="Ollama endpoint"]',
        expect: { width: 260, height: 36, borderRadius: '6px' },
      },
      {
        name: 'Connection status row',
        selector: '[data-slot=status-row]',
        expect: { width: 520, height: 36 },
      },
    ],
  },
  {
    story: 'screens-settings--general',
    theme: 'dark',
    board: 'Settings · dark',
    penpot: 'settings__settings-dark.png',
    checks: [
      {
        name: 'Settings shell (dark)',
        selector: '[class*="w-[560px]"]',
        expect: { background: DARK.card },
      },
    ],
  },
  {
    story: 'screens-field-popover--correction',
    board: 'Popover / correction · light',
    penpot: 'field-popover__popover-correction-light.png',
    checks: [
      {
        name: 'Correction popover shell',
        selector: '[class*="w-[360px]"]',
        expect: { width: 360, borderRadius: '12px', paddingLeft: '8px' },
      },
      {
        name: 'Correction popover row',
        selector: '[role=option]',
        expect: { width: 344, height: 32 },
      },
    ],
  },
  {
    story: 'screens-field-popover--suggestion',
    board: 'Popover / suggestion · light',
    penpot: 'field-popover__popover-suggestion-light.png',
    checks: [
      {
        name: 'Suggestion popover',
        selector: '[class*="w-[360px]"]',
        expect: { width: 360, borderRadius: '10px', paddingLeft: '16px' },
      },
    ],
  },
  {
    story: 'screens-field-popover--generation',
    board: 'Popover / generation · light',
    penpot: 'field-popover__popover-generation-light.png',
    checks: [
      {
        name: 'Generation popover textarea',
        selector: 'textarea',
        expect: { width: 332, height: 68 },
      },
    ],
  },
  {
    story: 'screens-field-popover--multi',
    board: 'Popover / multi · light',
    penpot: 'field-popover__popover-multi-light.png',
    checks: [
      {
        name: 'Multi popover shell',
        selector: '[class*="w-[360px]"]',
        expect: { width: 360, borderRadius: '12px', paddingLeft: '12px' },
      },
      {
        name: 'Multi popover card',
        selector: '[class*="w-[336px]"]',
        expect: { width: 336, borderRadius: '10px' },
      },
    ],
  },
  {
    story: 'screens-in-page--spelling',
    board: 'In-page / spelling · light',
    penpot: 'in-page-underline-and-hook__in-page-spelling-light.png',
    checks: [
      {
        name: 'Host page frame',
        selector: '[class*="w-[720px]"]',
        expect: { width: 720, paddingLeft: '40px', paddingTop: '40px' },
      },
      {
        name: 'In-page hook chip',
        selector: 'button',
        expect: { width: 116, height: 22 },
      },
    ],
  },
  {
    story: 'screens-in-page--hook',
    board: 'In-page / hook · light',
    penpot: 'in-page-underline-and-hook__in-page-hook-light.png',
    checks: [
      {
        name: 'In-page hook textarea',
        selector: 'textarea',
        expect: { width: 612, height: 68 },
      },
    ],
  },
];

const NUMERIC = new Set(['width', 'height']);
const PX_PROPS = new Set([
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'borderRadius',
  'fontSize',
  'lineHeight',
  'borderWidth',
]);

const results = [];
await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') {
    consoleErrors.push(message.text());
  }
});
page.on('pageerror', (error) => {
  consoleErrors.push(String(error));
});

for (const testCase of CASES) {
  const theme = testCase.theme ?? 'light';
  const id = `${testCase.story}-${theme}`;
  await page.goto(`${BASE}?id=${testCase.story}&viewMode=story&globals=theme:${theme}`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(() => (window.__LW_SHADOW_ROOTS__?.length ?? 0) > 0);
  await page.waitForTimeout(150);

  const hostBox = await page.evaluate(() => {
    const root = window.__LW_SHADOW_ROOTS__.filter((candidate) => candidate.host.isConnected).at(-1);
    const surface = root.querySelector('.lw-surface') ?? root.host;
    // Union the story content and any portalled overlays, ignoring the
    // full-width decorator wrappers and injected stylesheets.
    const boxes = [];
    for (const child of surface.children) {
      if (['STYLE', 'LINK'].includes(child.tagName)) {
        continue;
      }
      const inner = [...child.children].filter((el) => !['STYLE', 'LINK'].includes(el.tagName));
      const targets = inner.length > 0 && child.clientWidth === surface.clientWidth ? inner : [child];
      for (const target of targets) {
        const rect = target.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          boxes.push(rect);
        }
      }
    }
    if (boxes.length === 0) {
      const rect = surface.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return { x: left, y: top, width: right - left, height: bottom - top };
  });
  await page.screenshot({
    path: path.join(SHOTS, `${id}.png`),
    clip: {
      x: Math.max(0, hostBox.x - 8),
      y: Math.max(0, hostBox.y - 8),
      width: hostBox.width + 16,
      height: hostBox.height + 16,
    },
  });

  for (const check of testCase.checks) {
    const measured = await page.evaluate((selector) => {
      const root = window.__LW_SHADOW_ROOTS__.filter((candidate) => candidate.host.isConnected).at(-1);
      const element = root?.querySelector(selector);
      if (!element) {
        return null;
      }
      const styles = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        paddingLeft: styles.paddingLeft,
        paddingRight: styles.paddingRight,
        paddingTop: styles.paddingTop,
        paddingBottom: styles.paddingBottom,
        borderRadius: styles.borderRadius,
        fontSize: styles.fontSize,
        fontWeight: styles.fontWeight,
        lineHeight: styles.lineHeight,
        borderWidth: styles.borderWidth,
        borderColor: styles.borderColor,
        background: styles.backgroundColor,
        color: styles.color,
      };
    }, check.selector);

    for (const [prop, expected] of Object.entries(check.expect)) {
      const actual = measured?.[prop];
      let pass = false;
      if (measured) {
        if (NUMERIC.has(prop)) {
          pass = Math.abs(Number(actual) - Number(expected)) <= 1;
        } else if (PX_PROPS.has(prop) && String(expected).endsWith('px')) {
          pass = Math.abs(parseFloat(String(actual)) - parseFloat(String(expected))) <= 1;
        } else {
          pass = actual === expected;
        }
      }
      results.push({
        id,
        story: testCase.story,
        theme,
        board: testCase.board,
        penpot: testCase.penpot,
        name: check.name,
        selector: check.selector,
        prop,
        expected,
        actual: measured ? actual : 'not found',
        pass,
      });
    }
  }
}

await browser.close();

const failures = results.filter((result) => !result.pass);
const rows = results
  .map(
    (result) =>
      `| ${result.name} | ${result.prop} | ${result.expected} | ${result.actual} | ${result.pass ? 'PASS' : 'FAIL'} |`,
  )
  .join('\n');

const pairs = CASES.map((testCase) => {
  const theme = testCase.theme ?? 'light';
  const id = `${testCase.story}-${theme}`;
  return `    <section>
      <h2>${testCase.board} <code>${id}</code></h2>
      <div class="pair">
        <figure><figcaption>Penpot</figcaption><img src="../../design-cache/png/${testCase.penpot}"></figure>
        <figure><figcaption>Storybook (${theme})</figcaption><img src="screenshots/${id}.png"></figure>
      </div>
    </section>`;
}).join('\n');

const markdown = `# Phase 4C — measured vs Penpot

- Stories compared: ${CASES.length}
- Assertions: ${results.length}
- Passing: ${results.length - failures.length}
- Failing: ${failures.length}
- Console errors during capture: ${consoleErrors.length}

Tolerance: 1px on sizes, exact match on token colours.

| Element | Property | Penpot | Measured | Result |
|---|---|---|---|---|
${rows}

## Console errors

${consoleErrors.length ? consoleErrors.map((error) => `- ${error}`).join('\n') : 'None.'}
`;

const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Phase 4C comparison</title>
<style>
  body { font: 14px/1.5 system-ui, sans-serif; margin: 24px; background: #f7f7f7; color: #171717; }
  section { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
  h1 { font-size: 20px; } h2 { font-size: 15px; font-weight: 600; }
  code { color: #6b6b6b; font-size: 12px; margin-left: 8px; }
  .pair { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
  figure { margin: 0; } figcaption { font-size: 12px; color: #6b6b6b; margin-bottom: 6px; }
  img { border: 1px solid #e5e5e5; max-width: 100%; }
  table { border-collapse: collapse; font-size: 12px; width: 100%; }
  td, th { border-bottom: 1px solid #eee; padding: 3px 8px; text-align: left; }
  .fail { color: #c81e1e; font-weight: 600; }
</style></head><body>
<h1>Phase 4C — Penpot vs Storybook</h1>
<p>${results.length - failures.length}/${results.length} assertions pass. ${failures.length} failing. ${consoleErrors.length} console errors.</p>
${pairs}
<section><h2>Numeric comparison</h2><table>
<tr><th>Element</th><th>Property</th><th>Penpot</th><th>Measured</th><th>Result</th></tr>
${results
  .map(
    (result) =>
      `<tr class="${result.pass ? '' : 'fail'}"><td>${result.name}</td><td>${result.prop}</td><td>${result.expected}</td><td>${result.actual}</td><td>${result.pass ? 'PASS' : 'FAIL'}</td></tr>`,
  )
  .join('\n')}
</table></section>
</body></html>`;

await writeFile(path.join(OUT, 'comparison.md'), markdown);
await writeFile(path.join(OUT, 'index.html'), html);
await writeFile(path.join(OUT, 'measured.json'), JSON.stringify(results, null, 2));

console.log(`Assertions: ${results.length}, failing: ${failures.length}`);
for (const failure of failures) {
  console.log(`FAIL ${failure.id} ${failure.name} ${failure.prop}: expected ${failure.expected}, got ${failure.actual}`);
}
console.log(`Console errors: ${consoleErrors.length}`);
console.log(`Report: ${path.join(OUT, 'index.html')}`);
