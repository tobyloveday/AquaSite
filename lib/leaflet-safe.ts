import type { Map as LeafletMap } from "leaflet";

// Removing a Leaflet map while it's mid zoom animation (e.g. tapping the nav
// bar straight after the map opens) makes Leaflet throw when the animation's
// timer fires. Its end-of-zoom handler does nothing once _animatingZoom is
// false, so clear that and remove the map straight away.
export function removeMapSafely(map: LeafletMap) {
  const m = map as LeafletMap & { _animatingZoom?: boolean };
  m.stop();
  m._animatingZoom = false;
  m.off();
  m.remove();
}
