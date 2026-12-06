import type { CandidateProfile } from "../lib/contracts.ts";

type ProfileListField = Exclude<keyof CandidateProfile, "summary" | "professional_summary">;
type ProfileRecord = Record<string, unknown>;

const labels: Record<ProfileListField, string> = {
  education: "Education", skills: "Skills", certifications: "Certifications", experience: "Experience",
  projects: "Projects", research: "Research", languages: "Languages", publications: "Publications",
  portfolios: "Portfolio", preferences: "Preferences", goals: "Career goals", documents: "Documents",
  evidence: "Evidence portfolio",
};

const templates: Record<ProfileListField, ProfileRecord> = {
  education: { institution: "", degree: "", field_of_study: "", status: "in_progress" },
  skills: { name: "", level: "", context: "" },
  certifications: { name: "", issuer: "", issued: "", credential_url: "" },
  experience: { title: "", organization: "", description: "", start_date: "", end_date: "" },
  projects: { name: "", description: "", technologies: [] },
  research: { title: "", institution: "", description: "" },
  languages: { name: "", level: "", evidence: "" },
  publications: { title: "", venue: "", date: "", url: "" },
  portfolios: { title: "", url: "", description: "" },
  preferences: { category: "", value: "" },
  goals: { title: "", target_date: "", status: "open" },
  documents: { title: "", document_type: "", document_id: "" },
  evidence: { title: "", evidence_type: "", verification_status: "unverified", source: "", document_id: "" },
};

function humanize(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    return value.every((entry) => ["string", "number", "boolean"].includes(typeof entry))
      ? value.map(String).join(", ")
      : `${value.length} linked item${value.length === 1 ? "" : "s"}`;
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry === null || ["string", "number", "boolean"].includes(typeof entry))
      .map(([key, entry]) => `${humanize(key)}: ${entry ?? "Not set"}`).join(" · ");
  }
  return String(value);
}

function canEdit(value: unknown): boolean {
  return value === null || ["string", "number", "boolean"].includes(typeof value)
    || (Array.isArray(value) && value.every((entry) => ["string", "number", "boolean"].includes(typeof entry)));
}

function updateValue(previous: unknown, next: string): unknown {
  if (Array.isArray(previous)) return next.split(",").map((entry) => entry.trim()).filter(Boolean);
  if (typeof previous === "number" && next.trim()) {
    const number = Number(next);
    return Number.isFinite(number) ? number : next;
  }
  if (typeof previous === "boolean") return next === "true";
  return next;
}

export function ProfileRecordsEditor({
  field, records, onChange,
}: {
  field: ProfileListField;
  records: ProfileRecord[];
  onChange: (records: ProfileRecord[]) => void;
}) {
  const update = (index: number, key: string, value: string) => {
    onChange(records.map((record, recordIndex) => recordIndex === index
      ? { ...record, [key]: updateValue(record[key], value) }
      : record));
  };

  return (
    <fieldset className="min-w-0 rounded-xl border border-[#EAE5F2] p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold text-[#393443]">{labels[field]}</legend>
      <div className="space-y-3">
        {records.length === 0 && <p className="text-xs text-[#777181]">No {labels[field].toLocaleLowerCase()} added yet.</p>}
        {records.map((record, index) => (
          <article key={String(record.id ?? `${field}-${index}`)} className="rounded-lg bg-[#FCFBFD] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#514B5E]">{labels[field].replace(/s$/, "")} {index + 1}</h3>
              <button type="button" onClick={() => onChange(records.filter((_, recordIndex) => recordIndex !== index))}
                aria-label={`Remove ${labels[field].toLocaleLowerCase()} record ${index + 1}`}
                className="min-h-9 rounded-lg px-2 text-xs font-semibold text-red-700 hover:bg-red-50">Remove</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(record).map(([key, value]) => {
                const locked = ["id", "evidence_ids"].includes(key);
                const editable = canEdit(value) && !locked;
                return <label key={key} className="block min-w-0 text-xs font-medium text-[#514B5E]">
                  {humanize(key)}
                  {editable && typeof value === "boolean" ? (
                    <select aria-label={`${labels[field]} ${index + 1} ${humanize(key)}`} value={String(value)} onChange={(event) => update(index, key, event.target.value)}
                      className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD7E4] bg-white px-2 text-sm font-normal text-[#211D2B] focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-100">
                      <option value="true">Yes</option><option value="false">No</option>
                    </select>
                  ) : editable && typeof value === "string" && value.length > 100 ? (
                    <textarea aria-label={`${labels[field]} ${index + 1} ${humanize(key)}`} value={displayValue(value)} onChange={(event) => update(index, key, event.target.value)} rows={3}
                      className="mt-1 min-h-20 w-full rounded-lg border border-[#DCD7E4] bg-white p-2 text-sm font-normal text-[#211D2B] focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-100" />
                  ) : editable ? (
                    <input aria-label={`${labels[field]} ${index + 1} ${humanize(key)}`} value={displayValue(value)} onChange={(event) => update(index, key, event.target.value)} placeholder={`Add ${humanize(key).toLocaleLowerCase()}`}
                      className="mt-1 min-h-10 w-full rounded-lg border border-[#DCD7E4] bg-white px-2 text-sm font-normal text-[#211D2B] focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-100" />
                  ) : (
                    <span className="mt-1 block break-words rounded-lg bg-white px-2 py-2 text-xs font-normal text-[#6E697B]">{displayValue(value) || "Not set"}</span>
                  )}
                </label>;
              })}
            </div>
          </article>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...records, { ...templates[field] }])}
        className="mt-3 min-h-10 rounded-lg border border-violet-200 px-3 text-xs font-semibold text-violet-800 hover:bg-violet-50">Add {labels[field].replace(/s$/, "").toLocaleLowerCase()}</button>
    </fieldset>
  );
}

export type { ProfileListField, ProfileRecord };
