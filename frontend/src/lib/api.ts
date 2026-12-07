import type {
  ActivityLog, ActivityType, AnalyticsResponse, AnalyticsRow, AuthSession, ChatMessage, ChatMode, ChatResponse,
  Conversation, DeletableKind, FileSummary, FinanceBreakdownItem, FinanceSummary,
  FlashcardResponse, PrivacySettings, SleepLog, StandupResponse, SuccessResponse, UploadResponse,
  Task, Transaction, TransactionType, TripPlanResponse, OpportunityCategoriesResponse,
  OpportunityIngestionResponse, OpportunityExtractedData, CanonicalOpportunity,
  CandidateProfile, CandidateProfileResponse, OpportunityRequirement, ReadinessAssessment, RoadmapAction,
  RegisteredOpportunitySource, OpportunitySourceRun,
  ApplicationEvent, ApplicationRecord, ApplicationStatus, ApplicationDocumentVersion, ApplicationDocumentType,
  InAppNotification, NotificationPreference, NotificationType, BackgroundJob, BackgroundJobStatus, BackgroundJobSummary, TelegramNotificationStatus,
} from "./contracts";
import { OPPORTUNITY_CATEGORIES } from "./opportunities";

type JsonBody = Record<string, unknown>;
type Guard<T> = (value: unknown) => value is T;
type OpportunitySourceRegistrationPayload = Omit<RegisteredOpportunitySource, "id" | "last_attempted_at" | "last_succeeded_at" | "last_status" | "last_error_code" | "created_at" | "updated_at" | "ingestion_config"> & { max_entries: number; refresh_interval_minutes: number };

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly payload: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

export const AUTH_EXPIRED_EVENT = "liveyours:auth-expired";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isNullableText = (value: unknown): value is string | null => value === null || isText(value);
const isSuccess = (value: unknown): value is SuccessResponse => isRecord(value) && value.success === true;
const isUploadResponse = (value: unknown): value is UploadResponse => isRecord(value) && value.success === true && Array.isArray(value.files) && value.files.every(isText) && (value.notices === undefined || (Array.isArray(value.notices) && value.notices.every(isText)));
const isTask = (value: unknown): value is Task => isRecord(value) && isNumber(value.id) && isText(value.text) && typeof value.done === "boolean" && isNullableText(value.category) && isNullableText(value.description) && isText(value.created_at) && (value.target_month === undefined || isNullableText(value.target_month));
const isConversation = (value: unknown): value is Conversation => isRecord(value) && isNumber(value.id) && isNullableText(value.title) && isText(value.created_at);
const isChatMessage = (value: unknown): value is ChatMessage => isRecord(value) && (value.role === "user" || value.role === "assistant") && isText(value.content);
const isTransaction = (value: unknown): value is Transaction => isRecord(value) && isNumber(value.id) && isNumber(value.amount) && (value.type === "expense" || value.type === "income") && isNullableText(value.category) && isNullableText(value.description) && isText(value.created_at);
const isActivity = (value: unknown): value is ActivityLog => isRecord(value) && isNumber(value.id) && isText(value.type) && isNumber(value.duration_minutes) && isNumber(value.distance) && isText(value.created_at) && isNullableText(value.description);
const isFile = (value: unknown): value is FileSummary => isRecord(value) && isNumber(value.id) && isText(value.filename);
const isBreakdown = (value: unknown): value is FinanceBreakdownItem => isRecord(value) && isNullableText(value.category) && isNumber(value.value);
const isAnalyticsRow = (value: unknown): value is AnalyticsRow => isRecord(value) && isText(value.date) && isNumber(value.Gym) && isNumber(value.Study) && isNumber(value.Run);
const isAnalyticsResponse = (value: unknown): value is AnalyticsResponse => isRecord(value) && Array.isArray(value.series) && value.series.every(isAnalyticsRow) && isRecord(value.summary) && isNumber(value.summary.total_hours) && isNumber(value.summary.previous_total_hours) && isNumber(value.summary.change_hours) && (value.summary.change_percent === null || isNumber(value.summary.change_percent)) && isRecord(value.summary.hours_by_activity) && isNumber(value.summary.hours_by_activity.Gym) && isNumber(value.summary.hours_by_activity.Study) && isNumber(value.summary.hours_by_activity.Run);

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && !url.startsWith("/api/auth/")) {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    const message = isRecord(payload) && (isText(payload.error) || isText(payload.reply))
      ? String(payload.error || payload.reply)
      : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }

  return payload as T;
}

