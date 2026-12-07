import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen, BriefcaseBusiness, Building2, CalendarDays, GraduationCap, Landmark, MapPin, Sparkles, type LucideIcon } from "lucide-react";
import { api } from "../lib/api";
import GlobalOpportunityExplorer from "../components/GlobalOpportunityExplorer";
import PathwaysArtwork from "../components/PathwaysArtwork";
import type {
  CanonicalOpportunity,
  OpportunityCategory,
  OpportunityExtractedData,
  OpportunityIngestionItem,
  OpportunityIngestionResponse,
} from "../lib/contracts";
import {
  candidateStatusLabel,
  candidateTitleForReview,
  candidateDescriptionPreview,
  candidateLocationForReview,
  candidateProviderForReview,
  normalizeOpportunityExtractedData,
  OPPORTUNITY_CATEGORIES,
  type OpportunityCategoryId,
  safeExternalOpportunityUrl,
} from "../lib/opportunities";

const categoryTones: Record<OpportunityCategoryId, string> = {
  internships: "bg-sky-50 text-sky-800 ring-sky-200",
  fellowships: "bg-violet-50 text-violet-800 ring-violet-200",
  phd: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  masters: "bg-purple-50 text-purple-800 ring-purple-200",
  work: "bg-blue-50 text-blue-800 ring-blue-200",
  cdi: "bg-slate-100 text-slate-700 ring-slate-200",
  free_online_courses: "bg-cyan-50 text-cyan-800 ring-cyan-200",
  scholarships: "bg-amber-50 text-amber-900 ring-amber-200",
};

const categoryIcons: Record<OpportunityCategoryId, LucideIcon> = {
  internships: Building2,
  fellowships: GraduationCap,
  phd: GraduationCap,
  masters: GraduationCap,
  work: BriefcaseBusiness,
  cdi: Landmark,
  free_online_courses: BookOpen,
  scholarships: GraduationCap,
};

function providerInitials(provider: string | null): string {
  const words = (provider || "LiveYours").trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : words[0]?.slice(0, 2) || "LY").toUpperCase();
}

function categoryIdForItem(item: OpportunityIngestionItem): OpportunityCategoryId | null {
  const value = item.extracted_data.category_id;
  return OPPORTUNITY_CATEGORIES.find((entry) => entry.id === value)?.id ?? null;
}

function newIdempotencyKey(): string {
  return window.crypto.randomUUID();
}

function blankExtraction(): OpportunityExtractedData {
  return {
    schema_version: "1.0", title: null, category_id: null, opportunity_type: null, level: null,
    field: null, funding: null, stipend: null, funding_coverage: null, country: null, city: null,
    host_institution: null, eligibility: null, requirements: [], language_requirements: [],
    application_deadline: null, admission_deadline: null, funding_deadline: null,
    registration_deadline: null, deadlines: [], application_url: null, source_post_url: null,
    description: null, status: "unknown", confidence: null, missing_fields: [],
  };
}

function extractionDraft(data: OpportunityExtractedData): OpportunityExtractedData {
  return normalizeOpportunityExtractedData({ ...blankExtraction(), ...data });
}

function listText(values: string[]): string {
  return values.join("\n");
}

function DeadlineSummary({ opportunity }: { opportunity: CanonicalOpportunity }) {
  if (!opportunity.deadlines.length) return null;
  return (
    <ul className="mt-3 space-y-1 text-xs text-[#514B5E]" aria-label="Opportunity deadlines">
      {opportunity.deadlines.map((deadline, index) => (
        <li key={`${deadline.deadline_type}-${deadline.original_text}-${index}`}>
          <span className="font-semibold capitalize">{deadline.deadline_type}:</span> {deadline.original_text}
          {deadline.normalized_date && <span> · {deadline.normalized_date}</span>}
          <span> · {deadline.state}</span>
        </li>
      ))}
    </ul>
  );
}

