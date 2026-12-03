import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type { CandidateProfile, CanonicalOpportunity, OpportunityRequirement, ReadinessAssessment, RoadmapAction } from "../lib/contracts";

const listFields: Array<keyof CandidateProfile> = ["education", "skills", "certifications", "experience", "projects", "research", "languages", "publications", "portfolios", "preferences", "goals", "documents", "evidence"];

function emptyProfile(): CandidateProfile {
  return { summary: "", professional_summary: "", education: [], skills: [], certifications: [], experience: [], projects: [], research: [], languages: [], publications: [], portfolios: [], documents: [], preferences: [], goals: [], evidence: [] };
}

function Candidate() {
  const [profile, setProfile] = useState<CandidateProfile>(emptyProfile);
  const [listDrafts, setListDrafts] = useState<Record<string, string>>({});
  const [opportunities, setOpportunities] = useState<CanonicalOpportunity[]>([]);
  const [roadmap, setRoadmap] = useState<RoadmapAction[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const requested = Number(new URLSearchParams(window.location.search).get("opportunity_id"));
    return Number.isSafeInteger(requested) && requested > 0 ? requested : null;
  });
  const [assessment, setAssessment] = useState<ReadinessAssessment | null>(null);
  const [requirements, setRequirements] = useState<OpportunityRequirement[]>([]);
  const [requirementsDraft, setRequirementsDraft] = useState("[]");
  const [completeness, setCompleteness] = useState(0);
  const [version, setVersion] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedOpportunity = useMemo(() => opportunities.find((item) => item.id === selectedId), [opportunities, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    Promise.all([api.getOpportunityRequirements(selectedId), api.getOpportunityAssessments(selectedId)]).then(([result, history]) => {
      if (!active) return;
      setRequirements(result.requirements);
      setRequirementsDraft(JSON.stringify(result.requirements, null, 2));
      setAssessment(history[0] ?? null);
    }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load readiness history."); });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getCandidateProfile(), api.getOpportunities(), api.getReadinessRoadmap()]).then(([saved, result, actions]) => {
      if (!active) return;
      setProfile(saved.profile);
      setListDrafts(Object.fromEntries(listFields.map((field) => [field, JSON.stringify(saved.profile[field], null, 2)])));
      setVersion(saved.profile_version);
      setCompleteness(saved.completeness.percent);
      setOpportunities(result.opportunities);
      setRoadmap(actions);
    }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load candidate workspace."); });
    return () => { active = false; };
  }, []);

  function updateList(field: keyof CandidateProfile, raw: string) {
    setListDrafts((current) => ({ ...current, [field]: raw }));
    setError("");
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const next = { ...profile };
      for (const field of listFields) {
        const value: unknown = JSON.parse(listDrafts[field] ?? "[]");
        if (!Array.isArray(value) || value.some((item) => typeof item !== "object" || item === null || Array.isArray(item))) throw new Error(`${field} must be a JSON array of objects.`);
        Object.assign(next, { [field]: value });
      }
      const saved = await api.saveCandidateProfile(next);
      setProfile(saved.profile); setVersion(saved.profile_version); setCompleteness(saved.completeness.percent);
      setListDrafts(Object.fromEntries(listFields.map((field) => [field, JSON.stringify(saved.profile[field], null, 2)])));
      setNotice(`Profile saved as version ${saved.profile_version}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save profile."); }
    finally { setBusy(false); }
  }

  async function assess() {
    if (!selectedId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.assessOpportunity(selectedId);
      setAssessment(result);
      setRoadmap(await api.getReadinessRoadmap());
      setNotice("Readiness snapshot saved. Later profile or opportunity edits will not change this result.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not assess this opportunity."); }
    finally { setBusy(false); }
  }

  async function saveRequirements() {
    if (!selectedId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const parsed: unknown = JSON.parse(requirementsDraft);
      if (!Array.isArray(parsed)) throw new Error("Requirements must be a JSON array.");
      const saved = await api.saveOpportunityRequirements(selectedId, parsed as OpportunityRequirement[]);
      setRequirements(saved.requirements); setRequirementsDraft(JSON.stringify(saved.requirements, null, 2)); setAssessment(null);
      setNotice(`Requirements saved as opportunity version ${saved.opportunity_version}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save requirements."); }
    finally { setBusy(false); }
  }

  async function updateAction(action: RoadmapAction, status: RoadmapAction["status"]) {
    try { await api.updateReadinessRoadmapAction(action.id, status); setRoadmap(await api.getReadinessRoadmap()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update roadmap item."); }
  }

  return <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-28 sm:px-6 md:py-8 md:pb-10">
    <header className="mb-6">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#777181]">Career and academic mobility</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B]">Candidate profile</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#777181]">Keep your claims and evidence together. Readiness is rule-based; missing information stays unknown.</p>
    </header>

    {(error || notice) && <div role={error ? "alert" : "status"} className={`mb-4 rounded-xl border px-4 py-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>{error || notice}</div>}

    <section aria-labelledby="profile-heading" className="mb-6 rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h2 id="profile-heading" className="text-lg font-semibold text-[#211D2B]">Your information</h2><p className="text-sm text-[#777181]">Version {version ?? "not saved"} · never inferred from an AI response</p></div>
        <div className="min-w-32" aria-label={`Profile ${completeness}% complete`}><div className="mb-1 flex justify-between text-xs font-semibold"><span>Completeness</span><span>{completeness}%</span></div><div className="h-2 overflow-hidden rounded-full bg-[#EEEAF3]"><div className="h-full bg-[#376B59]" style={{ width: `${completeness}%` }} /></div></div>
      </div>
      <form onSubmit={(event) => void saveProfile(event)} className="space-y-5">
        {(["summary", "professional_summary"] as const).map((key) => <label key={key} className="block text-sm font-semibold text-[#393443]">{key === "summary" ? "Personal summary" : "Professional summary"}<textarea value={profile[key]} maxLength={120000} onChange={(event) => setProfile((current) => ({ ...current, [key]: event.target.value }))} rows={3} className="mt-1.5 block min-h-24 w-full rounded-xl border border-[#DCD7E4] bg-white p-3 text-sm font-normal text-[#211D2B] outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100" placeholder="Add only information you can confirm." /></label>)}
        <div className="grid gap-4 sm:grid-cols-2">
          {listFields.map((field) => <label key={field} className="block text-sm font-semibold capitalize text-[#393443]">{field === "evidence" ? "Evidence portfolio" : field}<span className="mt-1 block text-xs font-normal text-[#777181]">JSON array of records. Evidence records may include id, evidence_type, date, verification_status, source, title and document_id.</span><textarea aria-label={`${field} JSON records`} value={listDrafts[field] ?? JSON.stringify(profile[field], null, 2)} onChange={(event) => updateList(field, event.target.value)} rows={4} spellCheck={false} className="mt-1.5 block min-h-28 w-full rounded-xl border border-[#DCD7E4] bg-[#FCFBFD] p-3 font-mono text-xs font-normal text-[#393443] outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100" /></label>)}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EEEAF3] pt-4"><button disabled={busy} className="min-h-11 rounded-xl bg-violet-700 px-5 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-60">{busy ? "Saving…" : "Save profile version"}</button><p className="text-xs text-[#777181]">Each changed save creates a historical version.</p></div>
      </form>
    </section>

    <section aria-labelledby="readiness-heading" className="mb-6 rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6">
      <h2 id="readiness-heading" className="text-lg font-semibold text-[#211D2B]">Opportunity readiness</h2>
      <p className="mt-1 text-sm leading-6 text-[#777181]">Eligibility tells you whether known mandatory criteria are met. Competitiveness summarizes profile alignment; it is not an admission or hiring probability.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row"><label className="flex-1 text-sm font-medium">Opportunity<select value={selectedId ?? ""} onChange={(event) => { setSelectedId(event.target.value ? Number(event.target.value) : null); setAssessment(null); }} className="mt-1 block min-h-11 w-full rounded-xl border border-[#DCD7E4] bg-white px-3"><option value="">Choose an opportunity</option>{opportunities.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><button type="button" disabled={busy || !selectedId || version === null} onClick={() => void assess()} className="self-end min-h-11 rounded-xl bg-[#211D2B] px-5 text-sm font-semibold text-white hover:bg-black disabled:opacity-50">Assess readiness</button></div>
      {selectedOpportunity && <p className="mt-3 text-xs text-[#777181]">{selectedOpportunity.organization || "Institution not listed"} · {selectedOpportunity.country || "Country not listed"}</p>}
      {selectedOpportunity && <div className="mt-4 rounded-xl border border-[#EAE5F2] p-4"><h3 className="font-semibold">Structured requirements</h3><p className="mt-1 text-sm leading-6 text-[#777181]">Keep the original wording exactly as published. Add a safe normalized value only when clear; use mandatory true, false, or null when uncertain. A valid row looks like: <code className="text-xs">&#123;"type":"language","original_text":"English C1","normalized":&#123;"language":"English","minimum_level":"C1"&#125;,"mandatory":true,"source_id":null&#125;</code></p><label className="mt-3 block text-sm font-medium">Requirements JSON<textarea aria-label="Opportunity requirements JSON" value={requirementsDraft} onChange={(event) => setRequirementsDraft(event.target.value)} rows={7} spellCheck={false} className="mt-1 block min-h-40 w-full rounded-xl border border-[#DCD7E4] bg-[#FCFBFD] p-3 font-mono text-xs outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100" /></label><button type="button" disabled={busy} onClick={() => void saveRequirements()} className="mt-3 min-h-10 rounded-xl border border-violet-200 px-4 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50">Save requirement version</button><p className="mt-2 text-xs text-[#777181]">{requirements.length} structured requirement(s). Saving preserves earlier opportunity and assessment versions.</p></div>}
      {assessment && <div className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-[#F4F2F6] p-4"><p className="text-xs font-semibold uppercase text-[#777181]">Competitiveness alignment</p><p className="mt-1 text-2xl font-bold">{assessment.competitiveness.score}<span className="text-sm font-medium"> / 100</span></p><p className="text-sm capitalize text-[#777181]">{assessment.competitiveness.tier.replace(/_/g, " ")}</p></div>{(["MET", "NOT_MET", "UNKNOWN"] as const).map((status) => <div key={status} className="rounded-xl border border-[#EAE5F2] p-4"><p className="text-xs font-semibold uppercase text-[#777181]">Eligibility {status.replace(/_/g, " ")}</p><p className="mt-1 text-2xl font-bold">{assessment.eligibility.summary[status]}</p></div>)}</div>
        <div className="rounded-xl border border-[#EAE5F2] p-4"><h3 className="font-semibold">Eligibility breakdown</h3><ul className="mt-3 space-y-3">{assessment.eligibility.requirements.map((entry, index) => <li key={index} className="border-t border-[#EEEAF3] pt-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{String((entry.requirement as Record<string, unknown>)?.original_text || "Requirement")}</span><span className="font-bold">{String(entry.status)}</span></div><p className="mt-1 text-[#777181]">{String(entry.explanation)}</p>{Array.isArray(entry.missing_information) && entry.missing_information.length > 0 && <p className="mt-1 text-amber-800">Missing: {entry.missing_information.map(String).join(", ")}</p>}</li>)}</ul></div>
        <div className="rounded-xl border border-[#EAE5F2] p-4"><h3 className="font-semibold">Alignment factors</h3><ul className="mt-2 grid gap-2 sm:grid-cols-2">{assessment.competitiveness.factors.map((factor) => <li key={String(factor.key)} className="rounded-lg bg-[#F9F8FA] p-3 text-sm"><div className="flex justify-between gap-3 font-semibold"><span>{String(factor.label)}</span><span>{String(factor.score)}/{String(factor.max_score)}</span></div><p className="mt-1 text-xs text-[#777181]">{String(factor.explanation)}</p></li>)}</ul><p className="mt-3 text-xs text-[#777181]">{assessment.competitiveness.notice}</p></div>
      </div>}
    </section>

    <section aria-labelledby="roadmap-heading" className="rounded-2xl border border-[#EAE5F2] bg-white p-4 shadow-sm sm:p-6"><h2 id="roadmap-heading" className="text-lg font-semibold">Improvement roadmap</h2><p className="mt-1 text-sm text-[#777181]">Suggestions are linked to assessed opportunities and can be updated as you progress.</p>{roadmap.length === 0 ? <p className="mt-4 rounded-xl bg-[#F9F8FA] p-4 text-sm text-[#777181]">Run a readiness assessment to create your first evidence-based actions.</p> : <ul className="mt-3 divide-y divide-[#EEEAF3]">{roadmap.map((action) => <li key={action.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{action.title}<span className="ml-2 rounded-full bg-[#F4F2F6] px-2 py-1 text-[10px] uppercase">{action.priority}</span></p><p className="mt-1 text-sm text-[#777181]">{action.reason}</p><p className="mt-1 text-xs text-[#777181]">{action.estimated_effort} · {action.supported_opportunity_ids.length} linked opportunity(s)</p></div><select aria-label={`Status for ${action.title}`} value={action.status} onChange={(event) => void updateAction(action, event.target.value as RoadmapAction["status"])} className="min-h-10 rounded-lg border border-[#DCD7E4] bg-white px-3 text-sm"><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="dismissed">Dismissed</option></select></li>)}</ul>}</section>
  </div>;
}

export default Candidate;
