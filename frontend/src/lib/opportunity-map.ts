import type { CanonicalOpportunity } from "./contracts.ts";

export interface CityOpportunityPoint {
  key: string;
  city: string;
  country: string;
  coordinates: [number, number];
  opportunities: CanonicalOpportunity[];
}

export interface CityOpportunityCluster {
  key: string;
  city: string;
  country: string;
  coordinates: [number, number];
  points: CityOpportunityPoint[];
  opportunities: CanonicalOpportunity[];
}

export interface OpportunityMapView {
  center: [number, number];
  zoom: number;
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

export function buildCityClusters(points: CityOpportunityPoint[], nearbyKm = 30): CityOpportunityCluster[] {
  const clusters: CityOpportunityCluster[] = [];
  for (const point of points) {
    const cluster = clusters.find((candidate) => candidate.country.toLocaleLowerCase() === point.country.toLocaleLowerCase()
      && distanceKm(candidate.coordinates, point.coordinates) <= nearbyKm);
    if (!cluster) {
      clusters.push({
        key: point.key,
        city: point.city,
        country: point.country,
        coordinates: [...point.coordinates],
        points: [point],
        opportunities: [...point.opportunities],
      });
      continue;
    }
    cluster.points.push(point);
    cluster.opportunities.push(...point.opportunities);
    const total = cluster.points.length;
    cluster.coordinates = [meanLongitude(cluster.points.map((entry) => entry.coordinates[0])),
      cluster.points.reduce((sum, entry) => sum + entry.coordinates[1], 0) / total];
    cluster.key = cluster.points.map((entry) => entry.key).join("+");
  }
  return clusters;
}

export function fitMapToCityClusters(clusters: CityOpportunityCluster[]): OpportunityMapView {
  if (!clusters.length) return { center: [0, 6], zoom: 1 };
  const center: [number, number] = [
    meanLongitude(clusters.map((cluster) => cluster.coordinates[0])),
    clusters.reduce((sum, cluster) => sum + cluster.coordinates[1], 0) / clusters.length,
  ];
  if (clusters.length === 1) return { center, zoom: 5 };
  const longitudeSpan = minimalLongitudeSpan(clusters.map((cluster) => cluster.coordinates[0]));
  const latitudeSpan = Math.max(...clusters.map((cluster) => cluster.coordinates[1]))
    - Math.min(...clusters.map((cluster) => cluster.coordinates[1]));
  const widestSpan = Math.max(longitudeSpan, latitudeSpan * 1.7, 8);
  const zoom = Math.max(1, Math.min(8, 260 / widestSpan));
  return { center, zoom };
}

function meanLongitude(longitudes: number[]): number {
  const radians = longitudes.map((longitude) => longitude * Math.PI / 180);
  const x = radians.reduce((sum, longitude) => sum + Math.cos(longitude), 0) / radians.length;
  const y = radians.reduce((sum, longitude) => sum + Math.sin(longitude), 0) / radians.length;
  return Math.atan2(y, x) * 180 / Math.PI;
}

function minimalLongitudeSpan(longitudes: number[]): number {
  const sorted = longitudes.map((longitude) => (longitude + 360) % 360).sort((a, b) => a - b);
  if (sorted.length < 2) return 0;
  let largestGap = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    const next = sorted[(index + 1) % sorted.length] + (index === sorted.length - 1 ? 360 : 0);
    largestGap = Math.max(largestGap, next - sorted[index]);
  }
  return 360 - largestGap;
}

function distanceKm(a: [number, number], b: [number, number]): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const [longitudeA, latitudeA] = a.map(radians);
  const [longitudeB, latitudeB] = b.map(radians);
  const latitudeDelta = latitudeB - latitudeA;
  const longitudeDelta = longitudeB - longitudeA;
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitudeA) * Math.cos(latitudeB) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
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
