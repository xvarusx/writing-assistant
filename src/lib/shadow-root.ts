import globalStyles from '../styles/globals.css?inline';

declare global {
  interface Window {
    /**
     * Test-only escape hatch. Storybook sets this so Playwright and axe can
     * inspect the otherwise closed shadow roots. Never set in production.
     */
    __LW_EXPOSE_SHADOW__?: boolean;
    __LW_SHADOW_ROOTS__?: ShadowRoot[];
  }
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface ShadowSurfaceOptions {
  /** Reuse an existing host element instead of creating one. */
  host?: HTMLElement | undefined;
  /** `system` follows `prefers-color-scheme`; the others force a theme. */
  theme?: ThemePreference | undefined;
  /** Class applied to the inner container (the shadow tree's root element). */
  className?: string | undefined;
}

export interface ShadowSurface {
  host: HTMLElement;
  root: ShadowRoot;
  /** The element inside the shadow root that React (or plain DOM) renders into. */
  container: HTMLElement;
  setTheme(theme: ThemePreference): void;
  destroy(): void;
}

let surfaceCount = 0;

/**
 * A shadow tree protects its *children*, but the host element still lives in
 * the light DOM, so a hostile page can pad it, border it or change its font
 * with `!important` and shift the whole surface. Inline declarations marked
 * `!important` beat author `!important` rules, so the host's geometry and
 * inherited typography are pinned here. Values the caller already set inline
 * (position, size, z-index) are re-applied with the same priority afterwards.
 */
const HOST_RESETS: Record<string, string> = {
  'box-sizing': 'border-box',
  display: 'block',
  margin: '0',
  padding: '0',
  border: '0',
  'border-radius': '0',
  background: 'transparent',
  'box-shadow': 'none',
  outline: '0',
  'min-width': '0',
  'min-height': '0',
  'max-width': 'none',
  'max-height': 'none',
  float: 'none',
  clear: 'none',
  transform: 'none',
  filter: 'none',
  opacity: '1',
  isolation: 'isolate',
  'font-family': 'Inter, system-ui, -apple-system, sans-serif',
  'font-size': '13px',
  'font-style': 'normal',
  'font-weight': '400',
  'line-height': '1.5',
  'letter-spacing': '0',
  'text-align': 'left',
  'text-transform': 'none',
  'text-decoration': 'none',
  color: 'initial',
};

function pinHostStyles(host: HTMLElement): void {
  const style = host.style;
  const inline: Array<[string, string]> = [];
  for (let index = 0; index < style.length; index += 1) {
    const property = style.item(index);
    inline.push([property, style.getPropertyValue(property)]);
  }

  for (const [property, value] of Object.entries(HOST_RESETS)) {
    if (!style.getPropertyValue(property)) {
      style.setProperty(property, value, 'important');
    }
  }
  for (const [property, value] of inline) {
    style.setProperty(property, value, 'important');
  }
}


function applyTheme(host: HTMLElement, theme: ThemePreference): void {
  if (theme === 'system') {
    host.removeAttribute('data-theme');
  } else {
    host.setAttribute('data-theme', theme);
  }
}

/**
 * Create a closed shadow root with the compiled Tailwind + token stylesheet
 * injected inside it. Every in-page surface must go through this helper so
 * host-page CSS cannot leak into the extension UI and the extension CSS cannot
 * leak out.
 */
export function createShadowSurface(options: ShadowSurfaceOptions = {}): ShadowSurface {
  const host = options.host ?? document.createElement('div');
  pinHostStyles(host);
  host.setAttribute('data-local-writer', '');
  host.dataset.lwSurface = String(++surfaceCount);
  applyTheme(host, options.theme ?? 'system');

  const root = host.attachShadow({ mode: 'closed' });

  if (typeof window !== 'undefined' && window.__LW_EXPOSE_SHADOW__) {
    (window.__LW_SHADOW_ROOTS__ ??= []).push(root);
  }

  const style = document.createElement('style');
  style.setAttribute('data-local-writer-styles', '');
  style.textContent = globalStyles;

  const container = document.createElement('div');
  container.className = options.className ?? 'lw-surface';

  root.append(style, container);

  if (!host.isConnected) {
    document.body.appendChild(host);
  }

  return {
    host,
    root,
    container,
    setTheme(theme) {
      applyTheme(host, theme);
    },
    destroy() {
      if (typeof window !== 'undefined' && window.__LW_SHADOW_ROOTS__) {
        const index = window.__LW_SHADOW_ROOTS__.indexOf(root);
        if (index >= 0) {
          window.__LW_SHADOW_ROOTS__.splice(index, 1);
        }
      }
      host.remove();
    },
  };
}
