// Current weather at a site from the Met Office Weather DataHub (Global Spot,
// hourly site-specific forecast), turned into one of the visit's weather
// options plus a short summary for the person on site.
import { GROUND_OPTIONS, WEATHER_OPTIONS } from "@/lib/site-notes";

type WeatherOption = (typeof WEATHER_OPTIONS)[number];
type GroundOption = (typeof GROUND_OPTIONS)[number];

const MET_OFFICE_HOURLY = "https://data.hub.api.metoffice.gov.uk/sitespecific/v0/point/hourly";

// Met Office significant weather codes (DataPoint/DataHub code table).
const CODE_NAMES: Record<number, string> = {
  0: "Clear night",
  1: "Sunny",
  2: "Partly cloudy",
  3: "Partly cloudy",
  5: "Mist",
  6: "Fog",
  7: "Cloudy",
  8: "Overcast",
  9: "Light rain showers",
  10: "Light rain showers",
  11: "Drizzle",
  12: "Light rain",
  13: "Heavy rain showers",
  14: "Heavy rain showers",
  15: "Heavy rain",
  16: "Sleet showers",
  17: "Sleet showers",
  18: "Sleet",
  19: "Hail showers",
  20: "Hail showers",
  21: "Hail",
  22: "Light snow showers",
  23: "Light snow showers",
  24: "Light snow",
  25: "Heavy snow showers",
  26: "Heavy snow showers",
  27: "Heavy snow",
  28: "Thunder showers",
  29: "Thunder showers",
  30: "Thunder",
};

export type HourForecast = {
  time: string;
  screenTemperature?: number;
  windSpeed10m?: number; // m/s
  windGustSpeed10m?: number; // m/s
  probOfPrecipitation?: number; // %
  significantWeatherCode?: number;
  minScreenAirTemp?: number;
  precipitationRate?: number; // mm/h
  totalSnowAmount?: number; // mm
  screenRelativeHumidity?: number; // %
};

const mph = (ms: number) => Math.round(ms * 2.23694);

// Picks the dropdown option that best describes one hour of forecast.
export function weatherOption(h: HourForecast): WeatherOption {
  const code = h.significantWeatherCode ?? -1;
  const temp = h.screenTemperature;
  const gust = h.windGustSpeed10m ?? 0;

  // Weather that matters most on site comes first.
  if (code >= 28) return "Thunderstorms";
  if (code >= 22) return "Snow";
  if (code >= 16) return "Sleet / hail";
  if (mph(gust) >= 45) return "Strong winds / gales";
  if (code >= 13) return "Heavy rain";
  if (code === 12) return "Light rain";
  if (code === 11) return "Drizzle";
  if (code === 9 || code === 10) return "Light showers";
  if (code === 5 || code === 6) return "Fog / mist";

  // Dry from here on.
  if (temp !== undefined && temp <= 0) return "Frost / ice";
  if (mph(gust) >= 30) return "Windy";
  if (temp !== undefined && temp >= 25) return "Hot";
  if (temp !== undefined && temp <= 4) return "Cold";
  if (code === 1) return "Dry, sunny";
  if (code === 0 || code === 2 || code === 3) return "Dry, bright";
  if (code === 7) return "Cloudy";
  return "Dry, overcast";
}

// A best guess at the ground from the weather now. The forecast doesn't
// include rain already fallen, so the person on site should check it.
export function groundOption(h: HourForecast): GroundOption {
  const code = h.significantWeatherCode ?? -1;
  const minTemp = Math.min(h.screenTemperature ?? 99, h.minScreenAirTemp ?? 99);
  if ((code >= 22 && code <= 27) || (h.totalSnowAmount ?? 0) > 0) return "Snow covered";
  if (minTemp <= 0) return "Frozen";
  if ((code >= 12 && code <= 15) || code >= 28 || (h.precipitationRate ?? 0) >= 4) return "Wet";
  if ((code >= 9 && code <= 11) || (code >= 16 && code <= 21)) return "Damp";
  if (code === 5 || code === 6 || (h.screenRelativeHumidity ?? 0) >= 95) return "Damp";
  return "Dry / firm";
}

export function weatherSummary(h: HourForecast): string {
  const parts: string[] = [];
  const name = CODE_NAMES[h.significantWeatherCode ?? -1];
  if (name) parts.push(name);
  if (h.screenTemperature !== undefined) parts.push(`${Math.round(h.screenTemperature)}°C`);
  if (h.windSpeed10m !== undefined) {
    let wind = `wind ${mph(h.windSpeed10m)} mph`;
    if (h.windGustSpeed10m !== undefined) wind += `, gusts ${mph(h.windGustSpeed10m)} mph`;
    parts.push(wind);
  }
  if (h.probOfPrecipitation !== undefined) parts.push(`${Math.round(h.probOfPrecipitation)}% chance of rain`);
  return parts.join(" · ");
}

// The forecast hour that covers `now`: the latest one at or before it.
export function currentHour(series: HourForecast[], now = Date.now()): HourForecast | null {
  let best: HourForecast | null = null;
  for (const h of series) {
    const t = Date.parse(h.time);
    if (Number.isNaN(t)) continue;
    if (t <= now) best = h;
    else {
      if (!best) best = h;
      break;
    }
  }
  return best;
}

export type SiteWeather = { option: WeatherOption; ground: GroundOption; summary: string; time: string };

export class WeatherError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function fetchSiteWeather(lat: number, lng: number, apiKey: string): Promise<SiteWeather> {
  const url = new URL(MET_OFFICE_HOURLY);
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lng.toFixed(4));
  url.searchParams.set("excludeParameterMetadata", "true");
  url.searchParams.set("includeLocationName", "false");

  const res = await fetch(url, {
    headers: { apikey: apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res) throw new WeatherError("Couldn't reach the Met Office.", 502);
  if (res.status === 401 || res.status === 403) throw new WeatherError("The Met Office key was refused.", 502);
  if (res.status === 429) throw new WeatherError("Met Office daily limit reached.", 503);
  if (!res.ok) throw new WeatherError(`Met Office error (${res.status}).`, 502);

  const data = (await res.json().catch(() => null)) as {
    features?: { properties?: { timeSeries?: HourForecast[] } }[];
  } | null;
  const series = data?.features?.[0]?.properties?.timeSeries ?? [];
  const hour = currentHour(series);
  if (!hour) throw new WeatherError("No forecast for this site.", 502);
  return { option: weatherOption(hour), ground: groundOption(hour), summary: weatherSummary(hour), time: hour.time };
}
