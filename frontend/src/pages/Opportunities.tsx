import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  candidateDescriptionPreview,
  candidateLocationForReview,
  candidateProviderForReview,
  normalizeOpportunityExtractedData,
  OPPORTUNITY_CATEGORIES,
  safeExternalOpportunityUrl,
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
  const category = OPPORTUNITY_CATEGORIES.find((entry) => entry.id === data.category_id)
    ?? OPPORTUNITY_CATEGORIES.find((entry) => entry.id === item.candidate_classification);
  const sourceText = `${item.candidate_description}\n${item.original_excerpt}`;
  const location = candidateLocationForReview(data.city, data.country, sourceText);
  const provider = candidateProviderForReview(data.host_institution, data.title ?? item.candidate_title, sourceText);
  const opportunityType = [data.opportunity_type, data.level].filter(Boolean).join(" · ") || category?.label || "Type not classified";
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
  const websiteUrl = safeExternalOpportunityUrl(data.application_url)
    ?? safeExternalOpportunityUrl(data.source_post_url)
    ?? safeExternalOpportunityUrl(sourceUrl)
    ?? item.associated_urls.map(safeExternalOpportunityUrl).find(Boolean)
    ?? null;

  return (
    <li className="ly-listing-card flex min-w-0 flex-col rounded-[22px] border p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="mt-1 font-semibold text-[#211D2B]">{candidateTitleForReview(data.title ?? item.candidate_title)}</h3>
        </div>
        <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
          {deadlineText && (
            <span
              className="max-w-full truncate rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 sm:max-w-56"
              title={`Deadline: ${deadlineText}`}
              aria-label={`Deadline: ${deadlineText}`}
            >
              Deadline · {deadlineText}
            </span>
          )}
          <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">
            {candidateStatusLabel(item.processing_status)}
          </span>
        </div>
      </div>

      {!editing && (
        <div className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Detail label="Location" value={location} />
          <Detail label="Type" value={opportunityType} />
          <Detail label="Field" value={data.field ?? "Not stated"} />
          <Detail label="Level" value={data.level ?? "Not stated"} />
          {category && <Detail label="Category" value={category.label} />}
          <Detail label="Provider" value={provider || "Not stated in source"} />
          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Description{item.provider_name ? " · AI summary" : ""}</p>
            <p className="mt-1 text-sm leading-6 text-[#514B5E]">{descriptionPreview || "Description not available yet."}</p>
            {fullSourceText.length > descriptionPreview.length && (
              <details className="mt-1 text-sm text-violet-800">
                <summary className="min-h-8 w-fit cursor-pointer py-1 font-medium">Voir plus</summary>
                <p className="whitespace-pre-wrap text-sm leading-6 text-[#514B5E]">{fullSourceText}</p>
              </details>
            )}
          </div>
          <div className="sm:col-span-2"><Detail label="Eligibility" value={data.eligibility ?? "Not stated"} /></div>
          <Detail label="Funding" value={[data.funding, data.stipend, data.funding_coverage].filter(Boolean).join(" · ") || "Not stated"} />
          <div className="sm:col-span-2"><Detail label="Requirements" value={data.requirements.join(" · ") || "Not stated"} /></div>
          <div className="sm:col-span-2"><Detail label="Language requirements" value={data.language_requirements.join(" · ") || "Not stated"} /></div>
          {(data.deadlines.length > 0 || data.application_deadline || data.admission_deadline || data.funding_deadline || data.registration_deadline) && (
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#777181]">Deadlines</p>
              <ul className="mt-1 space-y-1 text-sm text-[#514B5E]">
                {(data.deadlines.length ? data.deadlines : [
                  ...(data.application_deadline ? [{ deadline_type: "application", original_text: data.application_deadline, normalized_date: null, state: "unknown", verification_status: "unverified" }] : []),
                  ...(data.admission_deadline ? [{ deadline_type: "admission", original_text: data.admission_deadline, normalized_date: null, state: "unknown", verification_status: "unverified" }] : []),
                  ...(data.funding_deadline ? [{ deadline_type: "funding", original_text: data.funding_deadline, normalized_date: null, state: "unknown", verification_status: "unverified" }] : []),
                  ...(data.registration_deadline ? [{ deadline_type: "registration", original_text: data.registration_deadline, normalized_date: null, state: "unknown", verification_status: "unverified" }] : []),
                ]).map((deadline, index) => (
                  <li key={`${deadline.deadline_type}-${index}`}>
                    <span className="font-medium capitalize">{deadline.deadline_type}:</span> {deadline.original_text}
                    {deadline.normalized_date && ` · ${deadline.normalized_date}`}
                    {` · ${deadline.state} · ${deadline.verification_status}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Detail label="Availability" value={data.status} />
          <Detail label="Confidence" value={data.confidence === null ? "Unknown" : `${Math.round(data.confidence * 100)}%`} />
          {data.missing_fields.length > 0 && (
            <p className="sm:col-span-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Needs review: {data.missing_fields.join(", ")}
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
            <button type="button" disabled={saving} onClick={() => { setEditing(false); setDraft(data); setRequirementsText(listText(data.requirements)); setLanguageRequirementsText(listText(data.language_requirements)); setDeadlinesText(data.deadlines.map((deadline) => `${deadline.deadline_type} | ${deadline.original_text}`).join("\n")); }} className="min-h-10 rounded-xl border border-[#DCD5E7] px-4 text-sm font-semibold text-[#514B5E] disabled:opacity-50">Cancel</button>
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

      {websiteUrl && (
        <div className="mt-4">
          <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="ly-listing-link inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold text-white transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200">
            Open opportunity website <span className="ml-2" aria-hidden="true">↗</span>
          </a>
        </div>
      )}

      {item.associated_urls.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-[#777181]">Source references</p>
          <ul className="mt-1 space-y-1">{item.associated_urls.map((url) => <li key={url} className="break-all text-xs text-violet-800">{url}</li>)}</ul>
        </div>
      )}
      {!editing && <div className="mt-4 flex flex-wrap gap-2">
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
  const autoProcessedIdsRef = useRef(new Set<number>());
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
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Opportunity tracker</p>
          <h1 className="text-3xl font-bold tracking-tight text-[#211D2B]">Opportunities</h1>
          <p className="max-w-2xl text-sm leading-6 text-[#777181]">Paste announcements, review extracted facts, then approve and add them to your tracker.</p>
        </div>
        <Link to="/sources" className="inline-flex min-h-11 items-center rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(109,40,217,0.18)] transition hover:-translate-y-0.5 hover:bg-violet-800 hover:shadow-[0_10px_24px_rgba(109,40,217,0.22)] active:translate-y-0 active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none">Manage sources</Link>
      </header>

      <GlobalOpportunityExplorer opportunities={opportunities} />

      <section aria-labelledby="listings-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E9E5EF] pb-3">
          <div>
            <h2 id="listings-heading" className="text-xl font-semibold text-[#211D2B]">Opportunity listings</h2>
            <p className="mt-1 text-sm text-[#777181]">Saved listings are summarized and organized automatically. Check the source and opportunity details, then approve a listing to add it to your tracker and map.</p>
          </div>
          <span className="rounded-full border border-[#E8E2F1] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#655C75] shadow-[0_1px_2px_rgba(33,24,54,0.035)]">{savedCandidates.length} listings</span>
        </div>
        {isLoading ? <p role="status" className="text-sm text-[#777181]">Loading opportunity listings…</p> : savedCandidates.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">No saved listings are waiting for review.</p>
        ) : (
          <ol className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {savedCandidates.map(({ batchId, sourceUrl, item }) => (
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
      </section>
    </div>
  );
}
