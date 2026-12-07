import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock3, RotateCw, Workflow } from "lucide-react";
import { api } from "../lib/api";
import type { BackgroundJob, BackgroundJobSummary } from "../lib/contracts";
import SectionArtwork from "../components/SectionArtwork";

const STATUS_LABELS: Record<BackgroundJob["status"], string> = {
  queued: "Queued", running: "Running", retry: "Retry scheduled", succeeded: "Succeeded", dead: "Needs attention",
};

const EMPTY_SUMMARY: BackgroundJobSummary = {
  checked_at: "", queued: 0, retry: 0, running: 0, dead: 0, succeeded_last_24h: 0, last_succeeded_at: null,
};

function relativeTime(value: string | null, checkedAt: string) {
  if (!value) return "No completed job yet";
  const minutes = Math.max(0, Math.floor((new Date(checkedAt).getTime() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export default function Automation() {
  const [jobs, setJobs] = useState<BackgroundJob[]>([]);
  const [summary, setSummary] = useState<BackgroundJobSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const result = await api.getBackgroundJobs();
      setJobs(result.jobs);
      setSummary(result.summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Automation history could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    const refreshTimer = window.setInterval(() => { if (active) void load(true); }, 30_000);
    return () => { active = false; window.clearInterval(refreshTimer); };
  }, [load]);

  const retry = async (id: number) => {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await api.retryBackgroundJob(id);
      setNotice("The job was queued for another attempt.");
      await load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The job could not be retried.");
    } finally {
      setBusyId(null);
    }
  };

  const openCount = summary.queued + summary.retry + summary.running;
  const recent = summary.last_succeeded_at
    ? summary.checked_at.length > 0 && new Date(summary.checked_at).getTime() - new Date(summary.last_succeeded_at).getTime() < 10 * 60_000
    : false;
  const health = summary.dead > 0
    ? { label: "Needs attention", detail: `${summary.dead} job${summary.dead === 1 ? "" : "s"} failed after retrying.`, icon: AlertTriangle, style: "text-rose-700 bg-rose-50 border-rose-100" }
    : openCount > 0 && recent
      ? { label: "Catching up", detail: `${openCount} job${openCount === 1 ? "" : "s"} waiting while completed work continues.`, icon: Activity, style: "text-indigo-800 bg-indigo-50 border-indigo-100" }
      : recent
        ? { label: "Processing normally", detail: "A background task completed recently.", icon: CheckCircle2, style: "text-teal-800 bg-teal-50 border-teal-100" }
        : { label: "No recent completion", detail: "The queue has not recorded a completion in the last 10 minutes.", icon: Clock3, style: "text-sky-800 bg-sky-50 border-sky-100" };
  const HealthIcon = health.icon;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 pb-8 sm:p-6 md:p-8">
      <header className="ly-page-intro relative isolate flex items-center justify-between gap-5 overflow-hidden rounded-[1.75rem] border border-[#E1E6F4] px-5 py-5 shadow-[0_12px_34px_rgba(60,68,122,0.06)] sm:px-7 sm:py-6">
        <div className="relative z-10 min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-violet-700">Operations</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B] sm:text-3xl">Automation</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#625E71]">Supabase Cron checks the durable queue every minute. Each request processes one task, so longer feed checks cannot hold the scheduler open.</p>
        </div>
        <SectionArtwork variant="automation" />
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-violet-100 bg-violet-50 p-3 text-sm text-violet-900">{notice}</p>}

      <section className={`flex items-start gap-3 rounded-2xl border p-4 sm:p-5 ${health.style}`} aria-live="polite">
        <HealthIcon className="mt-0.5 shrink-0" size={20} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{health.label}</h2>
          <p className="mt-1 text-sm leading-6 opacity-90">{health.detail} Last completed: {relativeTime(summary.last_succeeded_at, summary.checked_at)}. {summary.succeeded_last_24h} task{summary.succeeded_last_24h === 1 ? "" : "s"} completed in the last 24 hours.</p>
        </div>
        <Workflow size={22} className="hidden shrink-0 opacity-50 sm:block" aria-hidden="true" />
      </section>

      <section aria-label="Background queue status" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Waiting", value: summary.queued + summary.retry, tone: "text-indigo-700" },
          { label: "In progress", value: summary.running, tone: "text-sky-700" },
          { label: "Completed · 24h", value: summary.succeeded_last_24h, tone: "text-teal-700" },
          { label: "Needs attention", value: summary.dead, tone: summary.dead ? "text-rose-700" : "text-[#6D6879]" },
        ].map((item) => <div key={item.label} className="rounded-2xl border border-[#EAE5F2] bg-white/90 px-4 py-3 shadow-[0_5px_20px_rgba(55,40,89,0.04)]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#777181]">{item.label}</p>
          <p className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${item.tone}`}>{item.value}</p>
        </div>)}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#EAE5F2] bg-white/95 shadow-sm" aria-label="Background job history">
        <div className="flex items-center justify-between border-b border-[#F0EDF4] px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-[#393443]">Recent jobs</h2>
            <p className="mt-0.5 text-xs text-[#777181]">Live refresh every 30 seconds · {openCount} active or waiting</p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50">{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
        {loading ? <p role="status" className="p-5 text-sm text-[#777181]">Loading jobs…</p>
          : jobs.length === 0 ? <div className="p-7 text-center text-sm text-[#777181]">No scheduled jobs have run yet.</div>
            : <ul className="divide-y divide-[#F0EDF4]">{jobs.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#393443]">{job.job_type === "source_ingestion" ? "Opportunity feed check" : job.job_type === "telegram_notification" ? "Telegram reminder" : "Application deadline scan"} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${job.status === "dead" ? "bg-rose-50 text-rose-700" : job.status === "succeeded" ? "bg-teal-50 text-teal-700" : "bg-[#EEF0FF] text-indigo-700"}`}>{STATUS_LABELS[job.status]}</span></p>
                  <p className="mt-1 text-xs text-[#777181]">Attempt {job.attempts} of {job.max_attempts} · queued {new Date(job.created_at).toLocaleString()}</p>
                  {job.last_error_code && <p className="mt-1 text-xs text-rose-700">Error category: {job.last_error_code}</p>}
                  {typeof job.result.created_notifications === "number" && <p className="mt-1 text-xs text-[#777181]">Created {job.result.created_notifications} reminder(s)</p>}
                  {typeof job.result.created_count === "number" && <p className="mt-1 text-xs text-[#777181]">Saved {job.result.created_count} candidate(s); {typeof job.result.duplicate_count === "number" ? job.result.duplicate_count : 0} unchanged or matching item(s)</p>}
                  {job.result.skipped === "source_disabled" && <p className="mt-1 text-xs text-[#777181]">Skipped because the source was disabled before the run.</p>}
                </div>
                {job.status === "dead" && <button type="button" onClick={() => void retry(job.id)} disabled={busyId !== null} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#DCD5E7] px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"><RotateCw size={14} />{busyId === job.id ? "Retrying…" : "Retry job"}</button>}
              </li>
            ))}</ul>}
      </section>
    </div>
  );
}