async function requestBlob(url: string): Promise<Blob> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    const message = isRecord(payload) && isText(payload.error) ? payload.error : `Request failed (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }
  return response.blob();
}

async function requestArray<T>(url: string, guard: Guard<T>): Promise<T[]> {
  const payload = await request<unknown>(url);
  if (!Array.isArray(payload) || !payload.every(guard)) {
    throw new Error(`The server returned an unexpected response for ${url}.`);
  }
  return payload;
}

async function requestObject<T>(url: string, guard: Guard<T>, init?: RequestInit): Promise<T> {
  const payload = await request<unknown>(url, init);
  if (!guard(payload)) throw new Error(`The server returned an unexpected response for ${url}.`);
  return payload;
}

function postJson<T>(url: string, body: JsonBody): Promise<T> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function isFinanceSummary(value: unknown): value is FinanceSummary {
  return isRecord(value) && isNumber(value.monthly_balance) && isNumber(value.expenses) && isNumber(value.remaining);
}

export const api = {
  getAuthSession: (signal?: AbortSignal) => requestObject("/api/auth/session", isAuthSession, { signal }),
  login: (username: string, password: string) => postJson<SuccessResponse>("/api/auth/login", { username, password }),
  logout: () => postJson<SuccessResponse>("/api/auth/logout", {}),
  getConversations: () => requestArray("/api/conversations", isConversation),
  getConversationMessages: (id: number) => requestArray(`/api/conversations/${id}`, isChatMessage),
  deleteConversation: (id: number) => requestObject(`/api/conversations/${id}`, isSuccess, { method: "DELETE" }),
  chat: (message: string, mode: ChatMode, conversation_id: number | null, files: File[] = []) => {
    const formData = new FormData();
    formData.append("message", message);
    formData.append("mode", mode);
    if (conversation_id) formData.append("conversation_id", conversation_id.toString());
    files.forEach((file) => formData.append("files", file));
    return requestObject("/api/chat", isChatResponse, { method: "POST", body: formData });
  },
  getTasks: () => requestArray("/api/tasks", isTask),
  getCompletedTasks: () => requestArray("/api/tasks/completed", isCompletedTask),
  addTask: (text: string, category: string, description = "", target_month?: string) => postJson<SuccessResponse>("/api/tasks", { text, category, description, ...(target_month ? { target_month } : {}) }),
  toggleTask: (id: number) => postJson<{ success: true; done: boolean }>("/api/tasks/toggle", { id }),
  deleteTask: (id: number) => requestObject(`/api/tasks/${id}`, isSuccess, { method: "DELETE" }),
  updateTask: (id: number, text: string, category: string, description: string, target_month?: string) => postJson<SuccessResponse>("/api/tasks/update", { id, text, category, description, ...(target_month ? { target_month } : {}) }),
  restoreDeleted: (kind: DeletableKind, id: number) => postJson<SuccessResponse>(`/api/undo/${kind}/${id}`, {}),
  getAnalytics: async (period: "week" | "month"): Promise<AnalyticsResponse> => {
    const payload = await request<unknown>(`/api/analytics?${new URLSearchParams({ period })}`);
    if (isAnalyticsResponse(payload)) return payload;
    // Keep the new UI usable against an already-running backend during rollout.
    if (Array.isArray(payload) && payload.every(isAnalyticsRow)) {
      const hours_by_activity = payload.reduce<AnalyticsResponse["summary"]["hours_by_activity"]>((totals, row) => ({
        Gym: totals.Gym + row.Gym,
        Study: totals.Study + row.Study,
        Run: totals.Run + row.Run,
      }), { Gym: 0, Study: 0, Run: 0 });
      const total_hours = Number(Object.values(hours_by_activity).reduce((sum, hours) => sum + hours, 0).toFixed(1));
      return { series: payload, summary: { total_hours, previous_total_hours: 0, change_hours: 0, change_percent: null, hours_by_activity } };
    }
    throw new Error("The server returned an unexpected response for analytics.");
  },
  getFinance: () => requestObject("/api/finance", isFinanceSummary),
  setBalance: (amount: number) => postJson<SuccessResponse>("/api/finance/balance", { amount }),
  getFinanceBreakdown: () => requestArray("/api/finance/breakdown", isBreakdown),
  getTransactions: () => requestArray("/api/transactions", isTransaction),
  addTransaction: (amount: number, type: TransactionType, category: string, description = "") => postJson<SuccessResponse>("/api/finance/add", { amount, type, category, description }),
  deleteTransaction: (id: number) => requestObject(`/api/transactions/${id}`, isSuccess, { method: "DELETE" }),
  getRecentActivities: () => requestArray("/api/activities", isActivity),
  logActivity: (type: ActivityType, distance = 0, duration_minutes = 0, description = "") => postJson<SuccessResponse>("/api/activities/add", { type, distance, duration_minutes, description }),
  deleteActivity: (id: number) => requestObject(`/api/activities/${id}`, isSuccess, { method: "DELETE" }),
  getSleep: () => request<SleepLog | null>("/api/sleep"),
  logSleep: (hours: number, quality: number) => postJson<SuccessResponse>("/api/sleep", { hours, quality }),
  planTrip: (destination: string, budget = 100) => postJson<TripPlanResponse>("/api/plan_trip", { destination, budget }),
  getFiles: () => requestArray("/api/files", isFile),
  deleteFile: (id: number) => requestObject(`/api/files/${id}`, isSuccess, { method: "DELETE" }),
  uploadFiles: (files: FileList | File[]) => {
    const formData = new FormData();
    for (const file of Array.from(files)) formData.append("files", file);
    return requestObject("/api/upload", isUploadResponse, { method: "POST", body: formData });
  },
  generateFlashcards: () => requestObject("/api/flashcards", isFlashcardResponse, { method: "POST" }),
  getStandup: () => requestObject("/api/standup", isStandup, { method: "GET" }),
  getPrivacy: () => requestObject("/api/privacy", isPrivacySettings),
  getOpportunityCategories: () => requestObject<OpportunityCategoriesResponse>(
    "/api/opportunity-categories",
    isOpportunityCategoriesResponse,
  ),
  getOpportunitySources: () => requestObject<{ sources: RegisteredOpportunitySource[] }>(
    "/api/opportunity-sources",
    (value): value is { sources: RegisteredOpportunitySource[] } => isRecord(value)
      && Array.isArray(value.sources) && value.sources.every(isRegisteredOpportunitySource),
  ),
  importCuratedOpportunitySources: (sources: OpportunitySourceRegistrationPayload[]) =>
    requestObject<{ sources: RegisteredOpportunitySource[]; created_count: number; skipped_count: number }>(
      "/api/opportunity-sources/import-curated",
      (value): value is { sources: RegisteredOpportunitySource[]; created_count: number; skipped_count: number } => isRecord(value)
        && Array.isArray(value.sources) && value.sources.every(isRegisteredOpportunitySource)
        && isNumber(value.created_count) && Number.isInteger(value.created_count) && value.created_count >= 0
        && isNumber(value.skipped_count) && Number.isInteger(value.skipped_count) && value.skipped_count >= 0,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources }) },
    ),
  createOpportunitySource: (source: OpportunitySourceRegistrationPayload) =>
    requestObject<{ source: RegisteredOpportunitySource }>("/api/opportunity-sources", isRegisteredOpportunitySourceResponse, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(source),
    }),
  updateOpportunitySource: (source: RegisteredOpportunitySource) =>
    requestObject<{ source: RegisteredOpportunitySource }>(`/api/opportunity-sources/${source.id}`, isRegisteredOpportunitySourceResponse, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: source.name, source_type: source.source_type, source_url: source.source_url,
        source_category: source.source_category, geographic_scope: source.geographic_scope,
        country: source.country, enabled: source.enabled, category_ids: source.category_ids,
        max_entries: source.ingestion_config.max_entries,
        refresh_interval_minutes: source.ingestion_config.refresh_interval_minutes ?? 360,
      }),
    }),
  ingestOpportunitySource: (id: number, idempotencyKey: string) =>
    requestObject<{ run: OpportunitySourceRun; replayed: boolean }>(
      `/api/opportunity-sources/${id}/ingest`,
      (value): value is { run: OpportunitySourceRun; replayed: boolean } => isRecord(value)
        && isOpportunitySourceRun(value.run) && typeof value.replayed === "boolean",
      { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey }, body: "{}" },
    ),
  getOpportunitySourceRuns: (id: number) => requestObject<{ runs: OpportunitySourceRun[] }>(
    `/api/opportunity-sources/${id}/runs`,
    (value): value is { runs: OpportunitySourceRun[] } => isRecord(value)
      && Array.isArray(value.runs) && value.runs.every(isOpportunitySourceRun),
  ),
  createOpportunityIngestionBatch: (text: string, sourceUrl: string, idempotencyKey: string) =>
    requestObject<OpportunityIngestionResponse>("/api/ingestion-batches", isOpportunityIngestionResponse, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ text, ...(sourceUrl.trim() ? { source_url: sourceUrl.trim() } : {}) }),
    }),
  getOpportunityIngestionBatch: (id: number) => requestObject<OpportunityIngestionResponse>(
    `/api/ingestion-batches/${id}`,
    isOpportunityIngestionResponse,
  ),
  getRecentOpportunityBatches: () => requestObject<{ batches: OpportunityIngestionResponse[] }>(
    "/api/ingestion-batches",
    (value): value is { batches: OpportunityIngestionResponse[] } => isRecord(value) && Array.isArray(value.batches) && value.batches.every(isOpportunityIngestionResponse),
  ),
  processOpportunityBatch: (id: number) => postJson<{ results: Array<{ status: number; item?: OpportunityIngestionResponse["items"][number] }>; processed_count: number; has_more: boolean }>(`/api/ingestion-batches/${id}/process`, {}),
  processOpportunityItem: (id: number) => postJson<{ item: OpportunityIngestionResponse["items"][number] }>(`/api/ingestion-items/${id}/process`, {}),
  classifyOpportunityItem: (id: number) => postJson<{ item: OpportunityIngestionResponse["items"][number] }>(`/api/ingestion-items/${id}/classify`, {}),
  updateOpportunityItem: (id: number, extracted_data: OpportunityExtractedData) => requestObject<{ item: OpportunityIngestionResponse["items"][number] }>(
    `/api/ingestion-items/${id}`,
    (value): value is { item: OpportunityIngestionResponse["items"][number] } => isRecord(value) && isOpportunityItem(value.item),
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ extracted_data }) },
  ),
  approveOpportunityItem: (id: number) => postJson<{ item: OpportunityIngestionResponse["items"][number] }>(`/api/ingestion-items/${id}/approve`, {}),
  rejectOpportunityItem: (id: number) => postJson<{ item: OpportunityIngestionResponse["items"][number] }>(`/api/ingestion-items/${id}/reject`, {}),
  mergeOpportunityDuplicate: (id: number, opportunity_id: number) => postJson<{ item: OpportunityIngestionResponse["items"][number] }>(`/api/ingestion-items/${id}/merge-duplicate`, { opportunity_id }),
  promoteOpportunityItem: (id: number) => postJson<{ opportunity_id: number; replayed: boolean }>(`/api/ingestion-items/${id}/promote`, {}),
  getOpportunities: (category?: string) => requestObject<{ opportunities: CanonicalOpportunity[] }>(
    `/api/opportunities${category ? `?${new URLSearchParams({ category })}` : ""}`,
    (value): value is { opportunities: CanonicalOpportunity[] } => isRecord(value) && Array.isArray(value.opportunities) && value.opportunities.every(isCanonicalOpportunity),
  ),
  getApplications: () => requestObject<{ applications: ApplicationRecord[] }>(
    "/api/applications",
    (value): value is { applications: ApplicationRecord[] } => isRecord(value)
      && Array.isArray(value.applications) && value.applications.every(isApplicationRecord),
  ),
  createApplication: (payload: {
    opportunity_id: number; status?: ApplicationStatus; application_deadline?: string | null;
    application_url?: string | null; notes?: string; required_documents?: string[];
  }) => requestObject<{ application: ApplicationRecord }>("/api/applications", isApplicationResponse, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }),
  updateApplication: (id: number, payload: Partial<Pick<ApplicationRecord,
    "status" | "application_deadline" | "application_url" | "submitted_at" | "notes"
    | "required_documents" | "contact_name" | "contact_email" | "next_action" | "next_action_at">>) =>
    requestObject<{ application: ApplicationRecord }>(`/api/applications/${id}`, isApplicationResponse, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }),
  addApplicationEvent: (id: number, event: { event_type: ApplicationEvent["event_type"]; content: string; occurred_at?: string | null }) =>
    requestObject<{ event: ApplicationEvent }>(`/api/applications/${id}/events`,
      (value): value is { event: ApplicationEvent } => isRecord(value) && isApplicationEvent(value.event),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event) }),
  getApplicationDocuments: (id: number) => requestObject<{ documents: ApplicationDocumentVersion[] }>(
    `/api/applications/${id}/documents`, (value): value is { documents: ApplicationDocumentVersion[] } =>
      isRecord(value) && Array.isArray(value.documents) && value.documents.every(isApplicationDocumentVersion),
  ),
  createApplicationDocument: (id: number, document_type: ApplicationDocumentType, content?: string) =>
    requestObject<{ document: ApplicationDocumentVersion; missing_information: string[] }>(
      `/api/applications/${id}/documents`, (value): value is { document: ApplicationDocumentVersion; missing_information: string[] } =>
        isRecord(value) && isApplicationDocumentVersion(value.document)
        && Array.isArray(value.missing_information) && value.missing_information.every(isText),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ document_type, ...(content === undefined ? {} : { content }) }) },
    ),
  approveApplicationDocument: (applicationId: number, documentId: number) =>
    requestObject<{ document: ApplicationDocumentVersion }>(
      `/api/applications/${applicationId}/documents/${documentId}/approve`,
      (value): value is { document: ApplicationDocumentVersion } => isRecord(value) && isApplicationDocumentVersion(value.document),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    ),
  restoreApplicationDocument: (applicationId: number, documentId: number) =>
    requestObject<{ document: ApplicationDocumentVersion }>(
      `/api/applications/${applicationId}/documents/${documentId}/restore`,
      (value): value is { document: ApplicationDocumentVersion } => isRecord(value) && isApplicationDocumentVersion(value.document),
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    ),
  downloadApplicationDocument: (applicationId: number, documentId: number, format: "docx" | "pdf") =>
    requestBlob(`/api/applications/${applicationId}/documents/${documentId}/export.${format}`),
  getNotifications: (unreadOnly = false) => requestObject<{ notifications: InAppNotification[]; unread_count: number }>(
    `/api/notifications${unreadOnly ? "?unread_only=true" : ""}`,
    (value): value is { notifications: InAppNotification[]; unread_count: number } => isRecord(value)
      && Array.isArray(value.notifications) && value.notifications.every(isInAppNotification) && isNumber(value.unread_count),
  ),
  getNotificationPreferences: () => requestObject<{ preferences: NotificationPreference[] }>(
    "/api/notifications/preferences",
    (value): value is { preferences: NotificationPreference[] } => isRecord(value)
      && Array.isArray(value.preferences) && value.preferences.every((item) => isRecord(item)
        && typeof item.notification_type === "string"
        && ["application_deadline", "application_follow_up", "opportunity_match", "application_status", "ingestion_summary", "automation_failure", "telegram_test"].includes(item.notification_type)
        && typeof item.in_app_enabled === "boolean" && typeof item.telegram_enabled === "boolean"),
  ),
  updateNotificationPreference: (type: NotificationType, update: Partial<Pick<NotificationPreference, "in_app_enabled" | "telegram_enabled">>) =>
    requestObject<{ preference: NotificationPreference }>(
      `/api/notifications/preferences/${encodeURIComponent(type)}`,
      (value): value is { preference: NotificationPreference } => isRecord(value) && isRecord(value.preference)
        && value.preference.notification_type === type
        && typeof value.preference.in_app_enabled === "boolean" && typeof value.preference.telegram_enabled === "boolean",
      { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(update) },
    ),
  getTelegramNotificationStatus: () => requestObject<TelegramNotificationStatus>(
    "/api/notifications/telegram/status",
    (value): value is TelegramNotificationStatus => isRecord(value)
      && typeof value.enabled === "boolean" && typeof value.configured === "boolean" && typeof value.ready === "boolean",
  ),
  sendTelegramTestNotification: () => requestObject<{ success: true; notification_id: number; delivery_status: "queued" | "sending" | "sent" | "failed" }>(
    "/api/notifications/telegram/test",
    (value): value is { success: true; notification_id: number; delivery_status: "queued" | "sending" | "sent" | "failed" } =>
      isRecord(value) && value.success === true && isNumber(value.notification_id)
      && ["queued", "sending", "sent", "failed"].includes(String(value.delivery_status)),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": `telegram-test:${crypto.randomUUID()}` },
      body: "{}",
    },
  ),
  markNotificationRead: (id: number) => requestObject<{ notification: InAppNotification }>(
    `/api/notifications/${id}/read`,
    (value): value is { notification: InAppNotification } => isRecord(value) && isInAppNotification(value.notification),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  ),
  markAllNotificationsRead: () => requestObject<{ updated: number }>(
    "/api/notifications/read-all", (value): value is { updated: number } => isRecord(value) && isNumber(value.updated),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  ),
  getBackgroundJobs: () => requestObject<{ jobs: BackgroundJob[]; summary: BackgroundJobSummary }>(
    "/api/background-jobs", (value): value is { jobs: BackgroundJob[]; summary: BackgroundJobSummary } => isRecord(value)
      && Array.isArray(value.jobs) && value.jobs.every(isBackgroundJob) && isBackgroundJobSummary(value.summary),
  ),
  retryBackgroundJob: (id: number) => requestObject<{ job: BackgroundJob }>(
    `/api/background-jobs/${id}/retry`, (value): value is { job: BackgroundJob } => isRecord(value) && isBackgroundJob(value.job),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  ),
  getCandidateProfile: () => requestObject<CandidateProfileResponse>("/api/candidate/profile", isCandidateProfileResponse),
  saveCandidateProfile: (profile: CandidateProfile) => requestObject<CandidateProfileResponse>("/api/candidate/profile", isCandidateProfileResponse, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profile }),
  }),
  getOpportunityRequirements: (id: number) => requestObject<{ opportunity_version: number; requirements: OpportunityRequirement[] }>(
    `/api/opportunities/${id}/requirements`, (value): value is { opportunity_version: number; requirements: OpportunityRequirement[] } => isRecord(value) && isNumber(value.opportunity_version) && Array.isArray(value.requirements),
  ),
  saveOpportunityRequirements: (id: number, requirements: OpportunityRequirement[]) => requestObject<{ opportunity_version: number; requirements: OpportunityRequirement[] }>(
    `/api/opportunities/${id}/requirements`, (value): value is { opportunity_version: number; requirements: OpportunityRequirement[] } => isRecord(value) && isNumber(value.opportunity_version) && Array.isArray(value.requirements),
    { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requirements }) },
  ),
  assessOpportunity: (id: number) => requestObject<ReadinessAssessment>(`/api/opportunities/${id}/assessments`, isReadinessAssessment, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
  getOpportunityAssessments: (id: number) => requestArray<ReadinessAssessment>(`/api/opportunities/${id}/assessments`, isReadinessAssessment),
  getReadinessRoadmap: () => requestArray<RoadmapAction>("/api/readiness/roadmap", isRoadmapAction),
  updateReadinessRoadmapAction: (id: number, status: RoadmapAction["status"]) => requestObject(`/api/readiness/roadmap/${id}`, isRecord, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }),
};

function isApplicationEvent(value: unknown): value is ApplicationEvent {
  return isRecord(value) && isNumber(value.id)
    && ["note", "contact", "interview", "outcome", "other"].includes(String(value.event_type))
    && isText(value.content) && isNullableText(value.occurred_at) && isText(value.created_at);
}

function isApplicationRecord(value: unknown): value is ApplicationRecord {
  return isRecord(value) && isNumber(value.id) && isNumber(value.opportunity_id)
    && ["saved", "interested", "preparing", "ready_to_apply", "submitted", "under_review", "interviewing", "interview", "assessment", "offer", "accepted", "rejected", "withdrawn", "expired", "archived"].includes(String(value.status))
    && isNullableText(value.application_deadline) && isNullableText(value.application_url)
    && isNullableText(value.submitted_at) && isText(value.notes)
    && Array.isArray(value.required_documents) && value.required_documents.every((item) => isRecord(item) && isText(item.name) && typeof item.complete === "boolean")
    && isNullableText(value.contact_name) && isNullableText(value.contact_email)
    && isNullableText(value.next_action) && isNullableText(value.next_action_at)
    && isText(value.created_at) && isText(value.updated_at) && isText(value.opportunity_title)
    && isNullableText(value.organization) && isNullableText(value.country)
    && isNullableText(value.opportunity_application_url)
    && Array.isArray(value.events) && value.events.every(isApplicationEvent);
}

function isApplicationResponse(value: unknown): value is { application: ApplicationRecord } {
  return isRecord(value) && isApplicationRecord(value.application);
}

function isApplicationDocumentVersion(value: unknown): value is ApplicationDocumentVersion {
  return isRecord(value) && isNumber(value.id) && isNumber(value.application_id)
    && isText(value.document_type) && isNumber(value.version) && isText(value.content)
    && (value.profile_version_id === null || isNumber(value.profile_version_id))
    && isNumber(value.opportunity_version) && isRecord(value.source_facts)
    && (value.approval_status === "draft" || value.approval_status === "approved")
    && isNullableText(value.approved_at) && isText(value.created_at);
}

function isInAppNotification(value: unknown): value is InAppNotification {
  return isRecord(value) && isNumber(value.id)
    && ["application_deadline", "application_follow_up", "opportunity_match", "application_status", "ingestion_summary", "automation_failure", "telegram_test"].includes(String(value.notification_type))
    && isText(value.title) && isText(value.body) && isText(value.target_path)
    && isText(value.created_at) && isNullableText(value.read_at)
    && (value.telegram_delivery_status === undefined || value.telegram_delivery_status === null
      || ["queued", "sending", "sent", "failed"].includes(String(value.telegram_delivery_status)));
}

function isBackgroundJob(value: unknown): value is BackgroundJob {
  const statuses: BackgroundJobStatus[] = ["queued", "running", "retry", "succeeded", "dead"];
  return isRecord(value) && isNumber(value.id) && ["deadline_scan", "source_ingestion", "telegram_notification"].includes(String(value.job_type))
    && statuses.includes(value.status as BackgroundJobStatus)
    && isNumber(value.attempts) && isNumber(value.max_attempts) && isText(value.available_at)
    && isNullableText(value.last_error_code) && isText(value.created_at)
    && isNullableText(value.started_at) && isNullableText(value.finished_at) && isRecord(value.result);
}

function isBackgroundJobSummary(value: unknown): value is BackgroundJobSummary {
  return isRecord(value) && isText(value.checked_at) && isNumber(value.queued) && isNumber(value.retry)
    && isNumber(value.running) && isNumber(value.dead) && isNumber(value.succeeded_last_24h)
    && isNullableText(value.last_succeeded_at);
}

function isCandidateProfileResponse(value: unknown): value is CandidateProfileResponse {
  return isRecord(value) && isRecord(value.profile) && isRecord(value.completeness)
    && isNumber(value.completeness.percent) && (value.profile_version === null || isNumber(value.profile_version))
    && (value.created_at === null || isText(value.created_at));
}

function isRegisteredOpportunitySource(value: unknown): value is RegisteredOpportunitySource {
  return isRecord(value) && isNumber(value.id) && isText(value.name)
    && ["rss", "atom", "manual"].includes(String(value.source_type))
    && isNullableText(value.source_url) && isText(value.source_category)
    && isNullableText(value.geographic_scope) && isNullableText(value.country)
    && typeof value.enabled === "boolean" && Array.isArray(value.category_ids)
    && isRecord(value.ingestion_config) && isNumber(value.ingestion_config.max_entries)
    && (value.ingestion_config.refresh_interval_minutes === undefined || isNumber(value.ingestion_config.refresh_interval_minutes))
    && value.category_ids.every(isText) && ["never", "running", "succeeded", "partial_failure", "failed"].includes(String(value.last_status))
    && isNullableText(value.last_error_code) && isText(value.created_at) && isText(value.updated_at)
    && isNullableText(value.last_attempted_at) && isNullableText(value.last_succeeded_at);
}

function isRegisteredOpportunitySourceResponse(value: unknown): value is { source: RegisteredOpportunitySource } {
  return isRecord(value) && isRegisteredOpportunitySource(value.source);
}

function isOpportunitySourceRun(value: unknown): value is OpportunitySourceRun {
  return isRecord(value) && isNumber(value.id) && isNumber(value.source_id)
    && ["queued", "running", "succeeded", "partial_failure", "failed"].includes(String(value.status))
    && (value.batch_id === null || isNumber(value.batch_id))
    && isNumber(value.discovered_count) && isNumber(value.created_count) && isNumber(value.duplicate_count)
    && isNullableText(value.error_code) && isNullableText(value.started_at)
    && isNullableText(value.finished_at) && isText(value.created_at);
}

function isReadinessAssessment(value: unknown): value is ReadinessAssessment {
  return isRecord(value) && isNumber(value.id) && isNumber(value.opportunity_id)
    && isNumber(value.opportunity_version) && isNumber(value.profile_version)
    && isRecord(value.eligibility) && isRecord(value.competitiveness)
    && Array.isArray(value.recommendations) && isText(value.assessed_at);
}

function isRoadmapAction(value: unknown): value is RoadmapAction {
  return isRecord(value) && isNumber(value.id) && isNumber(value.assessment_id)
    && isText(value.title) && isText(value.reason) && Array.isArray(value.supported_opportunity_ids)
    && isText(value.priority) && isText(value.status);
}

function isOpportunityCategoriesResponse(value: unknown): value is OpportunityCategoriesResponse {
  return isRecord(value) && Array.isArray(value.categories) && value.categories.every((category) =>
    isRecord(category)
    && OPPORTUNITY_CATEGORIES.some((known) => known.id === category.id && known.label === category.label)
    && isNumber(category.opportunity_count)
    && Number.isInteger(category.opportunity_count)
    && category.opportunity_count >= 0,
  );
}

function isOpportunityIngestionResponse(value: unknown): value is OpportunityIngestionResponse {
  if (!isRecord(value) || !isRecord(value.batch) || !Array.isArray(value.items) || typeof value.replayed !== "boolean") return false;
  const batch = value.batch;
  if (!isNumber(batch.id) || !isNullableText(batch.supplied_source_url)
    || !["processing", "completed", "partial_failure", "failed"].includes(String(batch.processing_status))
    || !isNumber(batch.total_detected_items) || !isNumber(batch.successful_items) || !isNumber(batch.failed_items)
    || !isText(batch.created_at) || !isText(batch.updated_at)) return false;
  return value.items.every(isOpportunityItem);
}

function isOpportunityItem(item: unknown): item is OpportunityIngestionResponse["items"][number] {
  return isRecord(item) && isNumber(item.id) && isNullableText(item.candidate_title)
    && isText(item.candidate_description) && isText(item.original_excerpt)
    && Array.isArray(item.associated_urls) && item.associated_urls.every(isText)
    && isNullableText(item.candidate_classification)
    && ["needs_review", "pending_review", "processing", "processed", "needs_correction", "approved", "rejected", "duplicate", "promoted", "detected", "failed"].includes(String(item.processing_status))
    && isNullableText(item.error_code) && (item.resulting_opportunity_id === null || isNumber(item.resulting_opportunity_id))
    && isText(item.created_at) && isRecord(item.extracted_data)
    && (item.extraction_schema_version === null || isText(item.extraction_schema_version))
    && isNullableText(item.provider_name) && isNullableText(item.model_name)
    && isNumber(item.processing_attempts) && isNullableText(item.last_processing_error)
    && (item.possible_duplicate_opportunity_id === null || isNumber(item.possible_duplicate_opportunity_id))
    && (item.processed_at === null || isText(item.processed_at))
    && (item.reviewed_at === null || isText(item.reviewed_at));
}

function isCanonicalOpportunity(value: unknown): value is CanonicalOpportunity {
  return isRecord(value) && isNumber(value.id) && isText(value.title)
    && isNullableText(value.description) && isNullableText(value.organization)
    && isNullableText(value.country) && isNullableText(value.opportunity_type)
    && isNullableText(value.location_city)
    && (value.location_latitude === null || isNumber(value.location_latitude))
    && (value.location_longitude === null || isNumber(value.location_longitude))
    && isNullableText(value.level) && isNullableText(value.field)
    && isNullableText(value.funding_type) && (typeof value.stipend_available === "boolean" || value.stipend_available === null)
    && isNullableText(value.stipend_details) && isNullableText(value.coverage)
    && isNullableText(value.eligibility_requirements) && isNullableText(value.requirements)
    && isNullableText(value.language_requirements) && isNullableText(value.application_url)
    && isNullableText(value.official_source_url) && ["active", "closed", "unknown"].includes(String(value.availability_status))
    && (value.category_id === null || OPPORTUNITY_CATEGORIES.some((category) => category.id === value.category_id))
    && isText(value.verification_status) && Array.isArray(value.deadlines);
}

function isChatResponse(value: unknown): value is ChatResponse {
  return isRecord(value) && isText(value.reply) && isNumber(value.conversation_id) && (value.attachment_notice === undefined || isText(value.attachment_notice));
}
function isStandup(value: unknown): value is StandupResponse { return isRecord(value) && isText(value.standup); }
function isPrivacySettings(value: unknown): value is PrivacySettings { return isRecord(value) && typeof value.cloud_ai_fallback === "boolean" && (value.ai_mode === "local-only" || value.ai_mode === "cloud-fallback"); }
function isAuthSession(value: unknown): value is AuthSession { return isRecord(value) && typeof value.authenticated === "boolean"; }
function isFlashcardResponse(value: unknown): value is FlashcardResponse {
  return isRecord(value) && Array.isArray(value.flashcards) && value.flashcards.every((card) => isRecord(card) && isText(card.q) && isText(card.a)) && (value.source_note === undefined || isText(value.source_note));
}
function isCompletedTask(value: unknown): value is Pick<Task, "id" | "text" | "category" | "description" | "created_at" | "target_month"> {
  return isRecord(value) && isNumber(value.id) && isText(value.text) && isText(value.category) && isText(value.description) && isText(value.created_at) && (value.target_month === undefined || isText(value.target_month));
}
