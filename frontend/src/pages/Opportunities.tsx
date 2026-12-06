import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import GlobalOpportunityExplorer from "../components/GlobalOpportunityExplorer";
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
  OPPORTUNITY_CATEGORIES,
} from "../lib/opportunities";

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
  return { ...blankExtraction(), ...data };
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
  item, busy, duplicate, onProcess, onSave, onApprove, onReject, onPromote, onMerge,
}: {
  item: OpportunityIngestionItem;
  busy: boolean;
  duplicate?: CanonicalOpportunity;
  onProcess: () => void;
  onSave: (data: OpportunityExtractedData) => Promise<void>;
  onApprove: () => void;
  onReject: () => void;
  onPromote: () => void;
  onMerge: () => void;
}) {
  const [draft, setDraft] = useState(() => extractionDraft(item.extracted_data));
  const [requirementsText, setRequirementsText] = useState(() => listText(item.extracted_data.requirements));
  const [languageRequirementsText, setLanguageRequirementsText] = useState(() => listText(item.extracted_data.language_requirements));
  const [deadlinesText, setDeadlinesText] = useState(() => item.extracted_data.deadlines.map((deadline) => `${deadline.deadline_type} | ${deadline.original_text}`).join("\n"));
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
  const canProcess = ["pending_review", "needs_correction", "failed"].includes(item.processing_status)
    && item.processing_attempts < 5;
  const canReview = ["processed", "needs_correction", "pending_review"].includes(item.processing_status);
  const canApprove = ["processed", "needs_correction"].includes(item.processing_status);
  const canReject = !["processing", "promoted", "duplicate", "rejected"].includes(item.processing_status);

  return (
    <li className="rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#777181]">Candidate {item.id}</p>
          <h3 className="mt-1 font-semibold text-[#211D2B]">{candidateTitleForReview(item.extracted_data.title ?? item.candidate_title)}</h3>
        </div>
        <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">
          {candidateStatusLabel(item.processing_status)}
        </span>
      </div>

      {item.extracted_data.title && !editing && (
        <div className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Detail label="Category" value={OPPORTUNITY_CATEGORIES.find((category) => category.id === item.extracted_data.category_id)?.label ?? "Not set"} />
          <Detail label="Type / level" value={[item.extracted_data.opportunity_type, item.extracted_data.level].filter(Boolean).join(" · ") || "Not stated"} />
          <Detail label="Country / host" value={[item.extracted_data.country, item.extracted_data.host_institution].filter(Boolean).join(" · ") || "Not stated"} />
          <Detail label="Funding" value={[item.extracted_data.funding, item.extracted_data.stipend, item.extracted_data.funding_coverage].filter(Boolean).join(" · ") || "Not stated"} />
          <div className="sm:col-span-2">
            <Detail label="Description" value={item.extracted_data.description ?? "Not stated"} />
          </div>
          <div className="sm:col-span-2">
            <Detail label="Eligibility" value={item.extracted_data.eligibility ?? "Not stated"} />
          </div>
          <div className="sm:col-span-2">
            <Detail label="Requirements" value={[...item.extracted_data.requirements, ...item.extracted_data.language_requirements].join(" · ") || "Not stated"} />
          </div>
          {item.extracted_data.deadlines.length > 0 && (
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Deadlines</p>
              <ul className="mt-1 space-y-1 text-sm text-[#514B5E]">
                {item.extracted_data.deadlines.map((deadline, index) => (
                  <li key={`${deadline.deadline_type}-${index}`}>
                    <span className="font-medium capitalize">{deadline.deadline_type}:</span> {deadline.original_text}
                    {deadline.normalized_date && ` · ${deadline.normalized_date}`}
                    {` · ${deadline.state} · ${deadline.verification_status}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Detail label="Availability" value={item.extracted_data.status} />
          <Detail label="Confidence" value={item.extracted_data.confidence === null ? "Unknown" : `${Math.round(item.extracted_data.confidence * 100)}%`} />
          {item.extracted_data.missing_fields.length > 0 && (
            <p className="sm:col-span-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Needs review: {item.extracted_data.missing_fields.join(", ")}
            </p>
          )}
        </div>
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
            <button type="button" disabled={saving} onClick={() => { setEditing(false); setDraft(extractionDraft(item.extracted_data)); setRequirementsText(listText(item.extracted_data.requirements)); setLanguageRequirementsText(listText(item.extracted_data.language_requirements)); setDeadlinesText(item.extracted_data.deadlines.map((deadline) => `${deadline.deadline_type} | ${deadline.original_text}`).join("\n")); }} className="min-h-10 rounded-xl border border-[#DCD5E7] px-4 text-sm font-semibold text-[#514B5E] disabled:opacity-50">Cancel</button>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-2">
        {item.last_processing_error && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{item.last_processing_error.replace(/_/g, " ")}</p>}
        {duplicate && item.possible_duplicate_opportunity_id && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p>Possible duplicate: <span className="font-semibold">{duplicate.title}</span> · {duplicate.organization ?? "Institution not listed"}</p>
            <button type="button" disabled={actionsLocked} onClick={onMerge} className="mt-2 min-h-9 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold disabled:opacity-50">Merge this source into that opportunity</button>
          </div>
        )}
        {item.provider_name && <p className="text-xs text-[#777181]">Processed by {item.provider_name} · {item.model_name ?? "model unknown"} · {item.processing_attempts} attempt{item.processing_attempts === 1 ? "" : "s"}</p>}
      </div>

      {item.associated_urls.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-[#777181]">Source references</p>
          <ul className="mt-1 space-y-1">{item.associated_urls.map((url) => <li key={url} className="break-all text-xs text-violet-800">{url}</li>)}</ul>
        </div>
      )}
      <details className="mt-3 text-sm text-[#777181]">
        <summary className="min-h-8 cursor-pointer py-1 font-medium">Show original pasted excerpt</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-[#F8F6FB] p-3 font-sans text-xs leading-5">{item.original_excerpt}</pre>
      </details>

      {!editing && <div className="mt-4 flex flex-wrap gap-2">
        {canProcess && <ActionButton disabled={actionsLocked} onClick={onProcess}>{item.processing_status === "failed" || item.processing_status === "needs_correction" ? "Process again" : "Process candidate"}</ActionButton>}
        {canReview && <ActionButton disabled={actionsLocked} onClick={() => setEditing(true)}>Edit details</ActionButton>}
        {canApprove && <ActionButton disabled={actionsLocked} onClick={onApprove}>Approve</ActionButton>}
        {item.processing_status === "approved" && <ActionButton disabled={actionsLocked} onClick={onPromote}>Add to opportunities</ActionButton>}
        {canReject && <ActionButton danger disabled={actionsLocked} onClick={onReject}>Reject</ActionButton>}
      </div>}
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">{label}</p><p className="mt-1 whitespace-pre-wrap text-sm text-[#514B5E]">{value}</p></div>;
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
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [text, setText] = useState("");
  const [sourceUrl, setSourceUrl] = useState(() => new URLSearchParams(window.location.search).get("source_url") ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const pendingRequest = useRef<{ fingerprint: string; key: string } | null>(null);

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

  const selectedBatch = batches.find((candidate) => candidate.batch.id === selectedBatchId) ?? null;
  const savedCandidates = batches.flatMap((batch) => batch.items.map((item) => ({ batchId: batch.batch.id, item })))
    .filter(({ item }) => !["promoted", "rejected", "duplicate"].includes(item.processing_status));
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
      setSelectedBatchId(result.batch.id);
      setStatusMessage(`${result.batch.total_detected_items} candidate${result.batch.total_detected_items === 1 ? "" : "s"} saved for review.`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not save this paste. Try again.");
      setStatusMessage("");
    } finally { setIsSubmitting(false); }
  };

  const runAction = async (itemId: number, action: () => Promise<unknown>, success: string) => {
    setBusyId(itemId);
    setErrorMessage("");
    setStatusMessage("Updating candidate…");
    try {
      await action();
      if (selectedBatchId) await updateBatch(selectedBatchId);
      const [fresh, categoryResult] = await Promise.all([api.getOpportunities(), api.getOpportunityCategories()]);
      setOpportunities(fresh.opportunities);
      setCategories(categoryResult.categories);
      setStatusMessage(success);
    } catch (error) {
      if (selectedBatchId) await updateBatch(selectedBatchId).catch(() => undefined);
      setErrorMessage(error instanceof Error ? error.message : "Could not update this candidate.");
      setStatusMessage("");
    } finally { setBusyId(null); }
  };

  const processBatch = async () => {
    if (!selectedBatchId) return;
    setBusyId(-1);
    setErrorMessage("");
    setStatusMessage("Processing up to 10 candidates independently…");
    try {
      const results: Array<{ status: number; item?: OpportunityIngestionResponse["items"][number] }> = [];
      let hasMore = true;
      for (let index = 0; index < 10 && hasMore; index += 1) {
        setStatusMessage(`Processing candidate ${index + 1} of up to 10…`);
        const result = await api.processOpportunityBatch(selectedBatchId);
        results.push(...result.results);
        hasMore = result.has_more && result.processed_count > 0;
      }
      await updateBatch(selectedBatchId);
      const processedCount = results.reduce((count, item) => count + (item.item ? 1 : 0), 0);
      const failed = results.filter((item) => item.item?.processing_status === "failed" || item.item?.processing_status === "needs_correction").length;
      setStatusMessage(`${processedCount} candidate${processedCount === 1 ? "" : "s"} processed; ${failed} need retry or correction.${hasMore ? " More candidates remain; process the batch again." : ""}`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not process this batch.");
      setStatusMessage("");
    } finally { setBusyId(null); }
  };

  const categoryCounts = new Map(categories.map((category) => [category.id, category.opportunity_count]));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-4 py-6 sm:px-6 md:px-8 md:py-9">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Opportunity tracker</p>
          <h1 className="text-3xl font-bold tracking-tight text-[#211D2B]">Opportunities</h1>
          <p className="max-w-2xl text-sm leading-6 text-[#777181]">Paste announcements, review extracted facts, then approve and add them to your tracker.</p>
        </div>
        <Link to="/sources" className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(109,40,217,0.18)] transition hover:-translate-y-0.5 hover:bg-violet-800 hover:shadow-[0_10px_24px_rgba(109,40,217,0.22)] active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none">Manage sources</Link>
      </header>

      <GlobalOpportunityExplorer opportunities={opportunities} />

      <section aria-labelledby="saved-opportunities-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="saved-opportunities-heading" className="text-xl font-semibold text-[#211D2B]">Saved opportunities</h2>
            <p className="mt-1 text-sm text-[#777181]">Listings saved from your past batches, with the facts available so far. Review them before adding them to the tracker.</p>
          </div>
          <span className="rounded-full bg-[#F4F1F8] px-3 py-1 text-xs font-semibold text-[#6E697B]">{savedCandidates.length} to review</span>
        </div>
        {savedCandidates.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">No saved listings are waiting for review.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {savedCandidates.map(({ batchId, item }) => {
              const data = item.extracted_data;
              const title = candidateTitleForReview(data.title ?? item.candidate_title);
              const categoryLabel = OPPORTUNITY_CATEGORIES.find((category) => category.id === (data.category_id ?? item.candidate_classification))?.label;
              const opportunityType = [data.opportunity_type, data.level].filter(Boolean).join(" · ") || categoryLabel || "Type not classified";
              const location = [data.city, data.country].filter(Boolean).join(", ") || "Location not confirmed";
              const description = data.description || item.candidate_description || item.original_excerpt;
              return (
                <li key={item.id} className="flex min-w-0 flex-col rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 text-sm font-semibold leading-5 text-[#342E40]">{title}</h3>
                    <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">{candidateStatusLabel(item.processing_status)}</span>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-[#514B5E] line-clamp-4">{description || "Description not available yet."}</p>
                  <dl className="mt-3 grid gap-2 border-t border-[#F0EDF4] pt-3 text-xs sm:grid-cols-2">
                    <div><dt className="font-semibold text-[#777181]">Location</dt><dd className="mt-0.5 text-[#342E40]">{location}</dd></div>
                    <div><dt className="font-semibold text-[#777181]">Type</dt><dd className="mt-0.5 text-[#342E40]">{opportunityType}</dd></div>
                    {data.host_institution && <div className="sm:col-span-2"><dt className="font-semibold text-[#777181]">Organization</dt><dd className="mt-0.5 text-[#342E40]">{data.host_institution}</dd></div>}
                  </dl>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                    <span className="text-[11px] text-[#777181]">Batch {batchId} · candidate {item.id}</span>
                    <button type="button" onClick={() => { setSelectedBatchId(batchId); document.getElementById("review-heading")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className="min-h-9 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">Open review</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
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

      <section aria-labelledby="review-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="review-heading" className="text-xl font-semibold text-[#211D2B]">Review candidates</h2>
            <p className="mt-1 text-sm text-[#777181]">AI results remain drafts until you approve them.</p>
          </div>
          {batches.length > 0 && <label className="block text-xs font-semibold text-[#514B5E]">Saved batch
            <select value={selectedBatchId ?? ""} onChange={(event) => setSelectedBatchId(Number(event.target.value) || null)} className="mt-1 min-h-10 min-w-56 rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="">Choose a batch</option>
              {batches.map((entry) => <option key={entry.batch.id} value={entry.batch.id}>Batch {entry.batch.id} · {entry.batch.total_detected_items} candidates · {entry.batch.created_at}</option>)}
            </select>
          </label>}
        </div>
        {isLoading ? <p role="status" className="text-sm text-[#777181]">Loading opportunities…</p> : selectedBatch ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-3">
              <p className="text-sm text-[#514B5E]">Batch {selectedBatch.batch.id} · {selectedBatch.batch.successful_items} saved · {selectedBatch.batch.failed_items} intake errors</p>
              <button type="button" disabled={busyId !== null} onClick={() => void processBatch()} className="min-h-10 rounded-xl bg-[#7C3AED] px-4 text-sm font-semibold text-white disabled:opacity-50">{busyId === -1 ? "Processing…" : "Process candidates"}</button>
            </div>
            <ol className="space-y-3">
              {selectedBatch.items.map((item) => (
                <CandidateCard
                  key={`${item.id}-${JSON.stringify(item.extracted_data)}`} item={item} busy={busyId === -1 || busyId === item.id}
                  duplicate={opportunities.find((opportunity) => opportunity.id === item.possible_duplicate_opportunity_id)}
                  onProcess={() => void runAction(item.id, () => api.processOpportunityItem(item.id), "Candidate processed.")}
                  onSave={(data) => runAction(item.id, () => api.updateOpportunityItem(item.id, data), "Edits saved. Review the candidate before approval.")}
                  onApprove={() => void runAction(item.id, () => api.approveOpportunityItem(item.id), "Candidate approved. You can now add it to your tracker.")}
                  onReject={() => { if (window.confirm("Reject this candidate? Its pasted source will remain saved.")) void runAction(item.id, () => api.rejectOpportunityItem(item.id), "Candidate rejected; the source record remains saved."); }}
                  onPromote={() => void runAction(item.id, () => api.promoteOpportunityItem(item.id), "Opportunity added to its category.")}
                  onMerge={() => void runAction(item.id, () => api.mergeOpportunityDuplicate(item.id, item.possible_duplicate_opportunity_id!), "Source linked to the existing opportunity.")}
                />
              ))}
            </ol>
          </>
        ) : <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">Save a paste or choose a batch to review its candidates.</p>}
      </section>

      <section aria-labelledby="categories-heading" className="space-y-3">
        <div>
          <h2 id="categories-heading" className="text-xl font-semibold text-[#211D2B]">Browse by category</h2>
          <p className="mt-1 text-sm text-[#777181]">Only approved candidates that you add to the tracker appear here.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {OPPORTUNITY_CATEGORIES.map((category) => {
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
                    {entries.map((opportunity) => <li key={opportunity.id} className="border-t border-[#F0EDF4] pt-3">
                      <p className="text-sm font-semibold text-[#342E40]">{opportunity.title}</p>
                      <p className="mt-1 text-xs text-[#777181]">{[opportunity.organization, opportunity.country].filter(Boolean).join(" · ") || "Institution and country not stated"}</p>
                      {opportunity.description && <p className="mt-2 line-clamp-3 text-xs leading-5 text-[#514B5E]">{opportunity.description}</p>}
                      <DeadlineSummary opportunity={opportunity} />
                      <Link to={"/candidate?opportunity_id=" + opportunity.id} className="mt-3 inline-flex min-h-9 items-center rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">
                        Assess readiness
                      </Link>
                    </li>)}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
