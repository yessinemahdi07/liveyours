import type { OpportunityExtractedData, OpportunityExtractedDeadline } from "./contracts";

export const OPPORTUNITY_CATEGORIES = [
  { id: "internships", label: "Internships" },
  { id: "fellowships", label: "Fellowships" },
  { id: "phd", label: "PhD" },
  { id: "masters", label: "Master's" },
  { id: "work", label: "Work" },
  { id: "cdi", label: "CDI" },
  { id: "free_online_courses", label: "Free online courses" },
  { id: "scholarships", label: "Scholarships" },
] as const;

export type OpportunityCategoryId = typeof OPPORTUNITY_CATEGORIES[number]["id"];

export function normalizeOpportunityExtractedData(data: OpportunityExtractedData): OpportunityExtractedData {
  const record = data as OpportunityExtractedData & Record<string, unknown>;
  const stringList = (value: unknown): string[] => Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
  const deadlineTypes = ["application", "scholarship", "admission", "funding", "registration", "event", "interview", "other"] as const;
  const precisions = ["date", "date_time", "month", "unknown"] as const;
  const states = ["exact", "approximate", "ambiguous", "rolling", "unknown", "expired"] as const;
  const verificationStatuses = ["unverified", "pending", "verified", "conflicting"] as const;
  const deadlines: OpportunityExtractedDeadline[] = Array.isArray(record.deadlines)
    ? record.deadlines.flatMap((value) => {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
      const entry = value as unknown as Record<string, unknown>;
      if (typeof entry.original_text !== "string") return [];
      return [{
        deadline_type: deadlineTypes.includes(entry.deadline_type as typeof deadlineTypes[number]) ? entry.deadline_type as typeof deadlineTypes[number] : "other",
        original_text: entry.original_text,
        normalized_date: typeof entry.normalized_date === "string" ? entry.normalized_date : null,
        normalized_at: typeof entry.normalized_at === "string" ? entry.normalized_at : null,
        timezone: typeof entry.timezone === "string" ? entry.timezone : null,
        precision: precisions.includes(entry.precision as typeof precisions[number]) ? entry.precision as typeof precisions[number] : "unknown",
        confidence: typeof entry.confidence === "number" ? entry.confidence : null,
        state: states.includes(entry.state as typeof states[number]) ? entry.state as typeof states[number] : "unknown",
        verification_status: verificationStatuses.includes(entry.verification_status as typeof verificationStatuses[number]) ? entry.verification_status as typeof verificationStatuses[number] : "unverified",
      }];
    })
    : [];

  return {
    ...record,
    requirements: stringList(record.requirements),
    language_requirements: stringList(record.language_requirements),
    missing_fields: stringList(record.missing_fields),
    deadlines,
  };
}

export function safeExternalOpportunityUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function candidateTitleForReview(title: string | null): string {
  return title?.trim() || "Untitled opportunity — review needed";
}

export function candidateStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    needs_review: "Pending review",
    pending_review: "Pending review",
    processing: "Processing",
    processed: "Processed · review needed",
    needs_correction: "Needs correction",
    approved: "Approved · ready to promote",
    rejected: "Rejected",
    duplicate: "Merged duplicate",
    promoted: "Added to opportunities",
    detected: "Processed · review needed",
    failed: "Processing failed · try again",
  };
  return labels[status] ?? "Review needed";
}

export function candidateProviderForReview(provider: string | null, title: string | null, sourceText: string): string | null {
  const explicitProvider = provider?.trim();
  if (explicitProvider) return explicitProvider;

  const labeledProvider = sourceText.match(/\b(?:employer|provider|host institution|university|organization)\s*[:-]\s*([^\n\r|;]{2,100})/i)?.[1];
  if (labeledProvider) return labeledProvider.trim().replace(/[.,]+$/, "");

  const titleProvider = title?.match(/\b(?:at|@)\s+([^(\n\r|,;]+)/i)?.[1];
  return titleProvider?.replace(/\s*\([^)]*\).*$/, "").trim().replace(/[.,]+$/, "") || null;
}

export function candidateLocationForReview(city: string | null | undefined, country: string | null, sourceText: string): string {
  const structuredLocation = [city?.trim(), country?.trim()].filter(Boolean).join(", ");
  if (structuredLocation) return structuredLocation;

  const remoteLocation = sourceText.match(/\bremote\s*\(([^)\n\r]{2,60})\)/i)?.[1]
    ?? sourceText.match(/\bremote\s*(?:[-–—:|])\s*([^\n\r.;|]{2,60})/i)?.[1];
  if (remoteLocation) return `Remote · ${remoteLocation.trim()}`;

  const labeledLocation = sourceText.match(/\b(?:location|based in|workplace)\s*[:-]\s*([^\n\r|;]{2,80})/i)?.[1];
  return labeledLocation?.trim().replace(/[.,]+$/, "") || "Location not confirmed";
}

export function candidateDescriptionPreview(description: string, maxLength = 180): string {
  const normalized = description.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  const sentenceEnd = normalized.slice(0, maxLength - 1).search(/[.!?](?:\s|$)(?!.*[.!?](?:\s|$))/);
  const cutAt = sentenceEnd >= Math.floor(maxLength * 0.55)
    ? sentenceEnd + 1
    : normalized.lastIndexOf(" ", maxLength - 1);
  return `${normalized.slice(0, cutAt > 0 ? cutAt : maxLength - 1).trimEnd()}…`;
}
