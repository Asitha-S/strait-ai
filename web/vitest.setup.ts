import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver. Charts that measure their container
// (e.g. @visx/responsive's ParentSize, used by the bklit chart components)
// need at least a no-op implementation to mount in tests.
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
