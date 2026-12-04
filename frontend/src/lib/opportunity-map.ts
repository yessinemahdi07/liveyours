import type { CanonicalOpportunity } from "./contracts.ts";

export interface CityOpportunityPoint {
  key: string;
  city: string;
  country: string;
  coordinates: [number, number];
  opportunities: CanonicalOpportunity[];
}

export function buildCityPoints(opportunities: CanonicalOpportunity[]): CityOpportunityPoint[] {
  const points = new Map<string, CityOpportunityPoint>();
  for (const opportunity of opportunities) {
    const city = opportunity.location_city?.trim();
    const country = opportunity.country?.trim();
    const sourceUrl = opportunity.official_source_url?.trim();
    const latitude = opportunity.location_latitude;
    const longitude = opportunity.location_longitude;
    if (!city || !country || !isHttpsSource(sourceUrl) || typeof latitude !== "number" || typeof longitude !== "number"
      || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    const key = `${city.toLocaleLowerCase()}|${country.toLocaleLowerCase()}`;
    const point = points.get(key) ?? { key, city, country, coordinates: [longitude, latitude] as [number, number], opportunities: [] };
    point.opportunities.push(opportunity);
    points.set(key, point);
  }
  return [...points.values()].sort((a, b) => a.country.localeCompare(b.country) || a.city.localeCompare(b.city));
}

function isHttpsSource(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
