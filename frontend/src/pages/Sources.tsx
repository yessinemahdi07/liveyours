import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { OpportunitySourceRun, RegisteredOpportunitySource } from "../lib/contracts";
import { chunkCuratedOpportunitySources, findUnregisteredOpportunitySources, GLOBAL_OPPORTUNITY_SOURCES, toRegistryPayload } from "../lib/global-opportunity-sources";
import { OPPORTUNITY_CATEGORIES } from "../lib/opportunities";
import SectionArtwork from "../components/SectionArtwork";

const SOURCE_CATEGORIES: RegisteredOpportunitySource["source_category"][] = ["university", "research", "employer", "job_board", "scholarship", "linkedin", "other"];
const inputClass = "mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal text-[#211D2B] outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100";

function idempotencyKey() { return window.crypto.randomUUID(); }

export default function Sources() {
  const [sources, setSources] = useState<RegisteredOpportunitySource[]>([]);
  const [sourceQuery, setSourceQuery] = useState("");
  const [sourceKind, setSourceKind] = useState<"all" | "feeds" | "manual">("all");
  const [runs, setRuns] = useState<Record<number, OpportunitySourceRun[]>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<RegisteredOpportunitySource["source_type"]>("rss");
  const [url, setUrl] = useState("");
  const [category, setCategory] = useState<RegisteredOpportunitySource["source_category"]>("other");
  const [country, setCountry] = useState("");
  const [scope, setScope] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [maxEntries, setMaxEntries] = useState(25);
  const [refreshMinutes, setRefreshMinutes] = useState(360);
  const [categoryIds, setCategoryIds] = useState<RegisteredOpportunitySource["category_ids"]>([]);

  const normalizedQuery = sourceQuery.trim().toLocaleLowerCase();
  const filteredSources = sources.filter((source) => {
    if (sourceKind === "feeds" && source.source_type === "manual") return false;
    if (sourceKind === "manual" && source.source_type !== "manual") return false;
    if (!normalizedQuery) return true;
    return [source.name, source.source_url, source.source_category, source.country, source.geographic_scope, ...source.category_ids]
      .filter(Boolean).join(" ").toLocaleLowerCase().includes(normalizedQuery);
  });

  async function loadSources() {
    const result = await api.getOpportunitySources();
    setSources(result.sources);
    const missing = findUnregisteredOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, result.sources);
    if (missing.length) {
      let created = 0;
      for (const group of chunkCuratedOpportunitySources(missing.map(toRegistryPayload))) {
        created += (await api.importCuratedOpportunitySources(group)).created_count;
      }
      if (created) {
        const refreshed = await api.getOpportunitySources();
        setSources(refreshed.sources);
        setNotice(`${created} curated sources added to your registry. Manual links remain references and are never fetched.`);
      }
    }
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      loadSources().catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load your source registry.");
      }).finally(() => { if (active) setLoading(false); });
    });
    return () => { active = false; };
  }, []);

  function resetForm() {
    setName(""); setType("rss"); setUrl(""); setCategory("other"); setCountry(""); setScope("");
    setEnabled(true); setMaxEntries(25); setRefreshMinutes(360); setCategoryIds([]); setEditingId(null);
  }

  function edit(source: RegisteredOpportunitySource) {
    setEditingId(source.id); setName(source.name); setType(source.source_type); setUrl(source.source_url ?? "");
    setCategory(source.source_category); setCountry(source.country ?? ""); setScope(source.geographic_scope ?? "");
    setEnabled(source.enabled); setMaxEntries(source.ingestion_config.max_entries);
    setRefreshMinutes(source.ingestion_config.refresh_interval_minutes ?? 360); setCategoryIds(source.category_ids);
    document.getElementById("source-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusyId(editingId ?? -1);
    const payload = { name: name.trim(), source_type: type, source_url: url.trim() || null, source_category: category,
      geographic_scope: scope.trim() || null, country: country.trim() || null, enabled, category_ids: categoryIds,
      max_entries: maxEntries, refresh_interval_minutes: refreshMinutes };
    try {
      if (editingId !== null) {
        const current = sources.find((source) => source.id === editingId);
        if (!current) throw new Error("This source is no longer available. Refresh the page.");
        await api.updateOpportunitySource({ ...current, ...payload });
      } else await api.createOpportunitySource(payload);
      resetForm(); await loadSources(); setNotice(editingId === null ? "Source saved." : "Source updated.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the source."); }
    finally { setBusyId(null); }
  }

  async function update(source: RegisteredOpportunitySource, changes: Partial<RegisteredOpportunitySource>, success: string) {
    setBusyId(source.id); setError(""); setNotice("");
    try { await api.updateOpportunitySource({ ...source, ...changes }); await loadSources(); setNotice(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this source."); }
    finally { setBusyId(null); }
  }

  async function checkFeed(source: RegisteredOpportunitySource) {
    setBusyId(source.id); setError(""); setNotice(`Checking ${source.name}…`);
    try {
      const result = await api.ingestOpportunitySource(source.id, idempotencyKey());
      const history = await api.getOpportunitySourceRuns(source.id);
      setRuns((current) => ({ ...current, [source.id]: history.runs }));
      setNotice(`${result.run.created_count} candidate${result.run.created_count === 1 ? "" : "s"} added for review; ${result.run.duplicate_count} duplicates skipped.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not check this source."); setNotice(""); }
    finally { setBusyId(null); }
  }

  async function loadHistory(sourceId: number) {
    try { const history = await api.getOpportunitySourceRuns(sourceId); setRuns((current) => ({ ...current, [sourceId]: history.runs })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load source history."); }
  }

  const enabledCount = sources.filter((source) => source.enabled).length;
  const feedCount = sources.filter((source) => source.source_type !== "manual").length;

  return <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 md:px-8 md:py-9">
    <header className="flex flex-wrap items-end justify-between gap-4 rounded-[1.75rem] border border-[#EAE5F2] border-t-4 border-t-violet-600 bg-white px-5 py-5 shadow-[0_14px_40px_rgba(55,40,89,0.06)] sm:px-7 sm:py-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Opportunity discovery</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-[#211D2B]">Source library</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#777181]">Search and manage registered feeds and saved references. This library loads only when you open it.</p></div>
      <SectionArtwork variant="sources" compact />
      <Link to="/opportunities" className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-800 active:scale-[0.98] motion-reduce:transition-none">Back to opportunities</Link>
    </header>
    {(error || notice) && <div role={error ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-violet-100 bg-violet-50 text-violet-900"}`}>{error || notice}</div>}
    <section aria-label="Source library summary" className="grid gap-3 sm:grid-cols-3">
      {[{ label: "Saved sources", value: sources.length }, { label: "Enabled", value: enabledCount }, { label: "Public feeds", value: feedCount }].map((item) => <div key={item.label} className="rounded-2xl border border-[#EAE5F2] bg-white px-4 py-3 shadow-[0_5px_20px_rgba(55,40,89,0.04)]"><p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">{item.label}</p><p className="mt-1 text-2xl font-semibold tracking-tight text-[#211D2B]">{item.value}</p></div>)}
    </section>
    <section id="source-form" className="rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-[0_12px_32px_rgba(55,40,89,0.05)] sm:p-6">
      <h2 className="mb-4 text-xl font-semibold text-[#211D2B]">{editingId === null ? "Add a source" : "Edit source"}</h2>
      <form onSubmit={(event) => void save(event)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold text-[#514B5E]">Source name<input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} placeholder="University opportunities" className={inputClass} /></label>
        <label className="text-xs font-semibold text-[#514B5E]">Source type<select value={type} onChange={(event) => setType(event.target.value as RegisteredOpportunitySource["source_type"])} className={inputClass}><option value="rss">Public RSS feed</option><option value="atom">Public Atom feed</option><option value="manual">Manual link or pasted source</option></select></label>
        <label className="text-xs font-semibold text-[#514B5E]">{type === "manual" ? "Reference URL (optional)" : "Feed URL"}<input required={type !== "manual"} type="url" maxLength={2048} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.org/opportunities.xml" className={inputClass} /></label>
        <label className="text-xs font-semibold text-[#514B5E]">Source category<select value={category} onChange={(event) => setCategory(event.target.value as RegisteredOpportunitySource["source_category"])} className={inputClass}>{SOURCE_CATEGORIES.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}</select></label>
        <label className="text-xs font-semibold text-[#514B5E]">Country<input maxLength={100} value={country} onChange={(event) => setCountry(event.target.value)} placeholder="Optional" className={inputClass} /></label>
        <label className="text-xs font-semibold text-[#514B5E]">Geographic scope<input maxLength={160} value={scope} onChange={(event) => setScope(event.target.value)} placeholder="Global, Europe, North Africa…" className={inputClass} /></label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-[#514B5E]"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="h-4 w-4 accent-violet-700" />Source enabled</label>
        {type !== "manual" && <><label className="text-xs font-semibold text-[#514B5E]">Maximum entries per check (1–25)<input type="number" min={1} max={25} value={maxEntries} onChange={(event) => setMaxEntries(Number(event.target.value))} className={inputClass} /></label><label className="text-xs font-semibold text-[#514B5E]">Scheduled refresh<select value={refreshMinutes} onChange={(event) => setRefreshMinutes(Number(event.target.value))} className={inputClass}><option value={60}>Every hour</option><option value={360}>Every 6 hours</option><option value={1440}>Daily</option><option value={10080}>Weekly</option></select></label></>}
        <fieldset className="sm:col-span-2 lg:col-span-3"><legend className="text-xs font-semibold text-[#514B5E]">Opportunity categories</legend><div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{OPPORTUNITY_CATEGORIES.map((item) => <label key={item.id} className="flex min-h-8 items-center gap-2 text-xs text-[#514B5E]"><input type="checkbox" checked={categoryIds.includes(item.id)} onChange={(event) => setCategoryIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} className="h-4 w-4 accent-violet-700" />{item.label}</label>)}</div></fieldset>
        <p className="rounded-xl bg-[#F8F6FB] px-3 py-2 text-xs leading-5 text-[#777181] sm:col-span-2 lg:col-span-3">Supabase Cron checks due feeds every minute; each source follows its own refresh interval. Results are saved for review, with response-size, entry, redirect and timeout limits. No application is submitted, and manual sources are never fetched.</p>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3"><button type="submit" disabled={busyId !== null} className="min-h-11 rounded-xl bg-violet-700 px-5 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50">{busyId === -1 ? "Saving…" : editingId === null ? "Add source" : "Save changes"}</button>{editingId !== null && <button type="button" onClick={resetForm} className="min-h-11 rounded-xl border border-[#DCD5E7] px-4 text-sm font-semibold text-[#514B5E]">Cancel</button>}</div>
      </form>
    </section>
    <section className="space-y-4" aria-labelledby="registry-heading">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="registry-heading" className="text-xl font-semibold tracking-tight text-[#211D2B]">Registered sources</h2><p className="mt-1 text-sm text-[#777181]">{filteredSources.length} shown of {sources.length} · Feed results enter review before promotion.</p></div></div>
      <div className="flex flex-col gap-3 rounded-2xl border border-[#EAE5F2] bg-[#FBFAFD] p-3 sm:flex-row sm:items-center sm:p-4">
        <label className="min-w-0 flex-1"><span className="sr-only">Search registered sources</span><input type="search" aria-label="Search registered sources" value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} placeholder="Search by name, country, category, or URL" className="min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100" /></label>
        <div role="group" aria-label="Filter source type" className="grid grid-cols-3 rounded-xl border border-[#E4DEEC] bg-white p-1 text-xs font-semibold">
          {([{ id: "all", label: "All sources" }, { id: "feeds", label: "Feeds" }, { id: "manual", label: "Manual links" }] as const).map((item) => <button key={item.id} type="button" aria-pressed={sourceKind === item.id} onClick={() => setSourceKind(item.id)} className={`min-h-9 rounded-lg px-2.5 transition active:scale-[0.98] motion-reduce:transition-none ${sourceKind === item.id ? "bg-violet-700 text-white shadow-sm" : "text-[#514B5E] hover:bg-violet-50"}`}>{item.label}</button>)}
        </div>
      </div>
      {loading ? (
        <p role="status" className="rounded-xl bg-white p-4 text-sm text-[#777181]">Loading registered sources…</p>
      ) : sources.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">No sources registered yet. Add a feed or reference above.</p>
      ) : filteredSources.length === 0 ? (
        <p role="status" className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">No sources match this search. Try another name, country, or source type.</p>
      ) : filteredSources.map((source) => (
        <article key={source.id} className="rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-[0_5px_22px_rgba(55,40,89,0.04)] transition-shadow hover:shadow-[0_12px_30px_rgba(55,40,89,0.09)] sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold tracking-tight text-[#342E40]">{source.name}</h3>
                <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">{source.enabled ? "Enabled" : "Disabled"}</span>
                <span className="rounded-full border border-[#EAE5F2] px-2.5 py-1 text-xs text-[#6E697B]">{source.source_type.toUpperCase()}</span>
              </div>
              <p className="mt-1 break-all text-xs text-violet-800">{source.source_url ?? "No external URL"}</p>
              <p className="mt-1 text-xs text-[#777181]">{[source.source_category.replace("_", " "), source.country, source.geographic_scope, ...source.category_ids].filter(Boolean).join(" · ") || "No category or region specified"}</p>
              <p className="mt-2 text-xs text-[#514B5E]">Last check: {source.last_attempted_at ? `${source.last_status.replace("_", " ")} · ${new Date(source.last_attempted_at).toLocaleString()}` : "Never checked"}{source.last_error_code ? ` · ${source.last_error_code.replace(/_/g, " ")}` : ""}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {source.source_type !== "manual" && <button type="button" disabled={!source.enabled || busyId !== null} onClick={() => void checkFeed(source)} className="min-h-10 rounded-xl bg-violet-700 px-3 text-xs font-semibold text-white transition hover:bg-violet-800 active:scale-[0.98] motion-reduce:transition-none disabled:opacity-50">{busyId === source.id ? "Checking…" : "Check feed"}</button>}
              {source.source_type === "manual" && source.source_url && <Link to={{ pathname: "/opportunities", search: `?${new URLSearchParams({ source_url: source.source_url }).toString()}` }} className="inline-flex min-h-10 items-center rounded-xl border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 transition hover:bg-violet-50 active:scale-[0.98] motion-reduce:transition-none">Paste content</Link>}
              <button type="button" disabled={busyId !== null} onClick={() => void update(source, { enabled: !source.enabled }, source.enabled ? "Source disabled." : "Source enabled.")} className="min-h-10 rounded-xl border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] transition hover:bg-violet-50 active:scale-[0.98] motion-reduce:transition-none disabled:opacity-50">{source.enabled ? "Disable" : "Enable"}</button>
              <button type="button" onClick={() => edit(source)} className="min-h-10 rounded-xl border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] transition hover:bg-violet-50 active:scale-[0.98] motion-reduce:transition-none">Edit</button>
              <button type="button" onClick={() => void loadHistory(source.id)} className="min-h-10 rounded-xl border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] transition hover:bg-violet-50 active:scale-[0.98] motion-reduce:transition-none">History</button>
            </div>
          </div>
          {runs[source.id] && <ol className="mt-3 space-y-2 border-t border-[#EAE5F2] pt-3">
            {runs[source.id].length === 0 ? <li className="text-xs text-[#777181]">No ingestion runs recorded.</li> : runs[source.id].map((run) => <li key={run.id} className="flex flex-wrap justify-between gap-2 text-xs text-[#514B5E]">
              <span>Run {run.id} · {run.status.replace("_", " ")} · {run.discovered_count} found · {run.created_count} new · {run.duplicate_count} duplicates</span>
              <span className="text-[#777181]">{run.error_code ? run.error_code.replace(/_/g, " ") : new Date(run.created_at).toLocaleString()}</span>
            </li>)}
          </ol>}
        </article>
      ))}
    </section>
  </main>;
}
