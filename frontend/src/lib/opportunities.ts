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
