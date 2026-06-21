import type { Hotspot } from "./types";

/** "09:00" for hour 9. */
export function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

/** The address + nearest-junction one-liner for a worklist row. */
export function placeLine(h: Hotspot): string {
  const parts = [h.address || h.area || `Near ${h.lat},${h.lng}`];
  if (h.nearest_junction) parts.push(`near ${h.nearest_junction}`);
  return parts.join(" · ");
}
