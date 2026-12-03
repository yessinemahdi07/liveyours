import { useMemo, useState } from "react";
import { geoCentroid } from "d3-geo";
import { ExternalLink, MapPin, Minus, Plus, Search, X } from "lucide-react";
import { ComposableMap, Geographies, Geography, Graticule, Marker, Sphere } from "react-simple-maps/core";
import { ZoomableGroup } from "react-simple-maps/zoom";
import world from "world-atlas/countries-110m.json";
import type { CanonicalOpportunity, RegisteredOpportunitySource } from "../lib/contracts.ts";
import {
  CYBERSECURITY_SPECIALTIES,
  filterOpportunitySources,
  filterOpportunitiesBySpecialty,
  getOpportunitySourceCycle,
  GLOBAL_OPPORTUNITY_SOURCES,
  normalizeCountryName,
  type CybersecuritySpecialtyId,
  type GlobalOpportunitySource,
  type OpportunitySourceGroup,
} from "../lib/global-opportunity-sources.ts";

interface Props {
  opportunities: CanonicalOpportunity[];
  registeredSources: RegisteredOpportunitySource[];
  onSaveSource: (source: GlobalOpportunitySource) => Promise<void>;
}

interface CountryPoint {
  country: string;
  coordinates: [number, number];
  opportunities: CanonicalOpportunity[];
  resources: GlobalOpportunitySource[];
}

function sourceMatchesSpecialty(source: GlobalOpportunitySource, specialty: CybersecuritySpecialtyId): boolean {
  return specialty === "all" || source.specialties.includes("all") || source.specialties.includes(specialty);
}

function groupCountryPoints(
  geographies: Array<{ properties?: Record<string, unknown>; geometry?: unknown }>,
  opportunities: CanonicalOpportunity[],
  resources: GlobalOpportunitySource[],
): CountryPoint[] {
  const countries = new Map<string, { country: string; coordinates: [number, number] }>();
  for (const geography of geographies) {
    const name = typeof geography.properties?.name === "string" ? geography.properties.name : null;
    const key = normalizeCountryName(name);
    if (!name || !key || !geography.geometry) continue;
    countries.set(key, { country: name, coordinates: geoCentroid(geography as never) as [number, number] });
  }

  const grouped = new Map<string, CountryPoint>();
  const pointFor = (name: string): CountryPoint | null => {
    const key = normalizeCountryName(name);
    const country = key ? countries.get(key) : undefined;
    if (!key || !country) return null;
    let point = grouped.get(key);
    if (!point) {
      point = { ...country, opportunities: [], resources: [] };
      grouped.set(key, point);
    }
    return point;
  };

  for (const opportunity of opportunities) {
    const point = opportunity.country ? pointFor(opportunity.country) : null;
    if (point) point.opportunities.push(opportunity);
  }
  for (const source of resources) {
    for (const country of source.destinationCountries ?? []) {
      const point = pointFor(country);
      if (point && !point.resources.some((existing) => existing.id === source.id)) point.resources.push(source);
    }
  }

  return [...grouped.values()].sort((a, b) => a.country.localeCompare(b.country));
}

