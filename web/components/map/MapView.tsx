"use client";

import { useEffect, useRef } from "react";
import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { PickingInfo } from "@deck.gl/core";
import "maplibre-gl/dist/maplibre-gl.css";

import { useStore } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { buildLayers } from "./layers";

export interface MapViewProps {
  hotspots: Hotspot[];
}

// Tokenless dark basemap — no API key required, matches the credible-dark
// ops console: the map is the centerpiece, glowing hotspots read strongest
// over a dark, low-chroma basemap.
const BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const BENGALURU_CENTER: [number, number] = [77.59, 12.97];
const INITIAL_ZOOM = 11;

export default function MapView({ hotspots }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);

  const activeLayer = useStore((s) => s.activeLayer);
  const selectCell = useStore((s) => s.selectCell);
  const whatIfK = useStore((s) => s.whatIfK);

  // Mount MapLibre + the deck.gl overlay once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: BENGALURU_CENTER,
      zoom: INITIAL_ZOOM,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(
      new maplibregl.AttributionControl({ compact: true, customAttribution: "CARTO &middot; OSM" }),
      "bottom-right",
    );

    const overlay = new MapboxOverlay({
      interleaved: true,
      layers: [],
      getCursor: ({ isHovering }: { isHovering: boolean }) => (isHovering ? "pointer" : "grab"),
      onClick: (info: PickingInfo) => {
        const hotspot = info.object as Hotspot | undefined;
        selectCell(hotspot ? hotspot.cell_id : null);
      },
    });

    map.addControl(overlay);

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; layers updated below
  }, []);

  // Update deck.gl layers whenever hotspots or the active layer mode change.
  useEffect(() => {
    overlayRef.current?.setProps({ layers: buildLayers(hotspots, activeLayer, whatIfK) });
  }, [hotspots, activeLayer, whatIfK]);

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="Bengaluru congestion map"
      className="absolute inset-0 size-full rounded-lg"
    />
  );
}
