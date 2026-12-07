import type { OpportunityCategoryId } from "./opportunities";

export type TaskCategory = "Study" | "Project" | "Gym" | "Life" | "General";
export type ActivityType = "Gym" | "Run" | "Study" | "Screen Time";
export type TransactionType = "expense" | "income";
export type ChatMode = "quick" | "study" | "projects" | "therapist";

export interface Task {
  id: number;
  text: string;
  done: boolean;
  category: string | null;
  description: string | null;
  created_at: string;
  target_month?: string | null;
}

export interface Conversation {
  id: number;
  title: string | null;
  created_at: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface FinanceSummary {
  monthly_balance: number;
  expenses: number;
  remaining: number;
}

export interface FinanceBreakdownItem {
  category: string;
  value: number;
}

export interface Transaction {
  id: number;
  amount: number;
  type: TransactionType;
  category: string | null;
  description: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: number;
  type: string;
  distance: number;
  duration_minutes: number;
  description: string | null;
  created_at: string;
}

export interface SleepLog {
  hours: number;
  quality: number;
  date: string;
}

export interface FileSummary {
  id: number;
  filename: string;
}

export interface AnalyticsRow {
  date: string;
  Gym: number;
  Study: number;
  Run: number;
}

export interface AnalyticsSummary {
  total_hours: number;
  previous_total_hours: number;
  change_hours: number;
  change_percent: number | null;
  hours_by_activity: Record<"Gym" | "Study" | "Run", number>;
}

export interface AnalyticsResponse {
  series: AnalyticsRow[];
  summary: AnalyticsSummary;
}

export interface Flashcard {
  q: string;
  a: string;
}

export interface FlashcardResponse {
  flashcards: Flashcard[];
  source_note?: string;
}

export interface UploadResponse {
  success: true;
  files: string[];
  notices?: string[];
}

export interface ChatResponse {
  reply: string;
  conversation_id: number;
  attachment_notice?: string;
}

export interface StandupResponse {
  standup: string;
}

export interface TripPlanResponse {
  trip_plan: string;
  distance_km: number;
  fuel_liters: number;
  fuel_cost_tnd: number;
  ai_generated?: boolean;
  notice?: string;
}

export interface PrivacySettings {
  cloud_ai_fallback: boolean;
  ai_mode: "local-only" | "cloud-fallback";
}

export interface AuthSession {
  authenticated: boolean;
}

export interface SuccessResponse {
  success: boolean;
}

export interface OpportunityCategory {
  id: OpportunityCategoryId;
  label: string;
  opportunity_count: number;
}

export interface OpportunityCategoriesResponse {
  categories: OpportunityCategory[];
}

export type RegisteredOpportunitySourceType = "rss" | "atom" | "manual";
export type RegisteredOpportunitySourceStatus = "never" | "running" | "succeeded" | "partial_failure" | "failed";

export interface RegisteredOpportunitySource {
  id: number;
  name: string;
  source_type: RegisteredOpportunitySourceType;
  source_url: string | null;
  source_category: "university" | "research" | "employer" | "job_board" | "scholarship" | "linkedin" | "other";
  geographic_scope: string | null;
  country: string | null;
  enabled: boolean;
  category_ids: OpportunityCategoryId[];
  ingestion_config: { max_entries: number; refresh_interval_minutes: number };
  last_attempted_at: string | null;
  last_succeeded_at: string | null;
  last_status: RegisteredOpportunitySourceStatus;
  last_error_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface OpportunitySourceRun {
  id: number;
  source_id: number;
  status: "queued" | "running" | "succeeded" | "partial_failure" | "failed";
  batch_id: number | null;
  discovered_count: number;
  created_count: number;
  duplicate_count: number;
  error_code: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface OpportunityIngestionItem {
  id: number;
  candidate_title: string | null;
  candidate_description: string;
  original_excerpt: string;
  associated_urls: string[];
  candidate_classification: string | null;
  processing_status: "needs_review" | "pending_review" | "processing" | "processed" | "needs_correction" | "approved" | "rejected" | "duplicate" | "promoted" | "detected" | "failed";
  error_code: string | null;
  resulting_opportunity_id: number | null;
  created_at: string;
  extracted_data: OpportunityExtractedData;
  extraction_schema_version: string | null;
  provider_name: string | null;
  model_name: string | null;
  processing_attempts: number;
  last_processing_error: string | null;
  possible_duplicate_opportunity_id: number | null;
  processed_at: string | null;
  reviewed_at: string | null;
}

export interface OpportunityExtractedDeadline {
  deadline_type: "application" | "scholarship" | "admission" | "funding" | "registration" | "event" | "interview" | "other";
  original_text: string;
  normalized_date: string | null;
  normalized_at: string | null;
  timezone: string | null;
  precision: "date" | "date_time" | "month" | "unknown";
  confidence: number | null;
  state: "exact" | "approximate" | "ambiguous" | "rolling" | "unknown" | "expired";
  verification_status: "unverified" | "pending" | "verified" | "conflicting";
}

export interface OpportunityExtractedData {
  schema_version: string;
  title: string | null;
  category_id: OpportunityCategoryId | null;
  opportunity_type: string | null;
  level: string | null;
  field: string | null;
  funding: string | null;
  stipend: string | null;
  funding_coverage: string | null;
  country: string | null;
  city?: string | null;
  host_institution: string | null;
  eligibility: string | null;
  requirements: string[];
  language_requirements: string[];
  application_deadline: string | null;
  admission_deadline: string | null;
  funding_deadline: string | null;
  registration_deadline: string | null;
  deadlines: OpportunityExtractedDeadline[];
  application_url: string | null;
  source_post_url: string | null;
  description: string | null;
  status: "active" | "closed" | "unknown";
  confidence: number | null;
  missing_fields: string[];
}

export interface OpportunityDeadline extends OpportunityExtractedDeadline {
  opportunity_id: number;
}

export interface CanonicalOpportunity {
  id: number;
  title: string;
  description: string | null;
  organization: string | null;
  country: string | null;
  location_city: string | null;
  location_latitude: number | null;
  location_longitude: number | null;
  location_geocoded_at?: string | null;
  opportunity_type: string | null;
  level: string | null;
  field: string | null;
  funding_type: string | null;
  stipend_available: boolean | null;
  stipend_details: string | null;
  coverage: string | null;
  eligibility_requirements: string | null;
  requirements: string | null;
  language_requirements: string | null;
  application_url: string | null;
  official_source_url: string | null;
  availability_status: "active" | "closed" | "unknown";
  category_id: OpportunityCategoryId | null;
  verification_status: string;
  deadlines: OpportunityDeadline[];
  opportunity_version?: number;
}

export type ApplicationStatus = "saved" | "interested" | "preparing" | "ready_to_apply" | "submitted" | "under_review" | "interviewing" | "interview" | "assessment" | "offer" | "accepted" | "rejected" | "withdrawn" | "expired" | "archived";
export type ApplicationDocumentType = "cv" | "cover_letter" | "motivation_letter" | "statement_of_purpose" | "research_statement" | "recruiter_email" | "project_description";

export interface ApplicationDocumentVersion {
  id: number;
  application_id: number;
  document_type: ApplicationDocumentType;
  version: number;
  content: string;
  profile_version_id: number | null;
  opportunity_version: number;
  source_facts: Record<string, unknown>;
  approval_status: "draft" | "approved";
  approved_at: string | null;
  created_at: string;
}

export type NotificationType = "application_deadline" | "application_follow_up" | "opportunity_match" | "application_status" | "ingestion_summary" | "automation_failure" | "telegram_test";
export interface NotificationPreference {
  notification_type: NotificationType;
  in_app_enabled: boolean;
  telegram_enabled: boolean;
}
export interface InAppNotification {
  id: number;
  notification_type: NotificationType;
  title: string;
  body: string;
  target_path: string;
  created_at: string;
  read_at: string | null;
  telegram_delivery_status?: "queued" | "sending" | "sent" | "failed" | null;
}

export interface TelegramNotificationStatus {
  enabled: boolean;
  configured: boolean;
  ready: boolean;
}

export type BackgroundJobStatus = "queued" | "running" | "retry" | "succeeded" | "dead";
export interface BackgroundJob {
  id: number;
  job_type: "deadline_scan" | "source_ingestion" | "telegram_notification";
  status: BackgroundJobStatus;
  attempts: number;
  max_attempts: number;
  available_at: string;
  last_error_code: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  result: Record<string, unknown>;
}

export interface BackgroundJobSummary {
  checked_at: string;
  queued: number;
  retry: number;
  running: number;
  dead: number;
  succeeded_last_24h: number;
  last_succeeded_at: string | null;
}

export interface ApplicationEvent {
  id: number;
  event_type: "note" | "contact" | "interview" | "outcome" | "other";
  content: string;
  occurred_at: string | null;
  created_at: string;
}

export interface ApplicationRecord {
  id: number;
  opportunity_id: number;
  status: ApplicationStatus;
  application_deadline: string | null;
  application_url: string | null;
  submitted_at: string | null;
  notes: string;
  required_documents: Array<{ name: string; complete: boolean }>;
  contact_name: string | null;
  contact_email: string | null;
  next_action: string | null;
  next_action_at: string | null;
  created_at: string;
  updated_at: string;
  opportunity_title: string;
  organization: string | null;
  country: string | null;
  opportunity_application_url: string | null;
  events: ApplicationEvent[];
}

export type CandidateProfile = {
  summary: string;
  professional_summary: string;
  education: Array<Record<string, unknown>>;
  skills: Array<Record<string, unknown>>;
  certifications: Array<Record<string, unknown>>;
  experience: Array<Record<string, unknown>>;
  projects: Array<Record<string, unknown>>;
  research: Array<Record<string, unknown>>;
  languages: Array<Record<string, unknown>>;
  publications: Array<Record<string, unknown>>;
  portfolios: Array<Record<string, unknown>>;
  documents: Array<Record<string, unknown>>;
  preferences: Array<Record<string, unknown>>;
  goals: Array<Record<string, unknown>>;
  evidence: Array<Record<string, unknown>>;
};

export interface CandidateProfileResponse {
  profile: CandidateProfile;
  profile_version: number | null;
  created_at: string | null;
  completeness: { percent: number; completed_sections: number; total_sections: number; sections: Record<string, boolean> };
}

export interface OpportunityRequirement {
  type: string;
  original_text: string;
  normalized: Record<string, unknown>;
  mandatory: boolean | null;
  source_id: number | null;
}

export interface ReadinessAssessment {
  id: number;
  opportunity_id: number;
  opportunity_version: number;
  profile_version: number;
  assessed_at: string;
  eligibility: { summary: Record<"MET" | "NOT_MET" | "UNKNOWN", number>; requirements: Array<Record<string, unknown>> };
  competitiveness: { score: number; tier: string; factors: Array<Record<string, unknown>>; positive_factors: string[]; weaknesses: string[]; notice: string };
  recommendations: Array<Record<string, unknown>>;
  provider_name: string | null;
  model_name: string | null;
}

export interface RoadmapAction {
  id: number;
  assessment_id: number;
  title: string;
  reason: string;
  supported_opportunity_ids: number[];
  priority: "high" | "medium" | "low";
  estimated_effort: string;
  milestones: string[];
  status: "open" | "in_progress" | "completed" | "dismissed";
}

export interface OpportunityIngestionBatch {
  id: number;
  supplied_source_url: string | null;
  processing_status: "processing" | "completed" | "partial_failure" | "failed";
  total_detected_items: number;
  successful_items: number;
  failed_items: number;
  created_at: string;
  updated_at: string;
}

export interface OpportunityIngestionResponse {
  batch: OpportunityIngestionBatch;
  items: OpportunityIngestionItem[];
  replayed: boolean;
}

export type DeletableKind = "task" | "transaction" | "activity" | "conversation" | "file";
