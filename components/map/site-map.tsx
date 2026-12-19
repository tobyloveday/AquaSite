"use client";

// Interactive map (Leaflet + OpenStreetMap tiles, both free). Loaded in the
// browser only, since Leaflet needs `window`.

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { removeMapSafely } from "@/lib/leaflet-safe";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  title: string;
  // Popup body; built with DOM APIs, so text is never parsed as HTML.
  popup: (el: HTMLElement) => void;
};

type Props = {
  markers: MapMarker[];
  focusId?: string | null;
  className?: string;
  // Single-site maps zoom in closer.
  singleZoom?: number;
};

const UK_CENTRE: [number, number] = [54.3, -2.5];

function pinIcon(L: typeof import("leaflet")) {
  return L.divIcon({
    className: "",
    html: `<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M15 39s13-14.2 13-24A13 13 0 0 0 2 15c0 9.8 13 24 13 24z" fill="#124B6C" stroke="#fff" stroke-width="2"/>
      <circle cx="15" cy="15" r="5" fill="#8EC14D"/></svg>`,
    iconSize: [30, 40],
    iconAnchor: [15, 39],
    popupAnchor: [0, -34],
  });
}

export function SiteMap({ markers, focusId, className, singleZoom = 15 }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const markerRefs = useRef(new Map<string, import("leaflet").Marker>());
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  // Latest markers, so the map draws the right ones whichever finishes first:
  // loading Leaflet or loading the sites.
  const markersRef = useRef(markers);
  markersRef.current = markers;

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(containerRef.current, { zoomControl: true }).setView(UK_CENTRE, 6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      drawMarkers();
    })();
    return () => {
      cancelled = true;
      if (mapRef.current) removeMapSafely(mapRef.current);
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function drawMarkers() {
    const L = leafletRef.current, map = mapRef.current, layer = layerRef.current;
    if (!L || !map || !layer) return;
    const markers = markersRef.current;
    layer.clearLayers();
    markerRefs.current.clear();
    const icon = pinIcon(L);
    for (const m of markers) {
      const el = document.createElement("div");
      el.className = "site-popup";
      m.popup(el);
      const marker = L.marker([m.lat, m.lng], { icon, title: m.title }).bindPopup(el).addTo(layer);
      markerRefs.current.set(m.id, marker);
    }
    if (markers.length === 1) {
      map.setView([markers[0].lat, markers[0].lng], singleZoom);
    } else if (markers.length > 1) {
      map.fitBounds(L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number])), {
        padding: [40, 40],
        maxZoom: 13,
      });
    }
  }

  useEffect(drawMarkers, [markers]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focusId || !mapRef.current) return;
    const marker = markerRefs.current.get(focusId);
    if (!marker) return;
    mapRef.current.setView(marker.getLatLng(), Math.max(mapRef.current.getZoom(), 14));
    marker.openPopup();
  }, [focusId]);

  return <div ref={containerRef} className={className ?? "h-96 w-full rounded-lg"} />;
}
