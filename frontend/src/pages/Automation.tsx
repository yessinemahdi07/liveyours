import { useCallback, useEffect, useState } from "react";
import { Activity, RotateCw } from "lucide-react";
import { api } from "../lib/api";
import type { BackgroundJob } from "../lib/contracts";

const STATUS_LABELS: Record<BackgroundJob["status"], string> = {
  queued: "Queued", running: "Running", retry: "Retry scheduled", succeeded: "Succeeded", dead: "Needs attention",
};

export default function Automation() {
  const [jobs, setJobs] = useState<BackgroundJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setJobs((await api.getBackgroundJobs()).jobs);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Automation history could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const retry = async (id: number) => {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await api.retryBackgroundJob(id);
      setNotice("The job was queued for another attempt.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The job could not be retried.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl p-4 pb-8 sm:p-6 md:p-8">
      <header className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-violet-700">Operations</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#211D2B]">Automation</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[#777181]">Durable job history and manual recovery. A Cloudflare Cron Worker must be deployed and configured before scheduled checks run automatically.</p>
      </header>

      <section className="mb-5 rounded-2xl border border-violet-100 bg-violet-50/70 p-4 sm:p-5">
        <div className="flex gap-3">
          <Activity className="mt-0.5 shrink-0 text-violet-700" size={19} aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-violet-950">Cloud scheduler status is not yet connected</h2>
            <p className="mt-1 text-sm leading-6 text-violet-900/80">The database-backed deadline scan is ready. Configure the Worker origin and shared secret in Cloudflare and Render, then deploy the Worker to enable its 15-minute trigger. This page shows persisted job outcomes; it does not imply the Worker is running.</p>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl bg-violet-50 p-3 text-sm text-violet-900">{notice}</p>}
      <section className="overflow-hidden rounded-2xl border border-[#EAE5F2] bg-white shadow-sm" aria-label="Background job history">
        <div className="flex items-center justify-between border-b border-[#F0EDF4] px-4 py-3 sm:px-5">
          <h2 className="text-sm font-semibold text-[#393443]">Recent jobs</h2>
          <button type="button" onClick={() => void load()} disabled={loading} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50">Refresh</button>
        </div>
        {loading ? <p role="status" className="p-5 text-sm text-[#777181]">Loading jobs…</p>
          : jobs.length === 0 ? <div className="p-7 text-center text-sm text-[#777181]">No scheduled jobs have run yet.</div>
            : <ul className="divide-y divide-[#F0EDF4]">{jobs.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#393443]">{job.job_type === "source_ingestion" ? "Opportunity feed check" : job.job_type === "telegram_notification" ? "Telegram reminder" : "Application deadline scan"} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${job.status === "dead" ? "bg-red-50 text-red-700" : job.status === "succeeded" ? "bg-emerald-50 text-emerald-700" : "bg-[#F4F1F8] text-[#625D6D]"}`}>{STATUS_LABELS[job.status]}</span></p>
                  <p className="mt-1 text-xs text-[#777181]">Attempt {job.attempts} of {job.max_attempts} · queued {new Date(job.created_at).toLocaleString()}</p>
                  {job.last_error_code && <p className="mt-1 text-xs text-red-700">Error category: {job.last_error_code}</p>}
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
