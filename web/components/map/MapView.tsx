"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { PickingInfo } from "@deck.gl/core";
import "maplibre-gl/dist/maplibre-gl.css";

import { useStore } from "../../lib/store";
import type { Hotspot } from "../../lib/types";
import { isWebGLAvailable } from "../../lib/webgl";
import { buildLayers } from "./layers";
import Legend from "./Legend";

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

  // Checked once at mount, before the map ever attempts to init — avoids a
  // flash of the fallback and avoids calling setState synchronously inside
  // the mount effect below. `false` also covers "map init threw" (set from
  // the catch block, a genuine async-relative-to-render update).
  const [webglSupported] = useState(isWebGLAvailable);
  const [mapAvailable, setMapAvailable] = useState(webglSupported);

  const activeLayer = useStore((s) => s.activeLayer);
  const selectCell = useStore((s) => s.selectCell);
  const view = useStore((s) => s.view);
  const planK = useStore((s) => s.planK);
  const teamRoutes = useStore((s) => s.teamRoutes);

  // Mount MapLibre + the deck.gl overlay once. Degrades to a fallback panel
  // — rather than throwing and white-screening the whole dashboard — on
  // GPU-less / hardware-acceleration-disabled browsers.
  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;

    let map: MaplibreMap;
    try {
      map = new maplibregl.Map({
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
    } catch {
      // Belt-and-suspenders: some browsers report WebGL support but still
      // fail to create a context (driver/HW-accel quirks).
      mapRef.current?.remove();
      mapRef.current = null;
      overlayRef.current = null;
      // Genuine one-time error recovery (map init threw), not a render cascade.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMapAvailable(false);
      return;
    }

    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; layers updated below
  }, []);

  // Update deck.gl layers whenever hotspots, the active layer mode, the
  // patrol-plan highlight (mode + top-K), or team routes change.
  useEffect(() => {
    overlayRef.current?.setProps({
      layers: buildLayers(hotspots, activeLayer, view === "patrol", planK, teamRoutes),
    });
  }, [hotspots, activeLayer, view, planK, teamRoutes]);

  if (mapAvailable === false) {
    return (
      <div
        role="region"
        aria-label="Bengaluru congestion map unavailable"
        className="absolute inset-0 flex size-full flex-col items-center justify-center gap-2 rounded-lg border border-slate-4 bg-slate-1 p-8 text-center"
      >
        <span className="text-sm font-medium text-text-primary">
          This map needs WebGL.
        </span>
        <p className="max-w-sm text-xs leading-snug text-text-secondary">
          Enable hardware acceleration in your browser to view it. The rest of the
          dashboard is unaffected.
        </p>
      </div>
    );
  }

  return (
    <div className="relative size-full">
      <div
        ref={containerRef}
        role="application"
        aria-label="Bengaluru congestion map"
        className="absolute inset-0 size-full rounded-lg"
      />
      <Legend />
    </div>
  );
}
