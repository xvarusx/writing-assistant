import type { Page } from '@playwright/test';

export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface InlineFlexMetrics {
  height: string;
  paddingLeft: string;
  paddingRight: string;
  paddingTop: string;
  paddingBottom: string;
  borderRadius: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  gap: string;
  background: string;
  color: string;
  boxShadow: string;
  dot: Rect | null;
  label: Rect | null;
}

export async function openStory(
  page: Page,
  storyId: string,
  theme: 'light' | 'dark' = 'light',
): Promise<void> {
  await page.goto(`/iframe.html?id=${storyId}&viewMode=story&globals=theme:${theme}`, {
    waitUntil: 'networkidle',
  });
}

export interface ElementMetrics {
  width: number;
  height: number;
  paddingLeft: string;
  paddingRight: string;
  paddingTop: string;
  paddingBottom: string;
  borderRadius: string;
  borderWidth: string;
  borderColor: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  background: string;
  color: string;
}

/** Reads the first match inside the connected closed shadow root. */
export async function readMetrics(page: Page, selector: string): Promise<ElementMetrics> {
  await page.waitForFunction((sel) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    return roots.some((root) => root.host.isConnected && root.querySelector(sel));
  }, selector);

  return page.evaluate((sel) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    const element = root?.querySelector(sel);
    if (!element) {
      throw new Error(`Element "${sel}" not found`);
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
      borderWidth: styles.borderWidth,
      borderColor: styles.borderColor,
      fontSize: styles.fontSize,
      fontWeight: styles.fontWeight,
      lineHeight: styles.lineHeight,
      background: styles.backgroundColor,
      color: styles.color,
    };
  }, selector);
}

/** Tags a text node inside the shadow root and returns its metrics. */
export async function readMetricsByText(page: Page, text: string): Promise<ElementMetrics> {
  const selector = await page.evaluate((needle) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.filter((candidate) => candidate.host.isConnected).at(-1);
    const element = [...(root?.querySelectorAll('*') ?? [])].find(
      (candidate) => candidate.children.length === 0 && candidate.textContent.trim() === needle,
    );
    if (!element) {
      throw new Error(`Text "${needle}" not found`);
    }
    element.setAttribute('data-lw-probe', needle);
    return `[data-lw-probe="${needle}"]`;
  }, text);
  return readMetrics(page, selector);
}

export async function readInlineFlexByText(
  page: Page,
  text: string,
): Promise<InlineFlexMetrics> {
  await page.waitForFunction((needle) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    return roots.some(
      (root) =>
        root.host.isConnected &&
        [...root.querySelectorAll('span.inline-flex')].some((element) =>
          element.textContent.includes(needle),
        ),
    );
  }, text);

  return page.evaluate((needle) => {
    const roots =
      (window as unknown as { __LW_SHADOW_ROOTS__?: ShadowRoot[] }).__LW_SHADOW_ROOTS__ ?? [];
    const root = roots.find(
      (candidate) =>
        candidate.host.isConnected &&
        [...candidate.querySelectorAll('span.inline-flex')].some((element) =>
          element.textContent.includes(needle),
        ),
    );
    const element = root
      ? [...root.querySelectorAll('span.inline-flex')].find((candidate) =>
          candidate.textContent.includes(needle),
        )
      : undefined;
    if (!element) {
      throw new Error(`Inline-flex element containing "${needle}" not found`);
    }

    const styles = getComputedStyle(element);
    const children = [...element.children];
    const dot = children.find((child) => child.getAttribute('aria-hidden') === 'true');
    const label = children.find((child) => child.classList.contains('truncate'));

    const toRect = (node: Element | undefined): Rect | null => {
      if (!node) {
        return null;
      }
      const rect = node.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      };
    };

    return {
      height: styles.height,
      paddingLeft: styles.paddingLeft,
      paddingRight: styles.paddingRight,
      paddingTop: styles.paddingTop,
      paddingBottom: styles.paddingBottom,
      borderRadius: styles.borderRadius,
      fontSize: styles.fontSize,
      fontWeight: styles.fontWeight,
      lineHeight: styles.lineHeight,
      gap: styles.gap,
      background: styles.backgroundColor,
      color: styles.color,
      boxShadow: styles.boxShadow,
      dot: toRect(dot),
      label: toRect(label),
    };
  }, text);
}