export default function GlobalOpportunityExplorer({ opportunities, registeredSources, onSaveSource }: Props) {
  const [specialty, setSpecialty] = useState<CybersecuritySpecialtyId>("all");
  const [sourceGroup, setSourceGroup] = useState<"all" | OpportunitySourceGroup>("all");
  const [query, setQuery] = useState("");
  const [selectedCountry, setSelectedCountry] = useState("");
  const [busySource, setBusySource] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [mapView, setMapView] = useState<{ center: [number, number]; zoom: number }>({ center: [0, 6], zoom: 1 });

  const filteredOpportunities = useMemo(() => filterOpportunitiesBySpecialty(opportunities, specialty), [opportunities, specialty]);
  const filteredSources = useMemo(() => filterOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, { category: sourceGroup, specialty, query }), [sourceGroup, specialty, query]);
  const activeResources = useMemo(() => GLOBAL_OPPORTUNITY_SOURCES.filter((source) => sourceMatchesSpecialty(source, specialty)), [specialty]);
  const registeredUrls = new Set(registeredSources.map((source) => source.source_url?.trim().toLocaleLowerCase().replace(/\/+$/, ""))
    .filter((url): url is string => Boolean(url)));

  const saveSource = async (source: GlobalOpportunitySource) => {
    setBusySource(source.id);
    setSaveMessage("");
    try {
      await onSaveSource(source);
      setSaveMessage(`${source.name} saved to your source registry.`);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : `Could not save ${source.name}.`);
    } finally {
      setBusySource(null);
    }
  };

  return (
    <section aria-labelledby="world-map-heading" className="space-y-5 rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Worldwide discovery</p>
          <h2 id="world-map-heading" className="mt-1 text-xl font-semibold text-[#211D2B]">Explore opportunities around the world</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#777181]">Browse global cybersecurity roles, graduate study and government programmes. Eligibility, visas and sponsorship are checked against each official call.</p>
        </div>
        <label className="block w-full text-xs font-semibold text-[#514B5E] sm:w-72">Cybersecurity track
          <select aria-label="Filter by cybersecurity specialty" value={specialty} onChange={(event) => { setSpecialty(event.target.value as CybersecuritySpecialtyId); setSelectedCountry(""); }} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
            {CYBERSECURITY_SPECIALTIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
        <div className="overflow-hidden rounded-2xl border border-[#EAE5F2] bg-[#F7F4FB]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE5F2] bg-white/90 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#342E40]"><MapPin size={16} className="text-violet-700" aria-hidden="true" /> Interactive world map</div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Zoom in" onClick={() => setMapView((view) => ({ ...view, zoom: Math.min(5, view.zoom + 0.5) }))} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Plus size={16} /></button>
              <button type="button" aria-label="Zoom out" onClick={() => setMapView((view) => ({ ...view, zoom: Math.max(1, view.zoom - 0.5) }))} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Minus size={16} /></button>
              <button type="button" onClick={() => { setMapView({ center: [0, 6], zoom: 1 }); setSelectedCountry(""); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] hover:bg-violet-50">Reset</button>
            </div>
          </div>
          <div className="p-2 sm:p-3">
            <ComposableMap role="group" aria-label="Pan and zoom world map with opportunity and programme locations" projection="geoEqualEarth" width={900} height={460} className="h-auto w-full touch-pan-y">
              <ZoomableGroup center={mapView.center} zoom={mapView.zoom} minZoom={1} maxZoom={5}
                filterZoomEvent={(event) => event.type !== "wheel" || (event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey}
                onMoveEnd={({ coordinates, zoom }) => setMapView({ center: coordinates ?? [0, 6], zoom: zoom ?? 1 })}>
                <Sphere fill="#FCFBFE" stroke="#DDD6E8" strokeWidth={0.7} />
                <Graticule stroke="#EAE5F2" strokeWidth={0.45} />
                <Geographies geography={world as never}>
                  {({ geographies }) => {
                    const points = groupCountryPoints(geographies as never[], filteredOpportunities, activeResources);
                    const selected = points.find((point) => point.country === selectedCountry);
                    return (
                      <>
                        {geographies.map((geo) => <Geography key={geo.rsmKey} geography={geo} tabIndex={-1} fill="#E9E3F1" stroke="#FFFFFF" strokeWidth={0.55} />)}
                        {points.map((point) => (
                          <Marker key={point.country} coordinates={point.coordinates}>
                            <g role="button" tabIndex={0} aria-label={`${point.country}: ${point.opportunities.length} tracked opportunities, ${point.resources.length} official source references`}
                              onClick={() => setSelectedCountry(point.country)}
                              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedCountry(point.country); } }}
                              className="cursor-pointer outline-none focus-visible:opacity-75">
                              <circle r={point.opportunities.length ? 8 : 6} fill={point.opportunities.length ? "#7C3AED" : "#A78BFA"} stroke="white" strokeWidth={2} />
                              {(point.opportunities.length > 0 || point.resources.length > 0) && <text y={-12} textAnchor="middle" className="fill-[#342E40] text-[10px] font-bold">{point.opportunities.length || point.resources.length}</text>}
                            </g>
                          </Marker>
                        ))}
                        {selected && <Marker coordinates={selected.coordinates}><circle r={13} fill="none" stroke="#6D28D9" strokeWidth={1.5} strokeDasharray="2 2" /></Marker>}
                      </>
                    );
                  }}
                </Geographies>
              </ZoomableGroup>
            </ComposableMap>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#EAE5F2] bg-white px-3 py-2.5 text-xs text-[#777181] sm:px-4">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-violet-700" />Approved opportunities</span>
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-violet-300" />Official programme references</span>
            <span>Drag or pinch to move · use controls to zoom</span>
          </div>
        </div>

        <aside aria-live="polite" className="space-y-3">
          <div className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{selectedCountry ? "Selected destination" : "Worldwide snapshot"}</p>
                <h3 className="mt-1 text-lg font-semibold text-[#211D2B]">{selectedCountry || "Explore globally"}</h3>
              </div>
              {selectedCountry && <button type="button" aria-label="Clear selected destination" onClick={() => setSelectedCountry("")} className="rounded-lg p-1.5 text-[#777181] hover:bg-violet-50"><X size={16} /></button>}
            </div>
            <p className="mt-2 text-sm text-[#514B5E]">{selectedCountry ? "Destination information is country-level; each listing has its own eligibility and relocation rules." : `${filteredOpportunities.length} approved opportunities · ${activeResources.length} curated resources for this track`}</p>
          </div>

          {selectedCountry ? (
            <CountryDetails country={selectedCountry} opportunities={filteredOpportunities} resources={activeResources} />
          ) : (
            <div className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-4 text-sm leading-6 text-[#777181]">
              {filteredOpportunities.length === 0
                ? "No approved opportunities are on the map yet. Save a source, paste an announcement, review it, then promote it to your tracker. Global or unspecified locations stay in the list below instead of being pinned to an invented place."
                : "Choose a highlighted country to see its approved opportunities and relevant programme sources."}
            </div>
          )}
        </aside>
      </div>

      <section aria-labelledby="source-directory-heading" className="space-y-3 border-t border-[#F0EDF4] pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Curated source directory</p>
            <h3 id="source-directory-heading" className="mt-1 text-lg font-semibold text-[#211D2B]">Worldwide jobs, study and government programmes</h3>
            <p className="mt-1 text-sm text-[#777181]">Official links are saved as references. Only a validated RSS/Atom source is fetched; saving a link does not create automatic ingestion.</p>
          </div>
          <label className="block w-full text-xs font-semibold text-[#514B5E] sm:w-48">Source type
            <select aria-label="Filter source category" value={sourceGroup} onChange={(event) => setSourceGroup(event.target.value as "all" | OpportunitySourceGroup)} className="mt-1 min-h-10 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="all">All resources</option><option value="jobs">Jobs</option><option value="academic">Master’s, PhD & research</option><option value="government">Government programmes</option><option value="cybersecurity">Cybersecurity employers</option>
            </select>
          </label>
        </div>

        <label className="relative block">
          <Search size={16} className="absolute left-3 top-3.5 text-[#777181]" aria-hidden="true" />
          <input type="search" aria-label="Search worldwide resources" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search GRC, DFIR, SOC, cloud, scholarships, country…" className="min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white pl-9 pr-3 text-sm outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
        </label>
        {saveMessage && <p role="status" className="text-sm text-violet-800">{saveMessage}</p>}

        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredSources.map((source) => {
            const registryUrl = source.feedUrl ?? source.url;
            const alreadySaved = registeredUrls.has(registryUrl.trim().toLocaleLowerCase().replace(/\/+$/, ""));
            const cycle = getOpportunitySourceCycle(source);
            return (
              <li key={source.id} className="flex min-w-0 flex-col rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-violet-800">{source.group}</span>
                    <h4 className="mt-2 font-semibold text-[#211D2B]">{source.name}</h4>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${cycle.status === "open" ? "bg-emerald-50 text-emerald-800" : cycle.status === "closed" ? "bg-[#F4F1F8] text-[#6E697B]" : "bg-amber-50 text-amber-900"}`}>{cycle.label}</span>
                </div>
                <p className="mt-2 text-xs font-medium text-[#777181]">{source.region}</p>
                <p className="mt-2 flex-1 text-sm leading-5 text-[#514B5E]">{source.description}</p>
                <p className="mt-3 rounded-xl bg-[#F8F6FB] px-3 py-2 text-xs leading-5 text-[#514B5E]"><span className="font-semibold">Eligibility check: </span>{source.eligibilityNote}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50">Official source <ExternalLink size={13} aria-hidden="true" /></a>
                  <button type="button" disabled={alreadySaved || busySource === source.id} onClick={() => void saveSource(source)} className="min-h-9 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-55">{alreadySaved ? "Already saved" : busySource === source.id ? "Saving…" : source.feedUrl ? "Add feed" : "Save reference"}</button>
                </div>
              </li>
            );
          })}
        </ul>
        {filteredSources.length === 0 && <p className="rounded-2xl border border-dashed border-[#DCD5E7] p-5 text-sm text-[#777181]">No sources match those filters.</p>}
      </section>

      {filteredOpportunities.some((opportunity) => !normalizeCountryName(opportunity.country)) && (
        <section aria-label="Worldwide or unspecified opportunity locations" className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
          <h3 className="font-semibold text-[#342E40]">Global or location not specified</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {filteredOpportunities.filter((opportunity) => !normalizeCountryName(opportunity.country)).map((opportunity) => <li key={opportunity.id} className="rounded-xl border border-[#EAE5F2] bg-white p-3">
              <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
              <p className="mt-1 text-xs text-[#777181]">{opportunity.organization ?? "Organization not stated"} · {opportunity.country ?? "Country not specified"}</p>
            </li>)}
          </ul>
        </section>
      )}
    </section>
  );
}

function CountryDetails({ country, opportunities, resources }: { country: string; opportunities: CanonicalOpportunity[]; resources: GlobalOpportunitySource[] }) {
  const countryKey = normalizeCountryName(country);
  const countryOpportunities = opportunities.filter((opportunity) => normalizeCountryName(opportunity.country) === countryKey);
  const countryResources = resources.filter((source) => source.destinationCountries?.some((destination) => normalizeCountryName(destination) === countryKey));
  return (
    <div className="max-h-[23rem] space-y-3 overflow-y-auto pr-1">
      <div className="rounded-xl border border-[#EAE5F2] bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Approved opportunities</p>
        {countryOpportunities.length === 0 ? <p className="mt-1 text-sm text-[#777181]">No approved opportunity records in this country yet.</p> : countryOpportunities.map((opportunity) => <article key={opportunity.id} className="mt-2 border-t border-[#F0EDF4] pt-2">
          <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
          <p className="mt-1 text-xs text-[#777181]">{opportunity.organization ?? "Organization not stated"}</p>
          {opportunity.application_url && <a href={opportunity.application_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-800">Application page <ExternalLink size={12} aria-hidden="true" /></a>}
        </article>)}
      </div>
      <div className="rounded-xl border border-[#EAE5F2] bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Official programmes and source references</p>
        {countryResources.length === 0 ? <p className="mt-1 text-sm text-[#777181]">No curated programme references are pinned here; browse the full directory below.</p> : <ul className="mt-2 space-y-2">{countryResources.map((source) => <li key={source.id} className="border-t border-[#F0EDF4] pt-2">
          <a href={source.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-violet-800 hover:underline">{source.name}</a>
          <p className="mt-1 text-xs leading-5 text-[#777181]">{getOpportunitySourceCycle(source).label} · {source.eligibilityNote}</p>
        </li>)}</ul>}
      </div>
    </div>
  );
}

\n