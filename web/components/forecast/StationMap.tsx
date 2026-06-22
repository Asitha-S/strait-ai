"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MaplibreMap } from "maplibre-gl";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer } from "@deck.gl/layers";
import "maplibre-gl/dist/maplibre-gl.css";

import { useStore } from "@/lib/store";
import type { Hotspot } from "@/lib/types";
import { isWebGLAvailable } from "@/lib/webgl";
import { memberHotspots } from "@/lib/forecast";
import { sequentialRamp } from "@/lib/design/tokens";

export interface StationMapProps {
  hotspots: Hotspot[];
}

const BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
const BENGALURU_CENTER: [number, number] = [77.59, 12.97];
const INITIAL_ZOOM = 11;

// Match the Hotspots map (components/map/layers.ts): same meters scale AND the
// same pixel cap. Without radiusMaxPixels the meter-radii balloon when fitBounds
// zooms into a tight cluster, producing giant overlapping blobs.
const MIN_RADIUS_M = 40;
const MAX_RADIUS_M = 160;
const OUTLINE: [number, number, number, number] = [231, 236, 242, 60]; // faint text-primary outline

function memberLayer(members: Hotspot[]) {
  return new ScatterplotLayer<Hotspot>({
    id: "station-members",
    data: members,
    getPosition: (h) => [h.lng, h.lat],
    getRadius: (h) => MIN_RADIUS_M + (h.cis_100 / 100) * (MAX_RADIUS_M - MIN_RADIUS_M),
    radiusUnits: "meters",
    radiusMinPixels: 3,
    radiusMaxPixels: 40,
    getFillColor: (h) => [...sequentialRamp(h.cis_100 / 100), 230] as [number, number, number, number],
    getLineColor: OUTLINE,
    lineWidthMinPixels: 1,
    stroked: true,
    pickable: false,
  });
}

export default function StationMap({ hotspots }: StationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);

  const [webglSupported] = useState(isWebGLAvailable);
  const [mapAvailable, setMapAvailable] = useState(webglSupported);

  const selectedStation = useStore((s) => s.selectedStation);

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
      const overlay = new MapboxOverlay({ interleaved: true, layers: [] });
      map.addControl(overlay);
      mapRef.current = map;
      overlayRef.current = overlay;
    } catch {
      mapRef.current?.remove();
      mapRef.current = null;
      overlayRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMapAvailable(false);
      return;
    }
    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-plot the selected station's member hotspots; fly to fit them.
  useEffect(() => {
    const members = memberHotspots(hotspots, selectedStation);
    overlayRef.current?.setProps({ layers: [memberLayer(members)] });
    if (mapRef.current && members.length > 0) {
      const lats = members.map((m) => m.lat);
      const lngs = members.map((m) => m.lng);
      const bounds: [[number, number], [number, number]] = [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ];
      mapRef.current.fitBounds(bounds, { padding: 80, maxZoom: 13, duration: 600 });
    }
  }, [hotspots, selectedStation]);

  if (mapAvailable === false) {
    return (
      <div
        role="region"
        aria-label="Station map unavailable"
        className="absolute inset-0 flex size-full flex-col items-center justify-center gap-2 rounded-lg border border-slate-4 bg-slate-1 p-8 text-center"
      >
        <span className="text-sm font-medium text-text-primary">This map needs WebGL.</span>
        <p className="max-w-sm text-xs leading-snug text-text-secondary">
          Enable hardware acceleration to view it. The rest of the dashboard is unaffected.
        </p>
      </div>
    );
  }

  return (
    <div className="relative size-full">
      <div
        ref={containerRef}
        role="application"
        aria-label="Station hotspot map"
        className="absolute inset-0 size-full rounded-lg"
      />
    </div>
  );
}
