// Vitest test setup file
// Provides polyfills for browser APIs not available in Node.js/jsdom

// ResizeObserver polyfill for jsdom
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverPolyfill {
    private readonly callback: ResizeObserverCallback;
    private readonly elements = new Set<Element>();

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }

    observe(target: Element): void {
      this.elements.add(target);
    }

    unobserve(target: Element): void {
      this.elements.delete(target);
    }

    disconnect(): void {
      this.elements.clear();
    }

    // Helper to trigger callbacks manually in tests
    _trigger(): void {
      const entries = Array.from(this.elements).map((element) => ({
        target: element,
        contentRect: element.getBoundingClientRect(),
      })) as unknown as ResizeObserverEntry[];
      this.callback(entries, this);
    }
  }

  globalThis.ResizeObserver = ResizeObserverPolyfill;
}

// IntersectionObserver polyfill for jsdom
if (typeof globalThis.IntersectionObserver === 'undefined') {
  class IntersectionObserverPolyfill {
    private readonly elements = new Set<Element>();

    observe(target: Element): void {
      this.elements.add(target);
    }

    unobserve(target: Element): void {
      this.elements.delete(target);
    }

    disconnect(): void {
      this.elements.clear();
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  globalThis.IntersectionObserver =
    IntersectionObserverPolyfill as unknown as typeof IntersectionObserver;
}

// MutationObserver polyfill (should exist in jsdom but ensure)
if (typeof globalThis.MutationObserver === 'undefined') {
  class MutationObserverPolyfill {
    observe(): void {}
    disconnect(): void {}
    takeRecords(): MutationRecord[] {
      return [];
    }
  }

  globalThis.MutationObserver = MutationObserverPolyfill;
}
