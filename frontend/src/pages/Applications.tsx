import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { ApplicationRecord, ApplicationStatus, CanonicalOpportunity } from "../lib/contracts";

const STATUS_OPTIONS: Array<{ value: ApplicationStatus; label: string }> = [
  { value: "saved", label: "Saved" }, { value: "interested", label: "Interested" },
  { value: "preparing", label: "Preparing" }, { value: "submitted", label: "Submitted" },
  { value: "interviewing", label: "Interviewing" }, { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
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
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-violet-700">Career workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B]">Applications</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[#777181]">Keep deadlines, next steps, documents and conversations beside each opportunity. Status changes are records only; LiveYours never submits an application.</p>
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
          {item.status !== "submitted" && <button type="button" disabled={busy} onClick={() => void markSubmitted()} className="min-h-10 rounded-lg bg-violet-50 px-3 text-xs font-semibold text-violet-800 disabled:opacity-50">Mark as submitted</button>}
        </div>
      </div>

      {item.required_documents.length > 0 && <fieldset className="mt-4 rounded-2xl bg-[#FCFBFE] p-3"><legend className="px-1 text-xs font-semibold text-[#514B5E]">Required documents</legend><div className="space-y-2">{item.required_documents.map((document, index) => <label key={`${document.name}-${index}`} className="flex min-h-9 items-center gap-2 text-sm text-[#514B5E]"><input type="checkbox" checked={document.complete} onChange={() => void toggleDocument(index)} className="h-4 w-4 accent-violet-700" />{document.name}</label>)}</div></fieldset>}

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
