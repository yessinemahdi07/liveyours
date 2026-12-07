import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { ApplicationRecord, ApplicationStatus, CanonicalOpportunity, ApplicationDocumentType, ApplicationDocumentVersion } from "../lib/contracts";
import SectionArtwork from "../components/SectionArtwork";

const STATUS_OPTIONS: Array<{ value: ApplicationStatus; label: string }> = [
  { value: "interested", label: "Interested" }, { value: "saved", label: "Saved" },
  { value: "preparing", label: "Preparing" }, { value: "ready_to_apply", label: "Ready to apply" },
  { value: "submitted", label: "Submitted" }, { value: "under_review", label: "Under review" },
  { value: "interviewing", label: "Interviewing" }, { value: "interview", label: "Interview" },
  { value: "assessment", label: "Assessment" }, { value: "offer", label: "Offer" },
  { value: "accepted", label: "Accepted" }, { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" }, { value: "expired", label: "Expired" },
  { value: "archived", label: "Archived" },
];
const DOCUMENT_OPTIONS: Array<{ value: ApplicationDocumentType; label: string }> = [
  { value: "cv", label: "CV" }, { value: "cover_letter", label: "Cover letter" },
  { value: "motivation_letter", label: "Motivation letter" }, { value: "statement_of_purpose", label: "Statement of purpose" },
  { value: "research_statement", label: "Research statement" }, { value: "recruiter_email", label: "Recruiter email" },
  { value: "project_description", label: "Project description" },
];

export default function Applications() {
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [opportunities, setOpportunities] = useState<CanonicalOpportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [opportunityId, setOpportunityId] = useState("");
  const [deadline, setDeadline] = useState("");
  const [documents, setDocuments] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [applicationResult, opportunityResult] = await Promise.all([api.getApplications(), api.getOpportunities()]);
      setApplications(applicationResult.applications);
      setOpportunities(opportunityResult.opportunities);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load your application tracker.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getApplications(), api.getOpportunities()]).then(([applicationResult, opportunityResult]) => {
      if (!active) return;
      setApplications(applicationResult.applications);
      setOpportunities(opportunityResult.opportunities);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load your application tracker.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const trackedIds = useMemo(() => new Set(applications.map((item) => item.opportunity_id)), [applications]);
  const available = opportunities.filter((opportunity) => !trackedIds.has(opportunity.id));

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!opportunityId) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await api.createApplication({
        opportunity_id: Number(opportunityId),
        application_deadline: deadline || null,
        required_documents: documents.split("\n").map((value) => value.trim()).filter(Boolean),
        notes,
      });
      setOpportunityId(""); setDeadline(""); setDocuments(""); setNotes("");
      setNotice("Opportunity added to your application tracker.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this application.");
    } finally {
      setSaving(false);
    }
  };

  const update = async (id: number, data: Parameters<typeof api.updateApplication>[1], message = "Application updated.") => {
    setError(""); setNotice("");
    try {
      const result = await api.updateApplication(id, data);
      setApplications((current) => current.map((item) => item.id === id ? result.application : item));
      setNotice(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this application.");
    }
  };

  const addEvent = async (id: number, content: string, eventType: "note" | "contact" | "interview" | "other") => {
    setError("");
    try {
      await api.addApplicationEvent(id, { event_type: eventType, content });
      await load();
      setNotice("Activity added to the application history.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this activity.");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 pb-8 sm:p-6 lg:p-8">
      <header className="flex items-center justify-between gap-4">
        <div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Career workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B]">Applications</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[#777181]">Keep deadlines, next steps, documents and conversations beside each opportunity. Status changes are records only; LiveYours never submits an application.</p>
        </div>
        <SectionArtwork variant="applications" />
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-violet-100 bg-violet-50 px-4 py-3 text-sm text-violet-900">{notice}</p>}

      <section aria-labelledby="add-application-title" className="rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
        <h2 id="add-application-title" className="text-lg font-semibold text-[#211D2B]">Track an opportunity</h2>
        <p className="mt-1 text-sm text-[#777181]">Only opportunities already approved and added to your tracker can be selected.</p>
        <form onSubmit={(event) => void create(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#514B5E]">Opportunity
            <select required value={opportunityId} onChange={(event) => setOpportunityId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal">
              <option value="">Choose an opportunity</option>
              {available.map((item) => <option key={item.id} value={item.id}>{item.title}{item.organization ? ` · ${item.organization}` : ""}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-[#514B5E]">Application deadline
            <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 text-sm font-normal" />
          </label>
          <label className="text-xs font-semibold text-[#514B5E] sm:col-span-2">Required documents, one per line
            <textarea rows={3} maxLength={8_000} value={documents} onChange={(event) => setDocuments(event.target.value)} placeholder="CV&#10;Transcript&#10;Statement of purpose" className="mt-1 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 py-2 text-sm font-normal" />
          </label>
          <label className="text-xs font-semibold text-[#514B5E] sm:col-span-2">Notes
            <textarea rows={3} maxLength={10_000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What should you prepare or verify?" className="mt-1 w-full rounded-xl border border-[#DCD5E7] bg-white px-3 py-2 text-sm font-normal" />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving || !opportunityId} className="min-h-11 rounded-xl bg-[#7C3AED] px-5 text-sm font-semibold text-white hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:opacity-50">{saving ? "Saving…" : "Add to applications"}</button>
          </div>
        </form>
        {!loading && available.length === 0 && opportunities.length > 0 && <p className="mt-3 text-xs text-[#777181]">Every saved opportunity is already in your tracker.</p>}
      </section>

      <section aria-labelledby="application-list-title" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div><h2 id="application-list-title" className="text-xl font-semibold text-[#211D2B]">Your application pipeline</h2><p className="mt-1 text-sm text-[#777181]">{applications.length} tracked {applications.length === 1 ? "opportunity" : "opportunities"}</p></div>
          <button type="button" onClick={() => void load()} disabled={loading} className="min-h-10 rounded-xl border border-[#DCD5E7] px-3 text-sm font-semibold text-[#514B5E] disabled:opacity-50">Refresh</button>
        </div>
        {loading ? <p role="status" className="rounded-2xl border border-[#EAE5F2] bg-white p-5 text-sm text-[#777181]">Loading applications…</p>
          : applications.length === 0 ? <p className="rounded-2xl border border-dashed border-[#DCD5E7] bg-white p-5 text-sm text-[#777181]">Your tracker is empty. Add an approved opportunity above to plan an application.</p>
            : <div className="space-y-3">{applications.map((item) => <ApplicationCard key={item.id} item={item} onUpdate={update} onAddEvent={addEvent} />)}</div>}
      </section>
    </div>
  );
}

function ApplicationCard({
  item, onUpdate, onAddEvent,
}: {
  item: ApplicationRecord;
  onUpdate: (id: number, data: Parameters<typeof api.updateApplication>[1], message?: string) => Promise<void>;
  onAddEvent: (id: number, content: string, eventType: "note" | "contact" | "interview" | "other") => Promise<void>;
}) {
  const [notes, setNotes] = useState(item.notes);
  const [applicationUrl, setApplicationUrl] = useState(item.application_url ?? item.opportunity_application_url ?? "");
  const [contactName, setContactName] = useState(item.contact_name ?? "");
  const [contactEmail, setContactEmail] = useState(item.contact_email ?? "");
  const [nextAction, setNextAction] = useState(item.next_action ?? "");
  const [nextActionAt, setNextActionAt] = useState(item.next_action_at ?? "");
  const [eventText, setEventText] = useState("");
  const [eventType, setEventType] = useState<"note" | "contact" | "interview" | "other">("note");
  const [busy, setBusy] = useState(false);

  const saveDetails = async () => {
    setBusy(true);
    await onUpdate(item.id, { notes, application_url: applicationUrl || null, contact_name: contactName || null, contact_email: contactEmail || null, next_action: nextAction || null, next_action_at: nextActionAt || null }, "Application details saved.");
    setBusy(false);
  };

  const toggleDocument = async (index: number) => {
    const required_documents = item.required_documents.map((document, documentIndex) => documentIndex === index ? { ...document, complete: !document.complete } : document);
    await onUpdate(item.id, { required_documents }, "Document checklist updated.");
  };

  const markSubmitted = async () => {
    setBusy(true);
    await onUpdate(item.id, { status: "submitted", submitted_at: new Date().toISOString().slice(0, 10) }, "Submission recorded in your tracker.");
    setBusy(false);
  };

  return (
    <article className="rounded-3xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="font-semibold text-[#211D2B]">{item.opportunity_title}</h3><p className="mt-1 text-xs text-[#777181]">{[item.organization, item.country].filter(Boolean).join(" · ") || "Institution not listed"}</p></div>
        <label className="text-xs font-semibold text-[#514B5E]">Status
          <select aria-label={`Status for ${item.opportunity_title}`} value={item.status} onChange={(event) => void onUpdate(item.id, { status: event.target.value as ApplicationStatus })} className="ml-2 min-h-9 rounded-lg border border-[#DCD5E7] bg-white px-2 text-sm font-medium text-violet-800">
            {STATUS_OPTIONS.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[#514B5E]">Application deadline
          <input type="date" aria-label={`Deadline for ${item.opportunity_title}`} value={item.application_deadline ?? ""} onChange={(event) => void onUpdate(item.id, { application_deadline: event.target.value || null })} className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] bg-white px-2 text-sm font-normal" />
        </label>
        <div className="flex items-end gap-2">
          {(item.application_url || item.opportunity_application_url) && <a href={item.application_url || item.opportunity_application_url || undefined} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50">Official application page</a>}
          {["saved", "interested", "preparing", "ready_to_apply"].includes(item.status) && <button type="button" disabled={busy} onClick={() => void markSubmitted()} className="min-h-10 rounded-lg bg-violet-50 px-3 text-xs font-semibold text-violet-800 disabled:opacity-50">Mark as submitted</button>}
        </div>
      </div>

      {item.required_documents.length > 0 && <fieldset className="mt-4 rounded-2xl bg-[#FCFBFE] p-3"><legend className="px-1 text-xs font-semibold text-[#514B5E]">Required documents</legend><div className="space-y-2">{item.required_documents.map((document, index) => <label key={`${document.name}-${index}`} className="flex min-h-9 items-center gap-2 text-sm text-[#514B5E]"><input type="checkbox" checked={document.complete} onChange={() => void toggleDocument(index)} className="h-4 w-4 accent-violet-700" />{document.name}</label>)}</div></fieldset>}

      <ApplicationDocuments applicationId={item.id} />

      <details className="mt-4 rounded-2xl border border-[#F0EDF4] p-3">
        <summary className="min-h-8 cursor-pointer py-1 text-sm font-semibold text-[#514B5E]">Notes, contact and next action</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#514B5E]">Contact name<input maxLength={160} value={contactName} onChange={(event) => setContactName(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] px-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-[#514B5E]">Contact email<input type="email" maxLength={254} value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] px-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-[#514B5E] sm:col-span-2">Application link<input type="url" maxLength={2_048} value={applicationUrl} onChange={(event) => setApplicationUrl(event.target.value)} placeholder="https://institution.example/apply" className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] px-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-[#514B5E] sm:col-span-2">Notes<textarea maxLength={10_000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full rounded-lg border border-[#DCD5E7] px-2 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-[#514B5E]">Next action<input maxLength={500} value={nextAction} onChange={(event) => setNextAction(event.target.value)} placeholder="Request a recommendation" className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] px-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-[#514B5E]">Target date<input type="date" value={nextActionAt} onChange={(event) => setNextActionAt(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] px-2 text-sm font-normal" /></label>
          <button type="button" disabled={busy} onClick={() => void saveDetails()} className="min-h-10 justify-self-start rounded-lg bg-[#7C3AED] px-4 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save details"}</button>
        </div>
      </details>

      <div className="mt-4 border-t border-[#F0EDF4] pt-3">
        <form onSubmit={(event) => { event.preventDefault(); const content = eventText.trim(); if (!content) return; void onAddEvent(item.id, content, eventType).then(() => setEventText("")); }} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`event-type-${item.id}`}>Activity type</label>
          <select id={`event-type-${item.id}`} value={eventType} onChange={(event) => setEventType(event.target.value as typeof eventType)} className="min-h-10 rounded-lg border border-[#DCD5E7] bg-white px-2 text-xs"><option value="note">Note</option><option value="contact">Contact</option><option value="interview">Interview</option><option value="other">Other</option></select>
          <label className="sr-only" htmlFor={`event-content-${item.id}`}>Add application activity</label>
          <input id={`event-content-${item.id}`} maxLength={4_000} value={eventText} onChange={(event) => setEventText(event.target.value)} placeholder="Record an interaction or note" className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#DCD5E7] px-3 text-sm" />
          <button type="submit" disabled={!eventText.trim()} className="min-h-10 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">Add history</button>
        </form>
        {item.events.length > 0 && <ol className="mt-3 space-y-2">{item.events.slice(0, 5).map((entry) => <li key={entry.id} className="text-xs text-[#514B5E]"><span className="font-semibold capitalize">{entry.event_type}</span> · {entry.occurred_at ?? new Date(entry.created_at).toLocaleDateString()} · {entry.content}</li>)}</ol>}
      </div>
    </article>
  );
}

function ApplicationDocuments({ applicationId }: { applicationId: number }) {
  const [documents, setDocuments] = useState<ApplicationDocumentVersion[]>([]);
  const [documentType, setDocumentType] = useState<ApplicationDocumentType>("cover_letter");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const matching = documents.filter((document) => document.document_type === documentType).sort((a, b) => b.version - a.version);
  const current = matching[0];

  const load = async () => {
    setLoading(true); setError("");
    try {
      const result = await api.getApplicationDocuments(applicationId);
      setDocuments(result.documents);
      setLoaded(true);
      const latest = result.documents.filter((document) => document.document_type === documentType).sort((a, b) => b.version - a.version)[0];
      setDraft(latest?.content ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load application documents.");
    } finally { setLoading(false); }
  };

  const generate = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.createApplicationDocument(applicationId, documentType);
      setDocuments((items) => [result.document, ...items]);
      setDraft(result.document.content);
      setNotice("A private draft scaffold was saved. Review every line before using it.");
      if (result.missing_information.length) setNotice(`${result.missing_information.length} item(s) still need your input. The draft contains prompts for those gaps.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create a draft."); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!draft.trim()) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.createApplicationDocument(applicationId, documentType, draft);
      setDocuments((items) => [result.document, ...items]);
      setDraft(result.document.content);
      setNotice(`Saved as version ${result.document.version}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save a document version."); }
    finally { setBusy(false); }
  };

  const approve = async () => {
    if (!current || draft !== current.content) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.approveApplicationDocument(applicationId, current.id);
      setDocuments((items) => items.map((document) => document.id === current.id ? result.document : document));
      setNotice(`Version ${result.document.version} marked approved for your own use.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not approve this version."); }
    finally { setBusy(false); }
  };

  const restore = async (version: ApplicationDocumentVersion) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.restoreApplicationDocument(applicationId, version.id);
      setDocuments((items) => [result.document, ...items]);
      setDraft(result.document.content);
      setNotice(`Restored version ${version.version} as new version ${result.document.version}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not restore this version."); }
    finally { setBusy(false); }
  };

  const download = () => {
    if (!draft) return;
    const file = new Blob([draft], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url; link.download = `liveyours-${documentType}-application-${applicationId}.txt`;
    link.click(); URL.revokeObjectURL(url);
  };

  const downloadExport = async (format: "docx" | "pdf") => {
    if (!current || draft !== current.content) return;
    setExporting(true); setError(""); setNotice("");
    try {
      const file = await api.downloadApplicationDocument(applicationId, current.id, format);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url; link.download = `liveyours-${documentType}-application-${applicationId}-v${current.version}.${format}`;
      link.click(); URL.revokeObjectURL(url);
      setNotice(`Downloaded saved version ${current.version} as ${format.toUpperCase()}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export this saved version.");
    } finally { setExporting(false); }
  };

  return (
    <details className="mt-4 rounded-2xl border border-[#EEEAF3] bg-[#FCFBFE] p-3" onToggle={(event) => { if (event.currentTarget.open && !loaded && !loading) void load(); }}>
      <summary className="min-h-9 cursor-pointer py-1 text-sm font-semibold text-violet-800">Application documents {documents.length > 0 && <span className="ml-1 text-xs font-normal text-[#777181]">{documents.length} saved version(s)</span>}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs leading-5 text-[#777181]">Draft scaffolds use only profile claims linked to evidence marked verified. No profile text is sent to an AI provider. Review and edit before approval; approval does not submit an application. PDF export supports Western European text; use DOCX for other writing systems.</p>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-violet-50 p-2 text-xs text-violet-900">{notice}</p>}
        <label htmlFor={`application-document-type-${applicationId}`} className="block text-xs font-semibold text-[#514B5E]">Document type
          <select id={`application-document-type-${applicationId}`} name={`application-document-type-${applicationId}`} value={documentType} onChange={(event) => { const next = event.target.value as ApplicationDocumentType; setDocumentType(next); const latest = documents.filter((doc) => doc.document_type === next).sort((a, b) => b.version - a.version)[0]; setDraft(latest?.content ?? ""); }} className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD5E7] bg-white px-3 text-sm">
            {DOCUMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || loading} onClick={() => void generate()} className="min-h-10 rounded-lg bg-[#7C3AED] px-3 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Create draft scaffold"}</button>
          <button type="button" disabled={busy || !draft.trim()} onClick={() => void save()} className="min-h-10 rounded-lg border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">Save as new version</button>
          <button type="button" disabled={!draft.trim()} onClick={download} className="min-h-10 rounded-lg border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">Download .txt</button>
          <button type="button" disabled={exporting || !current || draft !== current.content} onClick={() => void downloadExport("docx")} className="min-h-10 rounded-lg border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">{exporting ? "Preparing…" : "Download .docx"}</button>
          <button type="button" disabled={exporting || !current || draft !== current.content} onClick={() => void downloadExport("pdf")} className="min-h-10 rounded-lg border border-[#DCD5E7] bg-white px-3 text-xs font-semibold text-[#514B5E] disabled:opacity-50">Download .pdf</button>
          <button type="button" disabled={busy || !current || current.approval_status === "approved" || draft !== current.content} onClick={() => void approve()} className="min-h-10 rounded-lg border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-800 disabled:opacity-50">Approve saved version</button>
        </div>
        {loading ? <p role="status" className="text-xs text-[#777181]">Loading saved versions…</p> : null}
        {loaded && matching.length > 0 && <div className="space-y-2" aria-label="Saved document versions">{matching.map((version) => <div key={version.id} className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setDraft(version.content)} className={`min-h-9 rounded-lg border px-2 text-xs ${current?.id === version.id ? "border-violet-300 bg-violet-50 text-violet-800" : "border-[#DCD5E7] bg-white text-[#514B5E]"}`}>v{version.version}{version.approval_status === "approved" ? " · approved" : ""}</button>{version.id !== current?.id && <button type="button" disabled={busy} onClick={() => void restore(version)} className="min-h-9 rounded-lg border border-[#DCD5E7] bg-white px-2 text-xs font-semibold text-[#514B5E] disabled:opacity-50">Restore as new version</button>}</div>)}</div>}
        <label htmlFor={`application-document-draft-${applicationId}`} className="block text-xs font-semibold text-[#514B5E]">Editable draft<textarea id={`application-document-draft-${applicationId}`} name={`application-document-draft-${applicationId}`} maxLength={50_000} rows={12} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Create a draft scaffold or write your own text. Saving creates an immutable new version." className="mt-1 w-full rounded-xl border border-[#DCD5E7] bg-white p-3 font-mono text-xs font-normal leading-5 text-[#393443]" /></label>
      </div>
    </details>
  );
}
