import { useMemo, useState } from "react";
import { ExternalLink, MapPin, Minus, Plus, X } from "lucide-react";
import { ComposableMap, Geographies, Geography, Graticule, Marker, Sphere } from "react-simple-maps/core";
import { ZoomableGroup } from "react-simple-maps/zoom";
import world from "world-atlas/countries-110m.json";
import type { CanonicalOpportunity } from "../lib/contracts.ts";
import { OPPORTUNITY_CATEGORIES, type OpportunityCategoryId } from "../lib/opportunities.ts";
import { CYBERSECURITY_SPECIALTIES, filterOpportunitiesBySpecialty, type CybersecuritySpecialtyId } from "../lib/opportunity-specialties.ts";
import { buildCityPoints } from "../lib/opportunity-map.ts";

interface Props {
  opportunities: CanonicalOpportunity[];
}

export default function GlobalOpportunityExplorer({ opportunities }: Props) {
  const [specialty, setSpecialty] = useState<CybersecuritySpecialtyId>("all");
  const [selectedKinds, setSelectedKinds] = useState<Set<OpportunityCategoryId>>(() => new Set(OPPORTUNITY_CATEGORIES.map((category) => category.id)));
  const [selectedCityKey, setSelectedCityKey] = useState("");
  const [mapView, setMapView] = useState<{ center: [number, number]; zoom: number }>({ center: [0, 6], zoom: 1 });

  const specialtyFilteredOpportunities = useMemo(() => filterOpportunitiesBySpecialty(opportunities, specialty), [opportunities, specialty]);
  const kindFilteredOpportunities = useMemo(
    () => specialtyFilteredOpportunities.filter((opportunity) => opportunity.category_id !== null && selectedKinds.has(opportunity.category_id)),
    [specialtyFilteredOpportunities, selectedKinds],
  );
  const cityPoints = useMemo(() => buildCityPoints(kindFilteredOpportunities), [kindFilteredOpportunities]);
  const selectedPoint = cityPoints.find((point) => point.key === selectedCityKey);

  return (
    <section aria-labelledby="world-map-heading" className="space-y-5 rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-[0_18px_50px_rgba(55,40,89,0.06)] sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Worldwide discovery</p>
          <h2 id="world-map-heading" className="mt-1 text-xl font-semibold text-[#211D2B]">Explore opportunities around the world</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#777181]">Browse global cybersecurity roles, graduate study and government programmes. Eligibility, visas and sponsorship are checked against each official call.</p>
        </div>
        <label className="block w-full text-xs font-semibold text-[#514B5E] sm:w-72">Cybersecurity track
          <select aria-label="Filter by cybersecurity specialty" value={specialty} onChange={(event) => { setSpecialty(event.target.value as CybersecuritySpecialtyId); setSelectedCityKey(""); }} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
            {CYBERSECURITY_SPECIALTIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="rounded-2xl border border-[#EAE5F2] bg-[#FBFAFD] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <legend className="text-sm font-semibold text-[#342E40]">Choose opportunity types</legend>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSelectedKinds(new Set(OPPORTUNITY_CATEGORIES.map((category) => category.id)))} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50">Select all</button>
            <button type="button" onClick={() => setSelectedKinds(new Set())} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] hover:bg-white">Clear</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {OPPORTUNITY_CATEGORIES.map((category) => (
            <label key={category.id} className="flex min-h-10 items-center gap-2 rounded-xl border border-transparent bg-white px-2.5 text-sm text-[#393443] transition-colors hover:border-violet-100 hover:bg-violet-50/50 motion-reduce:transition-none">
              <input type="checkbox" checked={selectedKinds.has(category.id)} onChange={(event) => setSelectedKinds((current) => {
                const next = new Set(current);
                if (event.target.checked) next.add(category.id); else next.delete(category.id);
                return next;
              })} className="h-4 w-4 accent-violet-700" />
              {category.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
        <div className="overflow-hidden rounded-3xl border border-[#EAE5F2] bg-[#F7F4FB] shadow-[0_12px_32px_rgba(55,40,89,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE5F2] bg-white/90 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#342E40]"><MapPin size={16} className="text-violet-700" aria-hidden="true" /> Interactive world map</div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Zoom in" onClick={() => setMapView((view) => ({ ...view, zoom: Math.min(5, view.zoom + 0.5) }))} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Plus size={16} /></button>
              <button type="button" aria-label="Zoom out" onClick={() => setMapView((view) => ({ ...view, zoom: Math.max(1, view.zoom - 0.5) }))} className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD5E7] text-[#514B5E] hover:bg-violet-50"><Minus size={16} /></button>
              <button type="button" onClick={() => { setMapView({ center: [0, 6], zoom: 1 }); setSelectedCityKey(""); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] hover:bg-violet-50">Reset</button>
            </div>
          </div>
          <div className="p-2 sm:p-3">
            <ComposableMap role="group" aria-label="Pan and zoom world map with confirmed opportunity city locations" projection="geoEqualEarth" width={900} height={460} className="h-auto w-full touch-pan-y">
              <ZoomableGroup center={mapView.center} zoom={mapView.zoom} minZoom={1} maxZoom={5}
                filterZoomEvent={(event) => event.type !== "wheel" || (event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey}
                onMoveEnd={({ coordinates, zoom }) => setMapView({ center: coordinates ?? [0, 6], zoom: zoom ?? 1 })}>
                <Sphere fill="#FCFBFE" stroke="#DDD6E8" strokeWidth={0.7} />
                <Graticule stroke="#EAE5F2" strokeWidth={0.45} />
                <Geographies geography={world as never}>
                  {({ geographies }) => {
                    return (
                      <>
                        {geographies.map((geo) => <Geography key={geo.rsmKey} geography={geo} tabIndex={-1} fill="#E9E3F1" stroke="#FFFFFF" strokeWidth={0.55} />)}
                        {cityPoints.map((point) => (
                          <Marker key={point.key} coordinates={point.coordinates}>
                            <g role="button" tabIndex={0} aria-label={`${point.city}, ${point.country}: ${point.opportunities.length} reviewed opportunities`}
                              onClick={() => setSelectedCityKey(point.key)}
                              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedCityKey(point.key); } }}
                              className="cursor-pointer outline-none focus-visible:opacity-75">
                              <circle r={8} fill="#7C3AED" stroke="white" strokeWidth={2} />
                              <text y={-12} textAnchor="middle" className="fill-[#342E40] text-[10px] font-bold">{point.opportunities.length}</text>
                            </g>
                          </Marker>
                        ))}
                        {selectedPoint && <Marker coordinates={selectedPoint.coordinates}><circle r={13} fill="none" stroke="#6D28D9" strokeWidth={1.5} strokeDasharray="2 2" /></Marker>}
                      </>
                    );
                  }}
                </Geographies>
              </ZoomableGroup>
            </ComposableMap>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#EAE5F2] bg-white px-3 py-2.5 text-xs text-[#777181] sm:px-4">
            <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-violet-700" />Reviewed postings geocoded to a city</span>
            <span>Reference links are listed below and never create map pins.</span>
            <span>Drag or pinch to move · use controls to zoom</span>
          </div>
        </div>

        <aside aria-live="polite" className="space-y-3">
          <div className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{selectedPoint ? "Selected city" : "Worldwide snapshot"}</p>
                <h3 className="mt-1 text-lg font-semibold text-[#211D2B]">{selectedPoint ? `${selectedPoint.city}, ${selectedPoint.country}` : "Explore globally"}</h3>
              </div>
              {selectedPoint && <button type="button" aria-label="Clear selected city" onClick={() => setSelectedCityKey("")} className="rounded-lg p-1.5 text-[#777181] hover:bg-violet-50"><X size={16} /></button>}
            </div>
            <p className="mt-2 text-sm text-[#514B5E]">{selectedPoint ? `${selectedPoint.opportunities.length} reviewed posting${selectedPoint.opportunities.length === 1 ? "" : "s"} mapped to this city.` : `${cityPoints.length} confirmed city locations · ${kindFilteredOpportunities.length - cityPoints.reduce((sum, point) => sum + point.opportunities.length, 0)} opportunities not pinned because a precise city location is unavailable.`}</p>
          </div>

          {selectedPoint ? (
            <CityDetails point={selectedPoint} />
          ) : (
            <div className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-4 text-sm leading-6 text-[#777181]">
              {cityPoints.length === 0
                ? "No reviewed opportunity has a confirmed city location yet. Automated feed posts appear here after extraction, your review, and a unique city match. Country-only and remote opportunities stay unpinned."
                : "Choose a city marker to see the reviewed postings and their original links."}
            </div>
          )}
        </aside>
      </div>

      {kindFilteredOpportunities.some((opportunity) => !opportunity.location_city || opportunity.location_latitude == null || opportunity.location_longitude == null) && (
        <section aria-label="Opportunities without confirmed city locations" className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
          <h3 className="font-semibold text-[#342E40]">Not pinned · city not confirmed</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {kindFilteredOpportunities.filter((opportunity) => !opportunity.location_city || opportunity.location_latitude == null || opportunity.location_longitude == null).map((opportunity) => <li key={opportunity.id} className="rounded-xl border border-[#EAE5F2] bg-white p-3">
              <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
              <p className="mt-1 text-xs text-[#777181]">{opportunity.organization ?? "Organization not stated"} · {[opportunity.location_city, opportunity.country].filter(Boolean).join(", ") || "Location not specified"}</p>
            </li>)}
          </ul>
        </section>
      )}
    </section>
  );
}

function CityDetails({ point }: { point: ReturnType<typeof buildCityPoints>[number] }) {
  return (
    <div className="max-h-[23rem] space-y-3 overflow-y-auto pr-1">
      <div className="rounded-xl border border-[#EAE5F2] bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Reviewed posts in {point.city}</p>
        {point.opportunities.map((opportunity) => <article key={opportunity.id} className="mt-2 border-t border-[#F0EDF4] pt-2">
          <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
          <p className="mt-1 text-xs text-[#777181]">{opportunity.organization ?? "Organization not stated"}</p>
          {opportunity.application_url && <a href={opportunity.application_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-800">Application page <ExternalLink size={12} aria-hidden="true" /></a>}
          {opportunity.official_source_url && <a href={opportunity.official_source_url} target="_blank" rel="noreferrer" className="mt-2 ml-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-800">Original post <ExternalLink size={12} aria-hidden="true" /></a>}
        </article>)}
      </div>
      <p className="text-[11px] text-[#777181]">City coordinates are matched from the post’s explicit city and country. OpenStreetMap contributors © ODbL.</p>
    </div>
  );
}
