/**
 * Detects WebGL support via a throwaway canvas, without touching MapLibre.
 * Used as a pre-flight check before mounting the map so GPU-less / HW-accel-
 * disabled browsers degrade to a sober fallback panel instead of throwing
 * inside `new maplibregl.Map(...)` and white-screening the page.
 */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}
