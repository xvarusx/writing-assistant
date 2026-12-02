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

export async function openStory(page: Page, storyId: string): Promise<void> {
  await page.goto(`/iframe.html?id=${storyId}&viewMode=story&globals=theme:light`, {
    waitUntil: 'networkidle',
  });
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
          element.textContent?.includes(needle),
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
          element.textContent?.includes(needle),
        ),
    );
    const element = root
      ? [...root.querySelectorAll('span.inline-flex')].find((candidate) =>
          candidate.textContent?.includes(needle),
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
