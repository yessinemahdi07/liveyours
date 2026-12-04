import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import GlobalOpportunityExplorer from "../components/GlobalOpportunityExplorer";
import { chunkCuratedOpportunitySources, findUnregisteredOpportunitySources, GLOBAL_OPPORTUNITY_SOURCES, toRegistryPayload, type GlobalOpportunitySource } from "../lib/global-opportunity-sources";
import type {
  CanonicalOpportunity,
  OpportunityCategory,
  OpportunityExtractedData,
  OpportunityIngestionItem,
  OpportunityIngestionResponse,
  OpportunitySourceRun,
  RegisteredOpportunitySource,
} from "../lib/contracts";
import {
  candidateStatusLabel,
  candidateTitleForReview,
  OPPORTUNITY_CATEGORIES,
} from "../lib/opportunities";

const SOURCE_CATEGORIES: RegisteredOpportunitySource["source_category"][] = [
  "university", "research", "employer", "job_board", "scholarship", "linkedin", "other",
];

function newIdempotencyKey(): string {
  return window.crypto.randomUUID();
}

function blankExtraction(): OpportunityExtractedData {
  return {
    schema_version: "1.0", title: null, category_id: null, opportunity_type: null, level: null,
    field: null, funding: null, stipend: null, funding_coverage: null, country: null,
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
  const [sources, setSources] = useState<RegisteredOpportunitySource[]>([]);
  const [sourceRuns, setSourceRuns] = useState<Record<number, OpportunitySourceRun[]>>({});
  const [sourceName, setSourceName] = useState("");
  const [sourceType, setSourceType] = useState<RegisteredOpportunitySource["source_type"]>("rss");
  const [sourceUrlDraft, setSourceUrlDraft] = useState("");
  const [sourceCategory, setSourceCategory] = useState<RegisteredOpportunitySource["source_category"]>("other");
  const [sourceCountry, setSourceCountry] = useState("");
  const [sourceScope, setSourceScope] = useState("");
  const [sourceEnabledDraft, setSourceEnabledDraft] = useState(true);
  const [sourceMaxEntries, setSourceMaxEntries] = useState(25);
  const [sourceRefreshMinutes, setSourceRefreshMinutes] = useState(360);
  const [sourceCategoryIds, setSourceCategoryIds] = useState<RegisteredOpportunitySource["category_ids"]>([]);
  const [editingSourceId, setEditingSourceId] = useState<number | null>(null);
  const [busySourceId, setBusySourceId] = useState<number | null>(null);
  const [sourceLoadError, setSourceLoadError] = useState("");
  const [sourceImportMessage, setSourceImportMessage] = useState("");
  const [sourceImportError, setSourceImportError] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [text, setText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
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
    try {
      const sourceResult = await api.getOpportunitySources();
      setSources(sourceResult.sources);
      setSourceLoadError("");
      const missingSources = findUnregisteredOpportunitySources(GLOBAL_OPPORTUNITY_SOURCES, sourceResult.sources);
      if (missingSources.length) {
        setSourceImportError("");
        try {
          let createdCount = 0;
          for (const sourceBatch of chunkCuratedOpportunitySources(missingSources.map(toRegistryPayload))) {
            const imported = await api.importCuratedOpportunitySources(sourceBatch);
            createdCount += imported.created_count;
          }
          const refreshedSources = await api.getOpportunitySources();
          setSources(refreshedSources.sources);
          setSourceImportMessage(createdCount > 0
            ? `${createdCount} curated opportunity sources were added to your registry. Manual links are references and are never fetched.`
            : "Your curated opportunity sources are already in the registry.");
        } catch {
          setSourceImportError("Curated sources could not all be saved automatically. Refresh this page to retry.");
        }
      } else {
        setSourceImportError("");
        setSourceImportMessage("");
      }
    } catch {
      setSourceLoadError("The source registry is unavailable. Check that migration 0008 has been applied.");
    }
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

  const resetSourceForm = () => {
    setSourceName("");
    setSourceType("rss");
    setSourceUrlDraft("");
    setSourceCategory("other");
    setSourceCountry("");
    setSourceScope("");
    setSourceEnabledDraft(true);
    setSourceMaxEntries(25);
    setSourceRefreshMinutes(360);
    setSourceCategoryIds([]);
    setEditingSourceId(null);
  };

  const saveSource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    setBusySourceId(editingSourceId ?? -1);
    const isEditing = editingSourceId !== null;
    const sourcePayload = {
      name: sourceName.trim(),
      source_type: sourceType,
      source_url: sourceUrlDraft.trim() || null,
      source_category: sourceCategory,
      geographic_scope: sourceScope.trim() || null,
      country: sourceCountry.trim() || null,
      enabled: sourceEnabledDraft,
      category_ids: sourceCategoryIds,
      max_entries: sourceMaxEntries,
      refresh_interval_minutes: sourceRefreshMinutes,
    };
    try {
      if (editingSourceId !== null) {
        const current = sources.find((source) => source.id === editingSourceId);
        if (!current) throw new Error("This source is no longer available. Refresh the page.");
        await api.updateOpportunitySource({ ...current, ...sourcePayload });
      } else {
        await api.createOpportunitySource(sourcePayload);
      }
      resetSourceForm();
      await refreshData();
      setStatusMessage(isEditing ? "Source updated." : "Source saved.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not save this source.");
    } finally {
      setBusySourceId(null);
    }
  };

  const editSource = (source: RegisteredOpportunitySource) => {
    setEditingSourceId(source.id);
    setSourceName(source.name);
    setSourceType(source.source_type);
    setSourceUrlDraft(source.source_url ?? "");
    setSourceCategory(source.source_category);
    setSourceCountry(source.country ?? "");
    setSourceScope(source.geographic_scope ?? "");
    setSourceEnabledDraft(source.enabled);
    setSourceMaxEntries(source.ingestion_config.max_entries);
    setSourceRefreshMinutes(source.ingestion_config.refresh_interval_minutes ?? 360);
    setSourceCategoryIds(source.category_ids);
    document.getElementById("sources-heading")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const toggleSource = async (source: RegisteredOpportunitySource) => {
    setBusySourceId(source.id);
    setErrorMessage("");
    try {
      await api.updateOpportunitySource({ ...source, enabled: !source.enabled });
      await refreshData();
      setStatusMessage(source.enabled ? "Source disabled." : "Source enabled.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update this source.");
    } finally {
      setBusySourceId(null);
    }
  };

  const ingestSource = async (source: RegisteredOpportunitySource) => {
    setBusySourceId(source.id);
    setErrorMessage("");
    setStatusMessage("Checking " + source.name + "…");
    try {
      const result = await api.ingestOpportunitySource(source.id, newIdempotencyKey());
      const run = result.run;
      if (run.batch_id) {
        const batch = await api.getOpportunityIngestionBatch(run.batch_id);
        setBatches((current) => [batch, ...current.filter((entry) => entry.batch.id !== batch.batch.id)]);
        setSelectedBatchId(batch.batch.id);
      }
      const [freshSources, history] = await Promise.all([
        api.getOpportunitySources(), api.getOpportunitySourceRuns(source.id),
      ]);
      setSources(freshSources.sources);
      setSourceRuns((current) => ({ ...current, [source.id]: history.runs }));
      setStatusMessage(run.created_count + " candidate" + (run.created_count === 1 ? "" : "s") + " added for review; " + run.duplicate_count + " duplicates skipped.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not check this source.");
      api.getOpportunitySources().then((result) => setSources(result.sources)).catch(() => undefined);
      api.getOpportunitySourceRuns(source.id).then((result) => setSourceRuns((current) => ({ ...current, [source.id]: result.runs }))).catch(() => undefined);
      setStatusMessage("");
    } finally {
      setBusySourceId(null);
    }
  };

  const loadSourceHistory = async (sourceId: number) => {
    try {
      const result = await api.getOpportunitySourceRuns(sourceId);
      setSourceRuns((current) => ({ ...current, [sourceId]: result.runs }));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not load source history.");
    }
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

  const addDirectorySource = async (resource: GlobalOpportunitySource) => {
    const sourceUrl = (resource.feedUrl ?? resource.url).trim().toLocaleLowerCase().replace(/\/+$/, "");
    if (sources.some((source) => source.source_url?.trim().toLocaleLowerCase().replace(/\/+$/, "") === sourceUrl)) {
      throw new Error("This source is already in your registry.");
    }
    const result = await api.createOpportunitySource(toRegistryPayload(resource));
    setSources((current) => [result.source, ...current.filter((source) => source.id !== result.source.id)]);
  };

  const categoryCounts = new Map(categories.map((category) => [category.id, category.opportunity_count]));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-4 py-6 sm:px-6 md:px-8 md:py-9">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Opportunity tracker</p>
        <h1 className="text-3xl font-bold tracking-tight text-[#211D2B]">Opportunities</h1>
        <p className="max-w-2xl text-sm leading-6 text-[#777181]">Paste announcements, review extracted facts, then approve and add them to your tracker.</p>
      </header>

      <GlobalOpportunityExplorer opportunities={opportunities} registeredSources={sources} onSaveSource={addDirectorySource} />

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

      <section id="sources-heading" aria-labelledby="sources-title" className="rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Discovery sources</p>
          <h2 id="sources-title" className="mt-1 text-xl font-semibold text-[#211D2B]">Source registry</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#777181]">The curated worldwide directory is added to this registry automatically. Public RSS/Atom feeds can be checked; manual links, including LinkedIn, remain references and are never fetched.</p>
        </div>
        <form onSubmit={(event) => void saveSource(event)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-xs font-semibold text-[#514B5E]">Source name
            <input required maxLength={160} value={sourceName} onChange={(event) => setSourceName(event.target.value)} placeholder="University opportunities" className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </label>
          <label className="block text-xs font-semibold text-[#514B5E]">Source type
            <select value={sourceType} onChange={(event) => setSourceType(event.target.value as RegisteredOpportunitySource["source_type"])} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="rss">Public RSS feed</option><option value="atom">Public Atom feed</option><option value="manual">Manual link or pasted source</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#514B5E]">{sourceType === "manual" ? "Reference URL (optional)" : "Feed URL"}
            <input required={sourceType !== "manual"} type="url" maxLength={2048} value={sourceUrlDraft} onChange={(event) => setSourceUrlDraft(event.target.value)} placeholder={sourceType === "manual" ? "https://www.linkedin.com/posts/…" : "https://example.org/opportunities.xml"} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </label>
          <label className="block text-xs font-semibold text-[#514B5E]">Source category
            <select value={sourceCategory} onChange={(event) => setSourceCategory(event.target.value as RegisteredOpportunitySource["source_category"])} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              {SOURCE_CATEGORIES.map((value) => <option key={value} value={value}>{value.replace("_", " ")}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#514B5E]">Country
            <input maxLength={100} value={sourceCountry} onChange={(event) => setSourceCountry(event.target.value)} placeholder="Optional" className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </label>
          <label className="block text-xs font-semibold text-[#514B5E]">Geographic scope
            <input maxLength={160} value={sourceScope} onChange={(event) => setSourceScope(event.target.value)} placeholder="Global, Europe, North Africa…" className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-[#514B5E]">
            <input type="checkbox" checked={sourceEnabledDraft} onChange={(event) => setSourceEnabledDraft(event.target.checked)} className="h-4 w-4 rounded border-[#DCD5E7] accent-violet-700" />
            Source enabled
          </label>
          {sourceType !== "manual" && <label className="block text-xs font-semibold text-[#514B5E]">Maximum entries per check (1–25)
            <input type="number" min={1} max={25} value={sourceMaxEntries} onChange={(event) => setSourceMaxEntries(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100" />
          </label>}
          {sourceType !== "manual" && <label className="block text-xs font-semibold text-[#514B5E]">Scheduled refresh
            <select value={sourceRefreshMinutes} onChange={(event) => setSourceRefreshMinutes(Number(event.target.value))} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value={60}>Every hour</option>
              <option value={360}>Every 6 hours</option>
              <option value={1440}>Daily</option>
              <option value={10080}>Weekly</option>
            </select>
          </label>}
          <fieldset className="sm:col-span-2 lg:col-span-3">
            <legend className="text-xs font-semibold text-[#514B5E]">Opportunity categories</legend>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
              {OPPORTUNITY_CATEGORIES.map((category) => (
                <label key={category.id} className="flex min-h-8 items-center gap-2 text-xs text-[#514B5E]">
                  <input type="checkbox" checked={sourceCategoryIds.includes(category.id)} onChange={(event) => setSourceCategoryIds((current) => event.target.checked ? [...current, category.id] : current.filter((id) => id !== category.id))} className="h-4 w-4 rounded border-[#DCD5E7] accent-violet-700" />
                  {category.label}
                </label>
              ))}
            </div>
          </fieldset>
          {sourceType !== "manual" && <p className="sm:col-span-2 lg:col-span-3 rounded-xl bg-[#F8F6FB] px-3 py-2 text-xs leading-5 text-[#777181]">Scheduled checks require the Cloudflare Worker to be deployed. Each check is capped at 512 KB, your configured entry limit (up to 25), two redirects, and 15 seconds. Entries are saved for review; no application is submitted.</p>}
          {sourceType === "manual" && <p className="sm:col-span-2 lg:col-span-3 rounded-xl bg-[#F8F6FB] px-3 py-2 text-xs leading-5 text-[#777181]">For LinkedIn or other manual sources, save the public link here, then paste content above with its source URL. LiveYours does not open restricted pages.</p>}
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-2">
            <button type="submit" disabled={busySourceId !== null} className="min-h-11 rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white transition hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:opacity-50">{busySourceId === -1 ? "Saving…" : editingSourceId === null ? "Add source" : "Save source"}</button>
            {editingSourceId !== null && <button type="button" onClick={resetSourceForm} className="min-h-11 rounded-xl border border-[#DCD5E7] px-4 text-sm font-semibold text-[#514B5E]">Cancel edit</button>}
          </div>
        </form>

        <div className="mt-5 space-y-3">
          {sourceLoadError && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{sourceLoadError}</p>}
          {sourceImportMessage && <p role="status" className="rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-900">{sourceImportMessage}</p>}
          {sourceImportError && <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{sourceImportError}</p>}
          {isLoading ? <p role="status" className="text-sm text-[#777181]">Loading registered sources…</p> : sources.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-[#FCFBFE] p-4 text-sm text-[#777181]">No sources registered yet. Add a public feed or a manual reference above.</p>
          ) : sources.map((source) => (
            <article key={source.id} className="rounded-2xl border border-[#EAE5F2] bg-[#FCFBFE] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-[#342E40]">{source.name}</h3>
                    <span className={source.enabled ? "rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800" : "rounded-full bg-[#F4F1F8] px-2.5 py-1 text-xs font-semibold text-[#6E697B]"}>{source.enabled ? "Enabled" : "Disabled"}</span>
                    <span className="rounded-full border border-[#EAE5F2] bg-white px-2.5 py-1 text-xs text-[#6E697B]">{source.source_type.toUpperCase()}</span>
                  </div>
                  <p className="mt-1 break-all text-xs text-violet-800">{source.source_url ?? "No external URL"}</p>
                  <p className="mt-1 text-xs text-[#777181]">{[source.source_category.replace("_", " "), source.country, source.geographic_scope, ...source.category_ids].filter(Boolean).join(" · ") || "No category or region specified"}</p>
                  <p className="mt-2 text-xs text-[#514B5E]">Last check: {source.last_attempted_at ? source.last_status.replace("_", " ") + " · " + new Date(source.last_attempted_at).toLocaleString() : "Never checked"}{source.last_error_code ? " · " + source.last_error_code.replace(/_/g, " ") : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {source.source_type !== "manual" && <button type="button" disabled={!source.enabled || busySourceId !== null} onClick={() => void ingestSource(source)} className="min-h-10 rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white disabled:opacity-50">{busySourceId === source.id ? "Checking…" : "Check feed"}</button>}
                  {source.source_type === "manual" && source.source_url && <button type="button" onClick={() => { setSourceUrl(source.source_url ?? ""); document.getElementById("opportunity-paste")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="min-h-10 rounded-xl border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E]">Paste content</button>}
                  <button type="button" disabled={busySourceId !== null} onClick={() => void toggleSource(source)} className="min-h-10 rounded-xl border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">{source.enabled ? "Disable" : "Enable"}</button>
                  <button type="button" onClick={() => editSource(source)} className="min-h-10 rounded-xl border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E]">Edit</button>
                  <button type="button" onClick={() => void loadSourceHistory(source.id)} className="min-h-10 rounded-xl border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E]">History</button>
                </div>
              </div>
              {sourceRuns[source.id] && <ol className="mt-3 space-y-2 border-t border-[#EAE5F2] pt-3">
                {sourceRuns[source.id].length === 0 ? <li className="text-xs text-[#777181]">No ingestion runs recorded.</li> : sourceRuns[source.id].map((run) => (
                  <li key={run.id} className="flex flex-wrap justify-between gap-2 text-xs text-[#514B5E]">
                    <span>{"Run " + run.id + " · " + run.status.replace("_", " ") + " · " + run.discovered_count + " found · " + run.created_count + " new · " + run.duplicate_count + " duplicates"}</span>
                    <span className="text-[#777181]">{run.error_code ? run.error_code.replace(/_/g, " ") : new Date(run.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ol>}
            </article>
          ))}
        </div>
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
