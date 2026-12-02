import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  createShadowSurface,
  type ShadowSurface,
  type ShadowSurfaceOptions,
  type ThemePreference,
} from './shadow-root.ts';

const ShadowContainerContext = createContext<HTMLElement | null>(null);

/** The container inside the current shadow root, or `null` outside one. */
export function useShadowContainer(): HTMLElement | null {
  return useContext(ShadowContainerContext);
}

/**
 * Radix renders overlays into `document.body` by default. Inside a closed
 * shadow root that would escape the shadow boundary and lose the stylesheet,
 * so every portal must pass this container instead.
 */
export function usePortalContainer(): HTMLElement | undefined {
  return useShadowContainer() ?? undefined;
}

export interface ShadowRootProps {
  children: ReactNode;
  theme?: ThemePreference;
  className?: string;
  style?: CSSProperties;
}

/**
 * Render `children` inside a closed shadow root that lives in the normal React
 * tree. Used by Storybook and by extension pages that want the same isolation
 * as the in-page UI.
 */
export function ShadowRoot({ children, theme = 'system', className, style }: ShadowRootProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [surface, setSurface] = useState<ShadowSurface | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) {
      return;
    }

    // Create a fresh host per effect run so React StrictMode's double-invoke
    // cannot hit "host already hosts a shadow tree".
    const host = document.createElement('div');
    mount.appendChild(host);

    const created = createShadowSurface({ host, theme, className });
    setSurface(created);

    return () => {
      created.destroy();
      setSurface(null);
    };
    // Surface lifecycle is intentionally mount-only; theme/style are synced below.
  }, []);

  useEffect(() => {
    surface?.setTheme(theme);
  }, [surface, theme]);

  useEffect(() => {
    if (surface && style) {
      Object.assign(surface.container.style, style);
    }
  }, [surface, style]);

  return (
    <div ref={mountRef} data-local-writer-mount="">
      {surface
        ? createPortal(
            <ShadowContainerContext.Provider value={surface.container}>
              {children}
            </ShadowContainerContext.Provider>,
            surface.container,
          )
        : null}
    </div>
  );
}

/**
 * Mount a React tree into a closed shadow root. Returns an unmount function so
 * callers can tear the whole surface down (host element included).
 */
export function mountShadowUi(node: ReactNode, options: ShadowSurfaceOptions = {}): () => void {
  const surface = createShadowSurface(options);
  const root = createRoot(surface.container);
  root.render(
    <ShadowContainerContext.Provider value={surface.container}>
      {node}
    </ShadowContainerContext.Provider>,
  );

  return () => {
    root.unmount();
    surface.destroy();
  };
}