function CandidateCard({
  item, sourceUrl, busy, duplicate, onSave, onApprove, onReject, onPromote, onMerge,
}: {
  item: OpportunityIngestionItem;
  sourceUrl: string | null;
  busy: boolean;
  duplicate?: CanonicalOpportunity;
  onSave: (data: OpportunityExtractedData) => Promise<void>;
  onApprove: () => void;
  onReject: () => void;
  onPromote: () => void;
  onMerge: () => void;
}) {
  const data = extractionDraft(item.extracted_data);
  const [draft, setDraft] = useState(data);
  const [requirementsText, setRequirementsText] = useState(() => listText(data.requirements));
  const [languageRequirementsText, setLanguageRequirementsText] = useState(() => listText(data.language_requirements));
  const [deadlinesText, setDeadlinesText] = useState(() => data.deadlines.map((deadline) => `${deadline.deadline_type} | ${deadline.original_text}`).join("\n"));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const setField = <K extends keyof OpportunityExtractedData>(key: K, value: OpportunityExtractedData[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setEditError("");
    try {
      await onSave({
        ...draft,
        requirements: requirementsText.split("\n").map((value) => value.trim()).filter(Boolean),
        language_requirements: languageRequirementsText.split("\n").map((value) => value.trim()).filter(Boolean),
        deadlines: deadlinesText.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
          const [deadline_type, ...rest] = line.split("|");
          const original_text = rest.join("|").trim();
          return {
            deadline_type: (deadline_type.trim() || "other") as OpportunityExtractedData["deadlines"][number]["deadline_type"],
            original_text,
            normalized_date: null,
            normalized_at: null,
            timezone: null,
            precision: "unknown",
            confidence: null,
            state: "unknown",
            verification_status: "unverified",
          };
        }),
      });
      setEditing(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Could not save these edits.");
    } finally {
      setSaving(false);
    }
  };

  const actionsLocked = busy || saving || item.processing_status === "processing";
  const canReview = ["processed", "needs_correction", "pending_review"].includes(item.processing_status);
  const canApprove = ["processed", "needs_correction"].includes(item.processing_status);
  const canReject = !["processing", "promoted", "duplicate", "rejected"].includes(item.processing_status);
  const category = OPPORTUNITY_CATEGORIES.find((entry) => entry.id === data.category_id) ?? null;
  const Icon = category ? categoryIcons[category.id] : BriefcaseBusiness;
  const sourceText = `${item.candidate_description}\n${item.original_excerpt}`;
  const location = candidateLocationForReview(data.city, data.country, sourceText);
  const provider = candidateProviderForReview(data.host_institution, data.title ?? item.candidate_title, sourceText);
  const opportunityType = category
    ? [category.label, data.opportunity_type].filter(Boolean).join(" · ")
    : data.opportunity_type || (item.candidate_classification === "unclassified" ? "Type not determined" : "Type is being classified");
  const deadline = data.deadlines.find((entry) => entry.deadline_type === "application")
    ?? data.deadlines[0];
  const deadlineText = deadline?.normalized_date
    ?? deadline?.original_text
    ?? data.application_deadline
    ?? data.admission_deadline
    ?? data.funding_deadline
    ?? data.registration_deadline;
  const description = data.description || item.candidate_description || item.original_excerpt;
  const descriptionPreview = candidateDescriptionPreview(description);
  const fullSourceText = item.original_excerpt || description;
  const applicationUrl = safeExternalOpportunityUrl(data.application_url);
  const websiteUrl = applicationUrl
    ?? safeExternalOpportunityUrl(data.source_post_url)
    ?? safeExternalOpportunityUrl(sourceUrl)
    ?? item.associated_urls.map(safeExternalOpportunityUrl).find(Boolean)
    ?? null;

  return (
    <li className="ly-listing-card min-w-0 rounded-[20px] border">
      <article className="grid min-w-0 gap-4 p-4 sm:gap-5 sm:p-5 md:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="min-w-0">
          <div className="flex min-w-0 items-start gap-3">
            <div aria-hidden="true" className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-[15px] ring-1 ${category ? categoryTones[category.id] : "bg-[#F1EEFA] text-[#6741C8] ring-[#DED5F0]"}`}>
              <span className="text-sm font-bold tracking-tight">{providerInitials(provider)}</span>
              <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-white text-[#6542C6] shadow-sm ring-1 ring-[#E8E2F1]"><Icon size={12} strokeWidth={2.2} /></span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="max-w-3xl text-base font-semibold leading-6 text-[#211D2B] sm:text-[17px]">{candidateTitleForReview(data.title ?? item.candidate_title)}</h3>
                <span className="shrink-0 rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-800">{candidateStatusLabel(item.processing_status)}</span>
              </div>
              <p className="mt-0.5 truncate text-sm text-[#696276]">{provider || "Provider not stated"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ring-1 ${category ? categoryTones[category.id] : "bg-[#F6F4FA] text-[#696276] ring-[#E8E4EF]"}`}>
                  <Sparkles size={12} aria-hidden="true" />
                  <span>AI type</span><span aria-hidden="true">·</span><span>{opportunityType}</span>
                </span>
                {deadlineText && <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200" title={`Deadline: ${deadlineText}`}>
                  <CalendarDays size={13} aria-hidden="true" />Deadline {deadlineText}
                </span>}
              </div>
            </div>
          </div>

          {!editing && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-[#EFECF4] py-3 text-sm sm:grid-cols-4">
                <div className="min-w-0"><p className="text-[11px] font-semibold text-[#777181]">Location</p><p className="mt-0.5 truncate text-[#403A4D]" title={location}><MapPin size={13} className="mr-1 inline text-[#6E52C4]" aria-hidden="true" />{location}</p></div>
                <Detail label="Field" value={data.field ?? "Not stated"} />
                <Detail label="Level" value={data.level ?? "Not stated"} />
                <Detail label="Funding" value={[data.funding, data.stipend, data.funding_coverage].filter(Boolean).join(" · ") || "Not stated"} compact />
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-semibold text-[#777181]">Role summary{item.provider_name ? " · AI" : ""}</p>
                <p className="mt-1 line-clamp-3 text-sm leading-6 text-[#514B5E]">{descriptionPreview || "Description not available yet."}</p>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="min-w-0 rounded-xl bg-[#F8F7FB] px-3 py-2.5">
                  <p className="text-[11px] font-semibold text-[#777181]">Eligibility</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-[#514B5E]">{data.eligibility || "Not stated in source"}</p>
                </div>
                <div className="min-w-0 rounded-xl bg-[#F8F7FB] px-3 py-2.5">
                  <p className="text-[11px] font-semibold text-[#777181]">Key requirements</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-[#514B5E]">{data.requirements.join(" · ") || "Not stated in source"}</p>
                </div>
              </div>
              <details className="group mt-3 rounded-xl border border-[#ECE8F2] bg-white">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-violet-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">
                  <span>Voir plus · full details and source</span><span className="text-base transition-transform group-open:rotate-180" aria-hidden="true">⌄</span>
                </summary>
                <div className="space-y-3 border-t border-[#F0EDF4] px-3 py-3">
                  <Detail label="Opportunity type" value={opportunityType} />
                  <Detail label="Language requirements" value={data.language_requirements.join(" · ") || "Not stated in source"} />
                  {data.deadlines.length > 0 && <div><p className="text-[11px] font-semibold text-[#777181]">Deadline details</p><ul className="mt-1 space-y-1 text-xs leading-5 text-[#514B5E]">{data.deadlines.map((entry, index) => <li key={`${entry.deadline_type}-${index}`}><span className="font-semibold capitalize">{entry.deadline_type}:</span> {entry.original_text}{entry.normalized_date ? ` · ${entry.normalized_date}` : ""}</li>)}</ul></div>}
                  {fullSourceText && <div><p className="text-[11px] font-semibold text-[#777181]">Original announcement</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#514B5E]">{fullSourceText}</p></div>}
                  {item.associated_urls.length > 0 && <div><p className="text-[11px] font-semibold text-[#777181]">Source links</p><ul className="mt-1 space-y-1">{item.associated_urls.map((url) => <li key={url}><a href={safeExternalOpportunityUrl(url) ?? undefined} target="_blank" rel="noopener noreferrer" className="break-all text-xs text-violet-800 underline decoration-violet-200 underline-offset-2 hover:text-violet-950">{url}</a></li>)}</ul></div>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#777181]"><span>Availability · {data.status}</span><span>Extraction confidence · {data.confidence === null ? "Unknown" : `${Math.round(data.confidence * 100)}%`}</span>{item.provider_name && <span>AI · {item.provider_name} / {item.model_name ?? "model unknown"}</span>}</div>
                </div>
              </details>
            </>
          )}

      {editing && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <TextField label="Title" value={draft.title ?? ""} onChange={(value) => setField("title", value || null)} />
          <label className="block text-xs font-semibold text-[#514B5E]">Category
            <select value={draft.category_id ?? ""} onChange={(event) => setField("category_id", (event.target.value || null) as OpportunityExtractedData["category_id"])} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="">Choose a category</option>
              {OPPORTUNITY_CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </label>
          <TextField label="Opportunity type" value={draft.opportunity_type ?? ""} onChange={(value) => setField("opportunity_type", value || null)} />
          <TextField label="Level" value={draft.level ?? ""} onChange={(value) => setField("level", value || null)} />
          <TextField label="Field" value={draft.field ?? ""} onChange={(value) => setField("field", value || null)} />
          <TextField label="Country" value={draft.country ?? ""} onChange={(value) => setField("country", value || null)} />
          <TextField label="City (only when stated by the source)" value={draft.city ?? ""} onChange={(value) => setField("city", value || null)} />
          <TextField label="Host institution" value={draft.host_institution ?? ""} onChange={(value) => setField("host_institution", value || null)} />
          <TextField label="Funding" value={draft.funding ?? ""} onChange={(value) => setField("funding", value || null)} />
          <TextField label="Stipend" value={draft.stipend ?? ""} onChange={(value) => setField("stipend", value || null)} />
          <TextField label="Funding coverage" value={draft.funding_coverage ?? ""} onChange={(value) => setField("funding_coverage", value || null)} />
          <TextField label="Application URL" value={draft.application_url ?? ""} onChange={(value) => setField("application_url", value || null)} />
          <TextField label="Source post URL" value={draft.source_post_url ?? ""} onChange={(value) => setField("source_post_url", value || null)} />
          <TextField label="Application deadline wording" value={draft.application_deadline ?? ""} onChange={(value) => setField("application_deadline", value || null)} />
          <TextField label="Admission deadline wording" value={draft.admission_deadline ?? ""} onChange={(value) => setField("admission_deadline", value || null)} />
          <TextArea label="Description" value={draft.description ?? ""} onChange={(value) => setField("description", value || null)} />
          <TextArea label="Eligibility" value={draft.eligibility ?? ""} onChange={(value) => setField("eligibility", value || null)} />
          <TextArea label="Requirements (one per line)" value={requirementsText} onChange={setRequirementsText} />
          <TextArea label="Language requirements (one per line)" value={languageRequirementsText} onChange={setLanguageRequirementsText} />
          <TextArea label="Deadlines (type | original wording, one per line)" value={deadlinesText} onChange={setDeadlinesText} />
          <label className="block text-xs font-semibold text-[#514B5E]">Availability
            <select value={draft.status} onChange={(event) => setField("status", event.target.value as OpportunityExtractedData["status"])} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="unknown">Unknown</option><option value="active">Active</option><option value="closed">Closed</option>
            </select>
          </label>
          {editError && <p role="alert" className="sm:col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{editError}</p>}
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="button" disabled={saving || busy} onClick={() => void save()} className="min-h-10 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save edits"}</button>
            <button type="button" disabled={saving} onClick={() => { setEditing(false); setDraft(data); setRequirementsText(listText(data.requirements)); setLanguageRequirementsText(listText(data.language_requirements)); setDeadlinesText(data.deadlines.map((deadline) => `${deadline.deadline_type} | ${deadline.original_text}`).join("\n")); }} className="min-h-10 rounded-xl border border-[#DCD5E7] px-4 text-sm font-semibold text-[#514B5E] disabled:opacity-50">Cancel</button>
          </div>
        </div>
      )}

      {item.last_processing_error && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{item.last_processing_error.replace(/_/g, " ")}</p>}
      </div>

      <aside className="flex min-w-0 flex-col items-stretch gap-2 md:border-l md:border-[#EFECF4] md:pl-4">
          {websiteUrl && <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="ly-listing-link inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 text-center text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200">
            {applicationUrl ? "Open opportunity" : "Open source listing"}<ArrowUpRight size={16} aria-hidden="true" />
          </a>}
          {!editing && <div className="mt-1 flex flex-col gap-2">
            {canReview && <ActionButton disabled={actionsLocked} onClick={() => setEditing(true)}>Edit details</ActionButton>}
            {canApprove && <ActionButton disabled={actionsLocked} onClick={onApprove}>Approve listing</ActionButton>}
            {item.processing_status === "approved" && <ActionButton disabled={actionsLocked} onClick={onPromote}>Add to tracker</ActionButton>}
            {canReject && <ActionButton danger disabled={actionsLocked} onClick={onReject}>Reject</ActionButton>}
          </div>}
          {duplicate && item.possible_duplicate_opportunity_id && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <p>Possible duplicate of <span className="font-semibold">{duplicate.title}</span>.</p>
            <button type="button" disabled={actionsLocked} onClick={onMerge} className="mt-2 min-h-9 rounded-lg border border-amber-300 bg-white px-3 font-semibold disabled:opacity-50">Link to existing listing</button>
          </div>}
      </aside>
      </article>
    </li>
  );
}

function Detail({ label, value, compact = false }: { label: string; value: string; compact?: boolean }) {
  return <div className="min-w-0"><p className="text-[11px] font-semibold text-[#777181]">{label}</p><p className={`mt-0.5 whitespace-pre-wrap text-[#514B5E] ${compact ? "line-clamp-2 text-xs leading-5" : "text-sm leading-5"}`}>{value}</p></div>;
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="block text-xs font-semibold text-[#514B5E]">{label}<input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" /></label>;
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="block text-xs font-semibold text-[#514B5E]">{label}<textarea value={value} onChange={(event) => onChange(event.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 py-2 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" /></label>;
}

function ActionButton({ children, onClick, disabled, danger = false }: { children: React.ReactNode; onClick: () => void; disabled: boolean; danger?: boolean }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={`min-h-10 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${danger ? "border border-red-200 text-red-800 hover:bg-red-50" : "border border-[#DCD5E7] text-[#514B5E] hover:bg-[#F8F6FB]"}`}>{children}</button>;
}

export default function Opportunities() {
  const [categories, setCategories] = useState<OpportunityCategory[]>([]);
  const [opportunities, setOpportunities] = useState<CanonicalOpportunity[]>([]);
  const [batches, setBatches] = useState<OpportunityIngestionResponse[]>([]);
  const [selectedKinds, setSelectedKinds] = useState<Set<OpportunityCategoryId>>(() => new Set(OPPORTUNITY_CATEGORIES.map((category) => category.id)));
  const [isLoading, setIsLoading] = useState(true);
  const [text, setText] = useState("");
  const [sourceUrl, setSourceUrl] = useState(() => new URLSearchParams(window.location.search).get("source_url") ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [autoProcessingItemId, setAutoProcessingItemId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const pendingRequest = useRef<{ fingerprint: string; key: string } | null>(null);
  const autoProcessingRef = useRef(false);
  const autoClassifyingRef = useRef(false);
  const autoProcessedIdsRef = useRef(new Set<number>());
  const autoClassifiedIdsRef = useRef(new Set<number>());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const refreshData = useCallback(async () => {
    const [categoryResult, batchResult, opportunityResult] = await Promise.all([
      api.getOpportunityCategories(), api.getRecentOpportunityBatches(), api.getOpportunities(),
    ]);
    setCategories(categoryResult.categories);
    setBatches(batchResult.batches);
    setOpportunities(opportunityResult.opportunities);
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      refreshData().catch((error: unknown) => {
        if (active) setErrorMessage(error instanceof Error ? error.message : "Could not load opportunities.");
      }).finally(() => { if (active) setIsLoading(false); });
    });
    return () => { active = false; };
  }, [refreshData]);

  const savedCandidates = useMemo(() => {
    const candidates = batches.flatMap((batch) => batch.items.map((item) => ({ batchId: batch.batch.id, batchCreatedAt: batch.batch.created_at, sourceUrl: batch.batch.supplied_source_url, item })))
      .filter(({ item }) => !["promoted", "rejected", "duplicate"].includes(item.processing_status));
    candidates.sort((left, right) => Date.parse(right.batchCreatedAt) - Date.parse(left.batchCreatedAt) || right.item.id - left.item.id);
    return candidates;
  }, [batches]);

  const autoProcessCandidates = useCallback(async (items: typeof savedCandidates) => {
    const queue = items.filter(({ item }) =>
      (item.processing_status === "pending_review"
        || item.processing_status === "failed"
        || (item.processing_status === "needs_correction" && item.error_code === "invalid_extraction"))
      && item.processing_attempts < 5
      && !autoProcessedIdsRef.current.has(item.id),
    );
    if (!queue.length || autoProcessingRef.current) return;

    autoProcessingRef.current = true;
    queue.forEach(({ item }) => autoProcessedIdsRef.current.add(item.id));
    const completed = new Map<number, OpportunityIngestionItem>();
    setErrorMessage("");
    try {
      for (const [index, candidate] of queue.entries()) {
        if (!mountedRef.current) break;
        setAutoProcessingItemId(candidate.item.id);
        setStatusMessage(`Generating opportunity summaries and details · ${index + 1} of ${queue.length}…`);
        const result = await api.processOpportunityItem(candidate.item.id);
        completed.set(candidate.item.id, result.item);
        if (mountedRef.current) {
          setBatches((current) => current.map((batch) => ({
            ...batch,
            items: batch.items.map((item) => completed.get(item.id) ?? item),
          })));
        }
      }
      if (mountedRef.current) {
        setStatusMessage(completed.size
          ? `Automatic details completed for ${completed.size} listing${completed.size === 1 ? "" : "s"}. Check each card's source and confirm the facts before approval.`
          : "Opportunity details are up to date.");
      }
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage(error instanceof Error ? error.message : "Automatic opportunity details could not be generated.");
        setStatusMessage("Some listings still need opportunity details; they remain saved for review.");
      }
    } finally {
      autoProcessingRef.current = false;
      if (mountedRef.current) setAutoProcessingItemId(null);
    }
  }, []);

  useEffect(() => {
    if (!isLoading && savedCandidates.length) void autoProcessCandidates(savedCandidates);
  }, [autoProcessCandidates, isLoading, savedCandidates]);

  const autoClassifyOpportunityTypes = useCallback(async (items: typeof savedCandidates) => {
    const queue = items.filter(({ item }) =>
      ["processed", "needs_correction", "approved"].includes(item.processing_status)
      && !(item.processing_status === "needs_correction" && item.error_code === "invalid_extraction")
      && !categoryIdForItem(item)
      && item.candidate_classification !== "unclassified"
      && !autoClassifiedIdsRef.current.has(item.id),
    );
    if (!queue.length || autoClassifyingRef.current) return;
    autoClassifyingRef.current = true;
    let completed = 0;
    try {
      for (const candidate of queue) {
        if (!mountedRef.current) break;
        autoClassifiedIdsRef.current.add(candidate.item.id);
        setStatusMessage(`AI is assigning opportunity types · ${completed + 1} of ${queue.length}…`);
        const result = await api.classifyOpportunityItem(candidate.item.id);
        completed += 1;
        if (mountedRef.current) {
          setBatches((current) => current.map((batch) => ({
            ...batch,
            items: batch.items.map((item) => item.id === result.item.id ? result.item : item),
          })));
        }
      }
      if (mountedRef.current) setStatusMessage(completed ? `AI classified ${completed} opportunity type${completed === 1 ? "" : "s"}.` : "Opportunity types are up to date.");
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage(error instanceof Error ? error.message : "AI could not classify the remaining opportunity types.");
        setStatusMessage(completed ? `AI classified ${completed} listings. The rest remain saved; refresh the page to retry classification.` : "Listings remain saved; refresh the page to retry type classification.");
      }
    } finally {
      autoClassifyingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isLoading && savedCandidates.length) void autoClassifyOpportunityTypes(savedCandidates);
  }, [autoClassifyOpportunityTypes, isLoading, savedCandidates]);

  const filteredCandidates = useMemo(() => {
    const allKindsSelected = selectedKinds.size === OPPORTUNITY_CATEGORIES.length;
    return savedCandidates.filter(({ item }) => allKindsSelected || (categoryIdForItem(item) !== null && selectedKinds.has(categoryIdForItem(item)!)));
  }, [savedCandidates, selectedKinds]);
  const unclassifiedCandidateCount = savedCandidates.filter(({ item }) => !categoryIdForItem(item)).length;
  const updateBatch = async (batchId: number) => {
    const result = await api.getOpportunityIngestionBatch(batchId);
    setBatches((current) => [result, ...current.filter((candidate) => candidate.batch.id !== batchId)]);
  };

  const submitPaste = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    if (!text.trim()) { setErrorMessage("Paste at least one opportunity announcement."); return; }
    if (text.length > 50_000) { setErrorMessage("Keep each paste at 50,000 characters or fewer."); return; }
    const fingerprint = `${text}\u0000${sourceUrl.trim()}`;
    if (!pendingRequest.current || pendingRequest.current.fingerprint !== fingerprint) pendingRequest.current = { fingerprint, key: newIdempotencyKey() };
    setIsSubmitting(true);
    setStatusMessage("Saving candidate text and source references…");
    try {
      const result = await api.createOpportunityIngestionBatch(text, sourceUrl, pendingRequest.current.key);
      pendingRequest.current = null;
      setBatches((current) => [result, ...current.filter((candidate) => candidate.batch.id !== result.batch.id)]);
      setStatusMessage(`${result.batch.total_detected_items} candidate${result.batch.total_detected_items === 1 ? "" : "s"} saved for review.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not save this paste. Try again.");
      setStatusMessage("");
    } finally { setIsSubmitting(false); }
  };

  const runAction = async (batchId: number, itemId: number, action: () => Promise<unknown>, success: string) => {
    setBusyId(itemId);
    setErrorMessage("");
    setStatusMessage("Updating candidate…");
    try {
      await action();
      await updateBatch(batchId);
      const [fresh, categoryResult] = await Promise.all([api.getOpportunities(), api.getOpportunityCategories()]);
      setOpportunities(fresh.opportunities);
      setCategories(categoryResult.categories);
      setStatusMessage(success);
    } catch (error) {
      await updateBatch(batchId).catch(() => undefined);
      setErrorMessage(error instanceof Error ? error.message : "Could not update this candidate.");
      setStatusMessage("");
    } finally { setBusyId(null); }
  };

  const categoryCounts = new Map(categories.map((category) => [category.id, category.opportunity_count]));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-4 py-6 sm:px-6 md:px-8 md:py-9">
      <header className="ly-page-intro relative isolate overflow-hidden rounded-[28px] border border-[#E1E6F4] px-5 py-5 shadow-[0_12px_34px_rgba(60,68,122,0.06)] sm:px-7 sm:py-6">
        <PathwaysArtwork className="ly-pathway-art pointer-events-none absolute -right-10 -top-5 hidden h-[calc(100%+2.5rem)] max-h-60 w-[44%] rounded-[24px] object-cover opacity-95 sm:block" />
        <div className="absolute inset-y-0 right-0 hidden w-[50%] bg-gradient-to-l from-transparent via-[#EDF1FB]/25 to-transparent sm:block" />
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 sm:pr-[35%]">
          <div className="space-y-2">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/90 bg-white/70 px-3 py-1 text-xs font-semibold text-[#6445BC] shadow-sm"><Sparkles size={13} aria-hidden="true" /> A wider world of options</p>
            <h1 className="text-3xl font-bold tracking-tight text-[#211D2B] sm:text-[2.1rem]">Find your next move.</h1>
            <p className="max-w-2xl text-sm leading-6 text-[#5F5B70]">Explore cybersecurity roles, funded study and early-career paths. Choose a type to filter the map and listings together.</p>
          </div>
          <Link to="/sources" className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(109,40,217,0.18)] transition hover:-translate-y-0.5 hover:bg-violet-800 hover:shadow-[0_10px_24px_rgba(109,40,217,0.22)] active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none">Manage sources</Link>
        </div>
      </header>

      <GlobalOpportunityExplorer
        opportunities={opportunities}
        selectedKinds={selectedKinds}
        onSelectedKindsChange={setSelectedKinds}
      />

      <section aria-labelledby="listings-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E9E5EF] pb-3">
          <div>
            <h2 id="listings-heading" className="text-xl font-semibold text-[#211D2B]">Opportunity listings</h2>
            <p className="mt-1 text-sm text-[#777181]">Saved listings are summarized and organized automatically. Check the source and opportunity details, then approve a listing to add it to your tracker and map.</p>
          </div>
          <span aria-live="polite" className="rounded-full border border-[#E8E2F1] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#655C75] shadow-[0_1px_2px_rgba(33,24,54,0.035)]">Showing {filteredCandidates.length} of {savedCandidates.length} listings</span>
        </div>
        {selectedKinds.size < OPPORTUNITY_CATEGORIES.length && unclassifiedCandidateCount > 0 && <p className="text-xs text-[#777181]">{unclassifiedCandidateCount} listing{unclassifiedCandidateCount === 1 ? " has" : "s have"} no confirmed type yet, so it is hidden by the selected-type filter.</p>}
        {isLoading ? <p role="status" className="text-sm text-[#777181]">Loading opportunity listings…</p> : savedCandidates.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">No saved listings are waiting for review.</p>
        ) : filteredCandidates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">
            <p className="font-semibold text-[#342E40]">No listings match the selected types.</p>
            <p className="mt-1">Choose another type or use “Select all” above. {unclassifiedCandidateCount > 0 ? `${unclassifiedCandidateCount} listing${unclassifiedCandidateCount === 1 ? " is" : "s are"} still being classified by AI and will appear when the type is known.` : ""}</p>
          </div>
        ) : (
          <ol className="mx-auto flex max-w-5xl flex-col gap-3">
            {filteredCandidates.map(({ batchId, sourceUrl, item }) => (
              <CandidateCard
                key={item.id} item={item} sourceUrl={sourceUrl} busy={busyId === item.id || autoProcessingItemId === item.id}
                duplicate={opportunities.find((opportunity) => opportunity.id === item.possible_duplicate_opportunity_id)}
                onSave={(data) => runAction(batchId, item.id, () => api.updateOpportunityItem(item.id, data), "Edits saved. Review the listing before approval.")}
                onApprove={() => void runAction(batchId, item.id, () => api.approveOpportunityItem(item.id), "Listing approved. You can now add it to the tracker.")}
                onReject={() => { if (window.confirm("Reject this listing? Its source record will remain saved.")) void runAction(batchId, item.id, () => api.rejectOpportunityItem(item.id), "Listing rejected; its source record remains saved."); }}
                onPromote={() => void runAction(batchId, item.id, () => api.promoteOpportunityItem(item.id), "Opportunity added to its category and map when its city is confirmed.")}
                onMerge={() => void runAction(batchId, item.id, () => api.mergeOpportunityDuplicate(item.id, item.possible_duplicate_opportunity_id!), "Source linked to the existing opportunity.")}
              />
            ))}
          </ol>
        )}
        {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{errorMessage}</p>}
        <div aria-live="polite" className="min-h-5 text-sm text-[#6C3BC1]">{statusMessage}</div>
      </section>

      <section aria-labelledby="paste-heading" className="rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-4">
          <h2 id="paste-heading" className="text-lg font-semibold text-[#211D2B]">Paste opportunity announcements</h2>
          <p className="mt-1 text-sm text-[#777181]">Paste one item or a list. Source links are references; LiveYours does not open them.</p>
        </div>
        <form onSubmit={(event) => void submitPaste(event)} className="space-y-4">
          <div>
            <label htmlFor="opportunity-paste" className="mb-2 block text-sm font-semibold text-[#342E40]">Announcement text</label>
            <textarea id="opportunity-paste" aria-label="Paste opportunity announcements" required maxLength={50_000} rows={9} value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste job, internship, scholarship, graduate programme, or research announcements…" className="min-h-48 w-full resize-y rounded-2xl border border-[#DCD5E7] bg-[#FCFBFE] px-4 py-3 text-sm leading-6 text-[#211D2B] outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
            <p className="mt-1 text-right text-xs text-[#777181]">{text.length.toLocaleString()} / 50,000</p>
          </div>
          <div>
            <label htmlFor="opportunity-source-url" className="mb-2 block text-sm font-semibold text-[#342E40]">Source page URL <span className="font-normal text-[#777181]">(optional)</span></label>
            <input id="opportunity-source-url" type="url" maxLength={2_048} value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://example.org/opportunities" className="min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </div>
          {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{errorMessage}</p>}
          <div aria-live="polite" className="min-h-5 text-sm text-[#6C3BC1]">{statusMessage}</div>
          <button type="submit" disabled={isSubmitting || !text.trim()} className="flex min-h-11 w-full items-center justify-center rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto">{isSubmitting ? "Saving candidates…" : "Save for review"}</button>
        </form>
      </section>

      <section aria-labelledby="categories-heading" className="space-y-3">
        <div>
          <h2 id="categories-heading" className="text-xl font-semibold text-[#211D2B]">Browse by category</h2>
          <p className="mt-1 text-sm text-[#777181]">Only approved candidates that you add to the tracker appear here.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {OPPORTUNITY_CATEGORIES.filter((category) => selectedKinds.has(category.id)).map((category) => {
            const count = categoryCounts.get(category.id) ?? 0;
            const entries = opportunities.filter((opportunity) => opportunity.category_id === category.id);
            return (
              <article key={category.id} className="rounded-2xl border border-[#EAE5F2] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#342E40]">{category.label}</h3>
                  <span className="rounded-full bg-[#F4F1F8] px-2 py-0.5 text-xs font-semibold text-[#6E697B]">{count}</span>
                </div>
                {entries.length === 0 ? <p className="mt-2 text-xs leading-5 text-[#777181]">No opportunities saved here yet.</p> : (
                  <ul className="mt-3 space-y-3">
                    {entries.map((opportunity) => {
                      const websiteUrl = safeExternalOpportunityUrl(opportunity.application_url)
                        ?? safeExternalOpportunityUrl(opportunity.official_source_url);
                      return <li key={opportunity.id} className="border-t border-[#F0EDF4] pt-3">
                        <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
                        <div className="mt-2 space-y-1 text-xs">
                          <p className="text-[#514B5E]"><span className="font-semibold text-[#777181]">Provider</span> · {opportunity.organization || "Not stated"}</p>
                          <p className="text-[#514B5E]"><span className="font-semibold text-[#777181]">Location</span> · {[opportunity.location_city, opportunity.country].filter(Boolean).join(", ") || "Not specified"}</p>
                        </div>
                        {opportunity.description && <p className="mt-2 line-clamp-3 text-xs leading-5 text-[#514B5E]">{opportunity.description}</p>}
                        <DeadlineSummary opportunity={opportunity} />
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link to={"/candidate?opportunity_id=" + opportunity.id} className="inline-flex min-h-9 items-center rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">
                            Assess readiness
                          </Link>
                          {websiteUrl && <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="ly-listing-link inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200">
                            Open opportunity website <span className="ml-1" aria-hidden="true">↗</span>
                          </a>}
                        </div>
                      </li>;
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
        {selectedKinds.size === 0 && <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-4 text-sm text-[#777181]">Select one or more opportunity types above to see approved listings in those categories.</p>}
      </section>
    </div>
  );
}
