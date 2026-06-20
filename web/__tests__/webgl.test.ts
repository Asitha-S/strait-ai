import { describe, it, expect, vi, afterEach } from "vitest";
import { isWebGLAvailable } from "../lib/webgl";

describe("isWebGLAvailable", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns true when the canvas can produce a webgl2 or webgl context", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {} as unknown as RenderingContext,
    );

    expect(isWebGLAvailable()).toBe(true);
  });

  it("returns false when getContext yields no context for either webgl flavor", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    expect(isWebGLAvailable()).toBe(false);
  });

  it("returns false (not throw) when getContext itself throws", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      throw new Error("WebGL is disabled");
    });

    expect(() => isWebGLAvailable()).not.toThrow();
    expect(isWebGLAvailable()).toBe(false);
  });
});
