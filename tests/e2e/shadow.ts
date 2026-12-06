import type { CDPSession, Page } from '@playwright/test';

/**
 * Content scripts run in an isolated JavaScript world, so a page-side test
 * flag cannot reach their closed shadow roots. Chrome DevTools Protocol sees
 * every world and every shadow tree, so the e2e suite inspects the panel
 * through `DOM.getDocument({ pierce: true })` instead.
 */

interface CdpNode {
  nodeId: number;
  nodeName: string;
  attributes?: string[];
  children?: CdpNode[];
  shadowRoots?: CdpNode[];
  contentDocument?: CdpNode;
}

function* walk(node: CdpNode): Generator<CdpNode> {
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

function classOf(node: CdpNode): string {
  const attributes = node.attributes ?? [];
  for (let index = 0; index < attributes.length; index += 2) {
    if (attributes[index] === 'class') {
      return attributes[index + 1] ?? '';
    }
  }
  return '';
}

export interface ShadowPanel {
  session: CDPSession;
  nodeId: number;
}

async function documentTree(session: CDPSession): Promise<CdpNode> {
  const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
  return root;
}

async function findNode(
  session: CDPSession,
  predicate: (node: CdpNode) => boolean,
): Promise<CdpNode | null> {
  const root = await documentTree(session);
  for (const node of walk(root)) {
    if (predicate(node)) {
      return node;
    }
  }
  return null;
}

/** Finds the suggestion panel container anywhere in the page's shadow trees. */
export async function findPanel(page: Page): Promise<ShadowPanel | null> {
  const session = await page.context().newCDPSession(page);
  const node = await findNode(session, (candidate) =>
    classOf(candidate).split(' ').includes('lwa-container'),
  );
  if (!node) {
    await session.detach();
    return null;
  }
  return { session, nodeId: node.nodeId };
}

export async function waitForPanel(page: Page, timeout = 20_000): Promise<ShadowPanel> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const panel = await findPanel(page);
    if (panel) {
      const html = await outerHtml(panel);
      if (html.length > 0) {
        return panel;
      }
      await panel.session.detach();
    }
    await page.waitForTimeout(200);
  }
  throw new Error('Suggestion panel did not appear in any shadow tree');
}

export async function outerHtml(panel: ShadowPanel): Promise<string> {
  const { outerHTML } = await panel.session.send('DOM.getOuterHTML', {
    nodeId: panel.nodeId,
  });
  return outerHTML;
}

/** Text markup of every shadow tree that hosts extension UI. */
export async function shadowText(page: Page): Promise<string> {
  const session = await page.context().newCDPSession(page);
  try {
    const root = await documentTree(session);
    const parts: string[] = [];
    for (const node of walk(root)) {
      if (classOf(node).split(' ').includes('lwa-container')) {
        const { outerHTML } = await session.send('DOM.getOuterHTML', { nodeId: node.nodeId });
        parts.push(outerHTML);
      }
    }
    return parts.join('\n');
  } finally {
    await session.detach();
  }
}

export interface ComputedStyles {
  [property: string]: string;
}

/** Computed styles for the first element matching `selector` inside the panel. */
export async function panelComputedStyles(
  panel: ShadowPanel,
  selector: string,
): Promise<ComputedStyles | null> {
  await panel.session.send('DOM.enable');
  await panel.session.send('CSS.enable');
  const { nodeIds } = await panel.session.send('DOM.querySelectorAll', {
    nodeId: panel.nodeId,
    selector,
  });
  const nodeId = nodeIds[0];
  if (!nodeId) {
    return null;
  }
  const { computedStyle } = await panel.session.send('CSS.getComputedStyleForNode', { nodeId });
  return Object.fromEntries(computedStyle.map((entry) => [entry.name, entry.value]));
}

interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function toBounds(quad: number[]): Bounds | null {
  if (quad.length < 8) {
    return null;
  }
  const coordinate = (index: number): number => quad[index] ?? 0;
  const xs = [coordinate(0), coordinate(2), coordinate(4), coordinate(6)];
  const ys = [coordinate(1), coordinate(3), coordinate(5), coordinate(7)];
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** Bounding box of the panel container itself, in viewport coordinates. */
export async function panelNodeBounds(panel: ShadowPanel): Promise<Bounds | null> {
  const { model } = await panel.session.send('DOM.getBoxModel', { nodeId: panel.nodeId });
  return toBounds(model.content);
}

/**
 * Clicks the first element matching `selector` inside the assistant panel.
 * Closed shadow roots cannot be reached from page JS, so the element's box is
 * resolved through CDP and clicked by viewport coordinates.
 */
export async function clickPanelSelector(page: Page, selector: string): Promise<boolean> {
  const panel = await findPanel(page);
  if (!panel) {
    return false;
  }
  try {
    await panel.session.send('DOM.enable');
    const { nodeIds } = await panel.session.send('DOM.querySelectorAll', {
      nodeId: panel.nodeId,
      selector,
    });
    const nodeId = nodeIds[0];
    if (!nodeId) {
      return false;
    }
    const { model } = await panel.session.send('DOM.getBoxModel', { nodeId });
    const bounds = toBounds(model.content);
    if (!bounds) {
      return false;
    }
    await page.mouse.click((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2);
    return true;
  } finally {
    await panel.session.detach();
  }
}
