/**
 * Phase 5 — chrome-devtools MCP verification.
 *
 * Runs against the built extension in a persistent Chromium profile.
 * Verifies:
 *   1. computed styles inside shadow roots match design tokens
 *   2. hostile host-page CSS cannot penetrate the shadow boundary
 *   3. 320px viewport keeps the panel on-screen with long text
 *   4. zero console errors / failed network requests
 *   5. accessibility tree is complete
 *   6. performance trace while typing in the fixture
 *
 * Uses CDP to pierce closed shadow roots (content scripts run in an
 * isolated world, so page-side flags cannot reach them).
 *
 * Output goes to reports/devtools/
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const REPORTS = path.resolve('reports/devtools');
const FIXTURE = 'http://127.0.0.1:8891/fields.html';
const FIXTURE_HOSTILE = 'http://127.0.0.1:8891/fields.html?hostile=1';
const EXT_PATH = path.resolve('dist');

await mkdir(REPORTS, { recursive: true });

const context = await chromium.launchPersistentContext(path.join(os.tmpdir(), 'lw-phase5'), {
  channel: 'chromium',
  headless: false,
  args: [
    `--disable-extensions-except=${EXT_PATH}`,
    `--load-extension=${EXT_PATH}`,
    '--no-first-run',
  ],
});

let [worker] = context.serviceWorkers();
if (!worker) worker = await context.waitForEvent('serviceworker');
await worker.evaluate(async () => {
  const stored = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({
    settings: { ...(stored.settings ?? {}), ollamaEndpoint: 'http://127.0.0.1:11435', model: 'qwen2.5:7b', translationModel: 'qwen2.5:7b' },
  });
});

const page = await context.newPage();

const consoleErrors = [];
const failedRequests = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push({ text: message.text(), location: message.location() });
});
page.on('pageerror', (error) => consoleErrors.push({ text: String(error), location: null }));
page.on('requestfailed', (request) => failedRequests.push({ url: request.url(), failure: request.failure() }));

const tokenValues = {
  primary: 'rgb(11, 110, 91)',
  primaryFg: 'rgb(255, 255, 255)',
  foreground: 'rgb(10, 10, 10)',
  muted: 'rgb(245, 245, 245)',
  mutedFg: 'rgb(107, 107, 107)',
  border: 'rgb(229, 229, 229)',
  card: 'rgb(255, 255, 255)',
  popover: 'rgb(255, 255, 255)',
  destructive: 'rgb(200, 30, 30)',
  success: 'rgb(21, 128, 61)',
  warning: 'rgb(180, 83, 9)',
  translation: 'rgb(37, 99, 235)',
  translationBg: 'rgb(238, 243, 253)',
  generation: 'rgb(124, 58, 237)',
  generationBg: 'rgb(243, 237, 253)',
};

const findings = [];

async function documentTree(session) {
  const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
  return root;
}

function* walk(node) {
  yield node;
  for (const child of node.children ?? []) {
    yield* walk(child);
  }
  for (const shadow of node.shadowRoots ?? []) {
    yield* walk(shadow);
  }
  if (node.contentDocument) {
    yield* walk(node.contentDocument);
  }
}

function classOf(node) {
  const attributes = node.attributes ?? [];
  for (let index = 0; index < attributes.length; index += 2) {
    if (attributes[index] === 'class') {
      return attributes[index + 1] ?? '';
    }
  }
  return '';
}

async function findContainer(session) {
  const root = await documentTree(session);
  // The lwa-container is the element with class "lwa-container" inside the
  // shadow root of the extension host. In the pierced tree it's the parent
  // of the popover panel.
  for (const node of walk(root)) {
    if (classOf(node).split(' ').includes('lwa-container')) {
      return node;
    }
  }
  return null;
}

async function openPanel(page, fieldSelector) {
  await page.locator(fieldSelector).focus();
  const icon = page.locator('[data-lwa-icon="visible"]');
  await icon.waitFor({ state: 'attached', timeout: 10_000 });
  const box = await icon.boundingBox();
  if (!box) throw new Error('Suggestion icon has no box');
  await page.mouse.click(box.x + 10, box.y + 10);
  // Wait for the shadow-root panel to appear via CDP
  await page.waitForFunction(() => true, { timeout: 500 });
  await page.waitForTimeout(1000);
}

async function findReplaceButton(session) {
  const container = await findContainer(session);
  if (!container) return null;
  const { nodeIds } = await session.send('DOM.querySelectorAll', {
    nodeId: container.nodeId,
    selector: 'button',
  });
  for (const nodeId of nodeIds) {
    const { outerHTML } = await session.send('DOM.getOuterHTML', { nodeId });
    if (outerHTML.includes('Replace')) {
      return nodeId;
    }
  }
  return null;
}

async function findPopover(session) {
  const container = await findContainer(session);
  if (!container) return null;
  const { nodeIds } = await session.send('DOM.querySelectorAll', {
    nodeId: container.nodeId,
    selector: '[class*="bg-popover"]',
  });
  return nodeIds[0] ?? null;
}

async function computedStyle(session, nodeId) {
  await session.send('CSS.enable');
  const { computedStyle } = await session.send('CSS.getComputedStyleForNode', { nodeId });
  return Object.fromEntries(computedStyle.map((entry) => [entry.name, entry.value]));
}

async function assertTokens() {
  const session = await page.context().newCDPSession(page);
  try {
    // Wait for panel to be ready by polling
    let container = null;
    let popoverNodeId = null;
    let replaceNodeId = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      container = await findContainer(session);
      if (container) {
        popoverNodeId = await findPopover(session);
        replaceNodeId = await findReplaceButton(session);
        if (popoverNodeId && replaceNodeId) break;
      }
      await page.waitForTimeout(200);
    }
    if (!container) throw new Error('Container not found after polling');
    if (!popoverNodeId) throw new Error('Popover not found after polling');
    if (!replaceNodeId) throw new Error('Replace button not found after polling');

    const { nodeIds: dotIds } = await session.send('DOM.querySelectorAll', {
      nodeId: container.nodeId,
      selector: '[data-slot=status-row] > span',
    });
    const { nodeIds: originalIds } = await session.send('DOM.querySelectorAll', {
      nodeId: container.nodeId,
      selector: '[data-slot="suggestion-original"]',
    });
    const { nodeIds: correctedIds } = await session.send('DOM.querySelectorAll', {
      nodeId: container.nodeId,
      selector: '[data-slot="suggestion-corrected"]',
    });
    const { nodeIds: textareaIds } = await session.send('DOM.querySelectorAll', {
      nodeId: container.nodeId,
      selector: 'textarea',
    });

    const [replaceStyle, popoverStyle, dotStyle, originalStyle, correctedStyle, textareaStyle] = await Promise.all([
      computedStyle(session, replaceNodeId),
      computedStyle(session, popoverNodeId),
      dotIds[0] ? computedStyle(session, dotIds[0]) : {},
      originalIds[0] ? computedStyle(session, originalIds[0]) : {},
      correctedIds[0] ? computedStyle(session, correctedIds[0]) : {},
      textareaIds[0] ? computedStyle(session, textareaIds[0]) : {},
    ]);

    const checks = [
      { name: 'Replace button bg', actual: replaceStyle['background-color'], expected: tokenValues.primary },
      { name: 'Replace button color', actual: replaceStyle.color, expected: tokenValues.primaryFg },
      { name: 'Popover background', actual: popoverStyle['background-color'], expected: tokenValues.popover },
      { name: 'Popover border', actual: popoverStyle['border-color'], expected: tokenValues.border },
      { name: 'Status dot (ok)', actual: dotStyle['background-color'], expected: tokenValues.success },
      { name: 'Original text color', actual: originalStyle.color, expected: tokenValues.mutedFg },
      { name: 'Corrected text color', actual: correctedStyle.color, expected: tokenValues.success },
      { name: 'Textarea bg', actual: textareaStyle['background-color'], expected: tokenValues.card },
    ];
    for (const check of checks) {
      findings.push({
        check: `token-${check.name}`,
        pass: check.actual === check.expected,
        expected: check.expected,
        actual: check.actual ?? 'missing',
      });
    }
  } finally {
    await session.detach();
  }
}

async function assertHostileIsolation() {
  await page.goto(FIXTURE_HOSTILE);
  await openPanel(page, '#message');

  const session = await page.context().newCDPSession(page);
  try {
    const replaceNodeId = await findReplaceButton(session);
    const popoverNodeId = await findPopover(session);
    if (!replaceNodeId || !popoverNodeId) throw new Error('Panel elements not found');

    const [replaceStyle, popoverStyle] = await Promise.all([
      computedStyle(session, replaceNodeId),
      computedStyle(session, popoverNodeId),
    ]);

    findings.push({
      check: 'hostile-button-font-size',
      pass: replaceStyle['font-size'] === '12px',
      expected: '12px',
      actual: replaceStyle['font-size'],
    });
    findings.push({
      check: 'hostile-button-font-family',
      pass: replaceStyle['font-family']?.includes('Inter') ?? false,
      expected: 'Inter',
      actual: replaceStyle['font-family'],
    });
    findings.push({
      check: 'hostile-popover-background',
      pass: popoverStyle['background-color'] === 'rgb(255, 255, 255)',
      expected: 'rgb(255, 255, 255)',
      actual: popoverStyle['background-color'],
    });
    findings.push({
      check: 'hostile-popover-border-not-dashed',
      pass: popoverStyle['border-style'] !== 'dashed',
      expected: 'not dashed',
      actual: popoverStyle['border-style'],
    });
  } finally {
    await session.detach();
  }
}

async function assert320Viewport() {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(FIXTURE);
  await openPanel(page, '#long');

  const session = await page.context().newCDPSession(page);
  try {
    const container = await findContainer(session);
    if (!container) throw new Error('Container not found');

    const { model } = await session.send('DOM.getBoxModel', { nodeId: container.nodeId });
    const quad = model.content;
    const xs = [quad[0], quad[2], quad[4], quad[6]];
    const right = Math.max(...xs);
    const left = Math.min(...xs);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

    findings.push({
      check: '320px-left-ge-zero',
      pass: left >= 0,
      expected: '>= 0',
      actual: left,
    });
    findings.push({
      check: '320px-right-le-320',
      pass: right <= 320,
      expected: '<= 320',
      actual: right,
    });
    findings.push({
      check: '320px-no-horizontal-scroll',
      pass: scrollWidth <= 320,
      expected: '<= 320',
      actual: scrollWidth,
    });
  } finally {
    await session.detach();
  }
}

async function assertNoErrors() {
  findings.push({
    check: 'no-console-errors',
    pass: consoleErrors.length === 0,
    expected: 0,
    actual: consoleErrors.length,
    details: consoleErrors,
  });
  findings.push({
    check: 'no-failed-requests',
    pass: failedRequests.length === 0,
    expected: 0,
    actual: failedRequests.length,
    details: failedRequests,
  });
}

async function assertAccessibilityTree() {
  await page.goto(FIXTURE);
  await openPanel(page, '#message');
  const tree = await page.accessibility.snapshot({ root: page.mainFrame(), interestingOnly: false });
  const hasPanel = tree && JSON.stringify(tree).includes('Suggestions');
  findings.push({
    check: 'accessibility-tree-contains-panel',
    pass: hasPanel,
    expected: true,
    actual: hasPanel,
  });
}

async function assertPerformanceTrace() {
  await page.goto(FIXTURE);
  await page.tracing.start({ screenshots: true, categories: ['devtools.timeline'] });
  await page.locator('#long').focus();
  await openPanel(page, '#long');
  await page.keyboard.type('Thanks for the quick turnaround, I will review the draft this afternoon.');
  await page.waitForTimeout(1000);
  const trace = await page.tracing.stop();
  await writeFile(path.join(REPORTS, 'typing-trace.zip'), trace);
  findings.push({
    check: 'performance-trace-captured',
    pass: trace.length > 0,
    expected: 'trace bytes > 0',
    actual: trace.length,
  });
}

try {
  await assertTokens();
  await assertHostileIsolation();
  await assert320Viewport();
  await assertNoErrors();
  await assertAccessibilityTree();
  await assertPerformanceTrace();
} finally {
  await page.close();
  await context.close();
}

const passes = findings.filter((f) => f.pass).length;
const total = findings.length;
const markdown = `# Phase 5 — chrome-devtools verification

- Checks: ${total}
- Passed: ${passes}
- Failed: ${total - passes}

| Check | Result | Expected | Actual |
|---|---|---|---|
${findings
  .map(
    (f) =>
      `| ${f.check} | ${f.pass ? 'PASS' : 'FAIL'} | ${JSON.stringify(f.expected)} | ${JSON.stringify(f.actual)} |`,
  )
  .join('\n')}

## Details

${findings
  .filter((f) => !f.pass && f.details)
  .map((f) => `### ${f.check}\n\`\`\`json\n${JSON.stringify(f.details, null, 2)}\n\`\`\``)
  .join('\n\n')}

`;

await writeFile(path.join(REPORTS, 'devtools.md'), markdown);
console.log(`Phase 5 complete: ${passes}/${total} checks passed. Report: ${path.join(REPORTS, 'devtools.md')}`);
if (passes < total) process.exit(1);
