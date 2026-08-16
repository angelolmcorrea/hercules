// Adapta um fix de GPS nativo (background-geolocation) pro mesmo formato que
// useRastreamento.ts já espera do navigator.geolocation.watchPosition — assim
// a lógica de filtragem/distância existente não precisa saber a origem do fix.
export function comoGeolocationPosition(
  latitude: number,
  longitude: number,
  accuracy: number | null,
  altitude: number | null,
): GeolocationPosition {
  const coords: GeolocationCoordinates = {
    latitude,
    longitude,
    accuracy: accuracy ?? 0,
    altitude: altitude ?? null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON() { return this; },
  };
  return { coords, timestamp: Date.now(), toJSON() { return this; } };
}
