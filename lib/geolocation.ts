// The phone's current position, as accurately as it can get it.
export function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0,
    });
  });
}

// Phone GPS worse than this gets a warning before it's used.
export const POOR_ACCURACY_M = 50;

export function positionErrorMessage(e: unknown): string {
  const code = (e as GeolocationPositionError)?.code;
  return code === 1
    ? "Location permission was blocked. Allow location for this site in your browser settings, or type a grid reference instead."
    : code === 3
      ? "Couldn't get a GPS fix in time. Try again outside, or type a grid reference."
      : "Couldn't get your location. Try again, or type a grid reference.";
}
