/**
 * Test: Design token hex color sync between globals.css and tokens.ts
 *
 * Guards against silent drift between the CSS custom properties (source
 * of truth for Tailwind) and the TypeScript constants (source of truth
 * for deck.gl layers). Both must define the same set of named colors
 * in the same order to prevent map visualization bugs.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import {
  SLATE,
  TEXT,
  ACCENT,
  SEQUENTIAL_HEX,
  DIVERGING_HEX,
  CONFIDENCE,
} from "../lib/design/tokens";

describe("tokens-sync", () => {
  const cssPath = resolve(__dirname, "../app/globals.css");
  const cssContent = readFileSync(cssPath, "utf-8");

  /**
   * Extract hex colors from the CSS :root block.
   * Finds all CSS custom properties (--name: #XXXXXX;) in the theme section.
   */
  function extractCssHexColors(): Record<string, string> {
    const colors: Record<string, string> = {};
    // Match lines like:  --slate-0: #0a0e14;
    const hexRegex = /(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g;
    let match;
    while ((match = hexRegex.exec(cssContent)) !== null) {
      const varName = match[1]; // e.g., --slate-0
      const hexValue = match[2].toUpperCase(); // e.g., #0A0E14
      colors[varName] = hexValue;
    }
    return colors;
  }

  /**
   * Build the expected set of hex colors from tokens.ts.
   * Maps each token name to its hex value for comparison.
   */
  function getExpectedTokenHexes(): Record<string, string> {
    const expected: Record<string, string> = {};

    // Slate scale
    Object.entries(SLATE).forEach(([key, hex]) => {
      expected[`--slate-${key}`] = hex.toUpperCase();
    });

    // Text colors
    expected["--text-primary"] = TEXT.primary.toUpperCase();
    expected["--text-secondary"] = TEXT.secondary.toUpperCase();
    expected["--text-muted"] = TEXT.muted.toUpperCase();

    // Accent colors
    expected["--accent-primary"] = ACCENT.primary.toUpperCase();
    expected["--accent-primary-dim"] = ACCENT.primaryDim.toUpperCase();
    expected["--accent-alert"] = ACCENT.alert.toUpperCase();
    expected["--accent-alert-dim"] = ACCENT.alertDim.toUpperCase();

    // Sequential scale (congestion intensity)
    SEQUENTIAL_HEX.forEach((hex, i) => {
      expected[`--seq-${i}`] = hex.toUpperCase();
    });

    // Diverging scale (severity-mix)
    const divingOrder = [
      "under-3",
      "under-2",
      "under-1",
      "mid",
      "over-1",
      "over-2",
      "over-3",
    ];
    DIVERGING_HEX.forEach((hex, i) => {
      expected[`--div-${divingOrder[i]}`] = hex.toUpperCase();
    });

    // Confidence colors
    expected["--confidence-muted"] = CONFIDENCE.muted.toUpperCase();
    expected["--confidence-muted-fg"] = CONFIDENCE.mutedFg.toUpperCase();

    return expected;
  }

  it("should have matching hex colors in globals.css and tokens.ts", () => {
    const cssHexes = extractCssHexColors();
    const expectedTokens = getExpectedTokenHexes();

    // Collect all mismatches for a detailed error report.
    const mismatches: string[] = [];

    // Check that every token from tokens.ts appears in CSS with the same value
    Object.entries(expectedTokens).forEach(([tokenName, expectedHex]) => {
      const cssValue = cssHexes[tokenName];
      if (!cssValue) {
        mismatches.push(
          `MISSING in globals.css: ${tokenName} (expected ${expectedHex})`
        );
      } else if (cssValue !== expectedHex) {
        mismatches.push(
          `MISMATCH for ${tokenName}: globals.css has ${cssValue}, tokens.ts has ${expectedHex}`
        );
      }
    });

    // Check that every color in CSS is also in tokens.ts (no extra colors in CSS)
    Object.entries(cssHexes).forEach(([cssVarName, cssHex]) => {
      if (!(cssVarName in expectedTokens)) {
        // Only warn about color variables (not motion/type scales)
        if (
          cssVarName.includes("--color-") ||
          cssVarName.includes("--slate-") ||
          cssVarName.includes("--text-") ||
          cssVarName.includes("--accent-") ||
          cssVarName.includes("--seq-") ||
          cssVarName.includes("--div-") ||
          cssVarName.includes("--confidence-")
        ) {
          mismatches.push(
            `EXTRA in globals.css: ${cssVarName} = ${cssHex} (not in tokens.ts)`
          );
        }
      }
    });

    if (mismatches.length > 0) {
      expect.fail(
        `Design token hex colors are out of sync:\n${mismatches.join("\n")}`
      );
    }

    expect(mismatches).toHaveLength(0);
  });
});
