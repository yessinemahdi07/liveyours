import { useMemo, useState } from "react";
import { ExternalLink, MapPin, Minus, Plus, X } from "lucide-react";
import { ComposableMap, Geographies, Geography, Graticule, Marker, Sphere } from "react-simple-maps/core";
import { ZoomableGroup } from "react-simple-maps/zoom";
import world from "world-atlas/countries-110m.json";
import type { CanonicalOpportunity } from "../lib/contracts.ts";
import { OPPORTUNITY_CATEGORIES, type OpportunityCategoryId } from "../lib/opportunities.ts";
import { CYBERSECURITY_SPECIALTIES, filterOpportunitiesBySpecialty, type CybersecuritySpecialtyId } from "../lib/opportunity-specialties.ts";
import { buildCityClusters, buildCityPoints, fitMapToCityClusters } from "../lib/opportunity-map.ts";

interface Props {
  opportunities: CanonicalOpportunity[];
  selectedKinds: ReadonlySet<OpportunityCategoryId>;
  onSelectedKindsChange: (selected: Set<OpportunityCategoryId>) => void;
}

export default function GlobalOpportunityExplorer({ opportunities, selectedKinds, onSelectedKindsChange }: Props) {
  const [specialty, setSpecialty] = useState<CybersecuritySpecialtyId>("all");
  const [selectedClusterKey, setSelectedClusterKey] = useState("");
  const [manualMapView, setManualMapView] = useState<{ center: [number, number]; zoom: number } | null>(null);

  const specialtyFilteredOpportunities = useMemo(() => filterOpportunitiesBySpecialty(opportunities, specialty), [opportunities, specialty]);
  const kindFilteredOpportunities = useMemo(
    () => specialtyFilteredOpportunities.filter((opportunity) => opportunity.category_id !== null && selectedKinds.has(opportunity.category_id)),
    [specialtyFilteredOpportunities, selectedKinds],
  );
  const cityPoints = useMemo(() => buildCityPoints(kindFilteredOpportunities), [kindFilteredOpportunities]);
  const cityClusters = useMemo(() => buildCityClusters(cityPoints), [cityPoints]);
  const selectedCluster = cityClusters.find((cluster) => cluster.key === selectedClusterKey);
  const mapView = manualMapView ?? fitMapToCityClusters(cityClusters);

  const resetFiltersView = () => {
    setManualMapView(null);
    setSelectedClusterKey("");
  };

  return (
    <section aria-labelledby="world-map-heading" className="space-y-5 rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-[0_18px_50px_rgba(55,40,89,0.06)] sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Worldwide discovery</p>
          <h2 id="world-map-heading" className="mt-1 text-xl font-semibold text-[#211D2B]">Explore opportunities around the world</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#777181]">Browse global cybersecurity roles, graduate study and government programmes. Eligibility, visas and sponsorship are checked against each official call.</p>
        </div>
        <label className="block w-full text-xs font-semibold text-[#514B5E] sm:w-72">Cybersecurity track
          <select aria-label="Filter by cybersecurity specialty" value={specialty} onChange={(event) => { resetFiltersView(); setSpecialty(event.target.value as CybersecuritySpecialtyId); }} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
            {CYBERSECURITY_SPECIALTIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="rounded-2xl border border-[#EAE5F2] bg-[#FBFAFD] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <legend className="text-sm font-semibold text-[#342E40]">Choose opportunity types <span className="mt-0.5 block text-xs font-normal text-[#777181]">Filters update the map and the listings below.</span></legend>
          <div className="flex gap-2">
            <button type="button" onClick={() => { resetFiltersView(); onSelectedKindsChange(new Set(OPPORTUNITY_CATEGORIES.map((category) => category.id))); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">Select all</button>
            <button type="button" onClick={() => { resetFiltersView(); onSelectedKindsChange(new Set()); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">Clear</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {OPPORTUNITY_CATEGORIES.map((category) => (
            <label key={category.id} className={`flex min-h-10 items-center gap-2 rounded-xl border px-2.5 text-sm transition-colors motion-reduce:transition-none ${selectedKinds.has(category.id) ? "border-violet-200 bg-violet-50/70 text-[#342E40]" : "border-[#E5E9F4] bg-white text-[#696276] hover:border-violet-200 hover:bg-violet-50/50"}`}>
              <input type="checkbox" checked={selectedKinds.has(category.id)} onChange={(event) => { resetFiltersView(); const next = new Set(selectedKinds);
                if (event.target.checked) next.add(category.id); else next.delete(category.id);
                onSelectedKindsChange(next);
              }} className="h-4 w-4 accent-violet-700" />
              {category.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
        <div className="overflow-hidden rounded-3xl border border-[#E2E8F2] bg-[#F2F5FB] shadow-[0_14px_40px_rgba(42,55,94,0.09)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAF3] bg-white px-3 py-3 sm:px-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#342E40]"><MapPin size={16} className="text-violet-700" aria-hidden="true" /> Opportunity map</div>
              <p className="ml-6 mt-0.5 text-xs text-[#777181]">{cityPoints.length} confirmed cities · {cityClusters.reduce((sum, cluster) => sum + cluster.opportunities.length, 0)} opportunities</p>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Zoom in" onClick={() => setManualMapView((view) => { const current = view ?? fitMapToCityClusters(cityClusters); return { ...current, zoom: Math.min(10, current.zoom + 0.5) }; })} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Plus size={16} /></button>
              <button type="button" aria-label="Zoom out" onClick={() => setManualMapView((view) => { const current = view ?? fitMapToCityClusters(cityClusters); return { ...current, zoom: Math.max(1, current.zoom - 0.5) }; })} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Minus size={16} /></button>
              <button type="button" onClick={() => setManualMapView(fitMapToCityClusters(cityClusters))} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50">Fit locations</button>
              <button type="button" onClick={() => { setManualMapView({ center: [0, 6], zoom: 1 }); setSelectedClusterKey(""); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] hover:bg-violet-50">World</button>
            </div>
          </div>
          <div className="bg-[radial-gradient(ellipse_at_center,_#ffffff_0%,_#edf2fa_70%,_#e8edf7_100%)] p-2 sm:p-3">
            <ComposableMap role="group" aria-label="Pan and zoom world map with confirmed opportunity city locations" projection="geoEqualEarth" width={900} height={460} className="h-auto w-full touch-pan-y">
              <ZoomableGroup center={mapView.center} zoom={mapView.zoom} minZoom={1} maxZoom={10}
                filterZoomEvent={(event) => event.type !== "wheel" || (event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey}
                onMoveEnd={({ coordinates, zoom }) => setManualMapView({ center: coordinates ?? [0, 6], zoom: zoom ?? 1 })}>
                <Sphere fill="#F7F9FD" stroke="#D6DFEC" strokeWidth={0.8} />
                <Graticule stroke="#DEE5F0" strokeWidth={0.45} />
                <Geographies geography={world as never}>
                  {({ geographies }) => {
                    return (
                      <>
                        {geographies.map((geo) => <Geography key={geo.rsmKey} geography={geo} tabIndex={-1} fill="#DFE7F2" stroke="#FFFFFF" strokeWidth={0.7} />)}
                        {cityClusters.map((cluster) => (
                          <Marker key={cluster.key} coordinates={cluster.coordinates}>
                            <g role="button" tabIndex={0} aria-label={`${cluster.points.map((point) => `${point.city}, ${point.country}`).join("; ")}: ${cluster.opportunities.length} opportunities. Select to inspect providers and locations.`}
                              onClick={() => setSelectedClusterKey(cluster.key)}
                              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedClusterKey(cluster.key); } }}
                              className="cursor-pointer outline-none focus-visible:opacity-75">
                              <circle r={18} fill="#5978D8" opacity="0.14" />
                              <circle r={11} fill="#6844D8" stroke="white" strokeWidth={2.5} />
                              <text y={3.5} textAnchor="middle" fill="white" fontSize="9" fontWeight="700">{cluster.opportunities.length}</text>
                              <text y={-19} textAnchor="middle" fill="#303A58" fontSize="10" fontWeight="700" stroke="#F7F9FD" strokeWidth="3" paintOrder="stroke">{cluster.points.length > 1 ? `${cluster.points.length} nearby cities` : cluster.city}</text>
                            </g>
                          </Marker>
                        ))}
                        {selectedCluster && <Marker coordinates={selectedCluster.coordinates}><circle r={19} fill="none" stroke="#4169D3" strokeWidth={1.5} strokeDasharray="3 3" /></Marker>}
                      </>
                    );
                  }}
                </Geographies>
              </ZoomableGroup>
            </ComposableMap>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#EAE5F2] bg-white px-3 py-2.5 text-xs text-[#777181] sm:px-4">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-violet-700" />Confirmed city-level locations</span>
            <span>Nearby cities group at this zoom; select a point to see each provider and city.</span>
            <span>Drag or pinch to move · use controls to zoom</span>
          </div>
        </div>

        <aside aria-live="polite" className="space-y-3">
          <div className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{selectedCluster ? "Selected location group" : "Mapped opportunities"}</p>
                <h3 className="mt-1 text-lg font-semibold text-[#211D2B]">{selectedCluster ? (selectedCluster.points.length > 1 ? `${selectedCluster.points.length} nearby cities` : `${selectedCluster.city}, ${selectedCluster.country}`) : "Confirmed locations"}</h3>
              </div>
              {selectedCluster && <button type="button" aria-label="Clear selected location group" onClick={() => setSelectedClusterKey("")} className="rounded-lg p-1.5 text-[#777181] hover:bg-violet-50"><X size={16} /></button>}
            </div>
            <p className="mt-2 text-sm text-[#514B5E]">{selectedCluster ? `${selectedCluster.opportunities.length} mapped listing${selectedCluster.opportunities.length === 1 ? "" : "s"} across ${selectedCluster.points.length} confirmed city location${selectedCluster.points.length === 1 ? "" : "s"}.` : `${cityPoints.length} confirmed city locations · ${kindFilteredOpportunities.length - cityPoints.reduce((sum, point) => sum + point.opportunities.length, 0)} not pinned because a precise city location is unavailable.`}</p>
          </div>

          {selectedCluster ? (
            <ClusterDetails cluster={selectedCluster} />
          ) : (
            <LocationOverview clusters={cityClusters} onSelect={setSelectedClusterKey} />
          )}
        </aside>
      </div>

      {kindFilteredOpportunities.some((opportunity) => !opportunity.location_city || opportunity.location_latitude == null || opportunity.location_longitude == null) && (
        <section aria-label="Opportunities without confirmed city locations" className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
          <h3 className="font-semibold text-[#342E40]">Not pinned · city not confirmed</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {kindFilteredOpportunities.filter((opportunity) => !opportunity.location_city || opportunity.location_latitude == null || opportunity.location_longitude == null).map((opportunity) => <li key={opportunity.id} className="rounded-xl border border-[#EAE5F2] bg-white p-3">
              <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
              <p className="mt-1 text-xs text-[#777181]"><span className="font-semibold">Provider</span> · {opportunity.organization ?? "Not stated"}</p>
              <p className="mt-0.5 text-xs text-[#777181]"><span className="font-semibold">Location</span> · {[opportunity.location_city, opportunity.country].filter(Boolean).join(", ") || "Not specified"}</p>
            </li>)}
          </ul>
        </section>
      )}
    </section>
  );
}

function LocationOverview({ clusters, onSelect }: { clusters: ReturnType<typeof buildCityClusters>; onSelect: (key: string) => void }) {
  if (!clusters.length) return <div className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-4 text-sm leading-6 text-[#777181]">No approved opportunity has a confirmed city location yet. Country-only and remote opportunities stay unpinned until a city is verified.</div>;
  return <div className="max-h-[23rem] space-y-2 overflow-y-auto pr-1">
    {clusters.flatMap((cluster) => cluster.points.map((point) => <button key={point.key} type="button" onClick={() => onSelect(cluster.key)} className="w-full rounded-2xl border border-[#E4EAF4] bg-white p-3 text-left shadow-[0_2px_8px_rgba(38,53,86,0.035)] transition hover:border-violet-200 hover:shadow-[0_6px_18px_rgba(74,63,140,0.08)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">
      {point.opportunities.map((opportunity) => <div key={opportunity.id}>
        <p className="text-sm font-semibold text-[#302B3C]">{opportunity.title}</p>
        <p className="mt-1 text-xs text-[#696276]">Provider · <span className="font-medium text-[#403A4D]">{opportunity.organization || "Not stated"}</span></p>
        <p className="mt-0.5 text-xs text-[#696276]">Location · <span className="font-medium text-[#403A4D]">{point.city}, {point.country}</span></p>
      </div>)}
    </button>))}
  </div>;
}

function ClusterDetails({ cluster }: { cluster: ReturnType<typeof buildCityClusters>[number] }) {
  return (
    <div className="max-h-[23rem] space-y-3 overflow-y-auto pr-1">
      {cluster.points.map((point) => <div key={point.key} className="rounded-2xl border border-[#E4EAF4] bg-white p-3 shadow-[0_2px_8px_rgba(38,53,86,0.035)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#6B55B8]">{point.city}, {point.country}</p>
        {point.opportunities.map((opportunity) => <article key={opportunity.id} className="mt-2 border-t border-[#EEF1F7] pt-2">
          <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
          <p className="mt-1 text-xs text-[#777181]">Provider · {opportunity.organization ?? "Not stated"}</p>
          <p className="mt-0.5 text-xs text-[#777181]">Location · {point.city}, {point.country}</p>
          {opportunity.application_url && <a href={opportunity.application_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-800">Application page <ExternalLink size={12} aria-hidden="true" /></a>}
          {opportunity.official_source_url && <a href={opportunity.official_source_url} target="_blank" rel="noreferrer" className="mt-2 ml-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-800">Original post <ExternalLink size={12} aria-hidden="true" /></a>}
        </article>)}
      </div>)}
      <p className="text-[11px] text-[#777181]">City coordinates are matched from the post’s explicit city and country. OpenStreetMap contributors © ODbL.</p>
    </div>
  );
}
