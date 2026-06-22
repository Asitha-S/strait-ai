// Shared style + helpers for the Hotspot Temperament Atlas — the time-SHAPE of a
// cell's weekly enforcement-impact series (never traffic/congestion). Two cells
// with the same impact score can have opposite temperaments → opposite actions.
export type Temperament = "chronic" | "flare" | "emerging" | "dormant";

export interface TemperamentStyle {
  label: string;
  hex: string;
  rgb: [number, number, number];
  blurb: string;
}

export const TEMPERAMENT: Record<Temperament, TemperamentStyle> = {
  chronic: { label: "Chronic", hex: "#f2563d", rgb: [242, 86, 61], blurb: "Persistent, week after week" },
  flare: { label: "Flare", hex: "#f5a623", rgb: [245, 166, 35], blurb: "Concentrated in 1–2 weeks" },
  emerging: { label: "Emerging", hex: "#3db7e8", rgb: [61, 183, 232], blurb: "Rising on a low base" },
  dormant: { label: "Dormant", hex: "#8792a3", rgb: [135, 146, 163], blurb: "Too sparse to characterise" },
};

export const TEMPERAMENT_ORDER: Temperament[] = ["chronic", "flare", "emerging", "dormant"];

/** Coerce an unknown/missing value to a valid Temperament (defaults to dormant). */
export function temperamentOf(value: string | null | undefined): Temperament {
  return value === "chronic" || value === "flare" || value === "emerging" ? value : "dormant";
}
