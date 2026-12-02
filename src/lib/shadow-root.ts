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
