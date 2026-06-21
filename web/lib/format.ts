import type { Hotspot } from "./types";

/** "09:00" for hour 9. */
export function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

/**
 * The address + nearest-junction one-liner for a worklist row. A hotspot must
 * NEVER render bare lat/lng as its place identity, so when both the street
 * address and the area are empty we fall back to the owning station's patch
 * (e.g. "Madiwala patrol area (approx.)") rather than raw coordinates. Exact
 * coordinates stay available — labelled and copyable — in the Dossier's WHERE
 * block, which is the intentional place for them.
 */
export function placeLine(h: Hotspot): string {
  const label =
    h.address ||
    h.area ||
    (h.police_station ? `${h.police_station} patrol area (approx.)` : "Unnamed location");
  const parts = [label];
  if (h.nearest_junction) parts.push(`near ${h.nearest_junction}`);
  return parts.join(" · ");
}
