export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export interface DashboardOverview {
  total_jobs: number;
  qualified_jobs: number;
  active_applications: number;
  awaiting_approval: number;
  pending_questions: number;
  discovered_contacts: number;
  replied_contacts: number;
  recruiter_replies_count: number;
  assessments_count: number;
  interviews_count: number;
  pending_tasks: number;
  running_tasks: number;
  failed_tasks: number;
}

export interface ApplicationEventItem {
  id: string;
  application_id: string | null;
  event_type: string;
  summary: string;
  email_thread_id: string | null;
  occurred_at: string;
  company_name?: string | null;
  job_title?: string | null;
  application_status?: string | null;
}

export interface JobEvaluation {
  summary?: string;
  strengths?: string[];
  gaps?: string[];
  keywords_matched?: string[];
  provider_model?: string | null;
}

export interface JobItem {
  id: string;
  company_id: string | null;
  company_name: string | null;
  raw_url: string;
  canonical_url: string;
  source_portal: string | null;
  title: string | null;
  location: string | null;
  salary_range: string | null;
  jd_text: string | null;
  status: string;
  application_id?: string | null;
  application_status?: string | null;
  effective_status?: string | null;
  match_score: number | null;
  evaluation_json: JobEvaluation;
  twenty_crm_id?: string | null;
  crm_synced_at?: string | null;
  created_at: string;
}

export interface PipelineSettings {
  auto_apply_without_approval: boolean;
  min_qualified_percent: number;
}

export interface JobListParams {
  status?: string;
  source_portal?: string;
  min_score?: number;
  search?: string;
  sort_by?: "created_at" | "match_score";
}

export interface JobImportResult {
  submitted_count: number;
  imported_count: number;
  duplicate_count: number;
  invalid_count: number;
  imported_jobs: JobItem[];
  duplicate_urls: string[];
}

export interface DocumentItem {
  id: string;
  application_id: string | null;
  doc_type: string;
  file_format: string;
  storage_path: string;
  page_count: number | null;
  validation_passed: boolean;
  validation_report: Record<string, unknown>;
  created_at: string;
}

export interface ApplicationItem {
  id: string;
  job_id: string;
  job_title: string | null;
  company_name: string | null;
  canonical_url: string | null;
  status: string;
  approval_granted: boolean;
  notes: string | null;
  form_snapshot: Record<string, unknown>;
  resume_doc_id: string | null;
  cover_letter_doc_id: string | null;
  documents: DocumentItem[];
  pending_questions_count: number;
  submitted_at: string | null;
  twenty_crm_id?: string | null;
  crm_synced_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OutreachMessageItem {
  id: string;
  contact_id: string;
  channel: string;
  direction: string;
  sequence_step: number;
  subject: string | null;
  body: string;
  status: string;
  scheduled_for: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface ContactItem {
  id: string;
  company_id: string | null;
  job_id: string | null;
  company_name: string | null;
  full_name: string;
  role_category: string;
  title: string | null;
  linkedin_url: string | null;
  email: string | null;
  outreach_status: string;
  twenty_crm_id?: string | null;
  crm_synced_at?: string | null;
  messages: OutreachMessageItem[];
  active_enrollment?: {
    enrollment_id: string;
    campaign_id: string;
    campaign_name: string;
    status: string;
    current_node_id: string;
    current_stage_label: string;
    can_unenroll: boolean;
  } | null;
  created_at: string;
}

export interface OutreachLimits {
  linkedin_daily_connection_cap: number;
  linkedin_daily_message_cap: number;
  linkedin_daily_visit_cap?: number;
  linkedin_daily_like_cap?: number;
  linkedin_daily_endorse_cap?: number;
  email_daily_send_cap: number;
  work_hours_start: string;
  work_hours_end: string;
  outreach_paused: boolean;
  linkedin_connections_sent_today?: number;
  linkedin_messages_sent_today?: number;
  linkedin_visits_today?: number;
  linkedin_likes_today?: number;
  linkedin_endorsements_today?: number;
  emails_sent_today?: number;
  can_send_linkedin_connection?: boolean;
  can_send_linkedin_message?: boolean;
  can_visit_linkedin_profile?: boolean;
  can_like_linkedin_post?: boolean;
  can_endorse_linkedin_skill?: boolean;
  can_send_email?: boolean;
}

export interface CampaignStats {
  total_enrolled: number;
  active: number;
  connected: number;
  paused_replied: number;
  completed: number;
}

export interface CampaignWorkflowNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: {
    nodeType: string;
    label: string;
    delay_value?: number;
    delay_unit?: string;
    timeout_days?: number;
    message_template?: string;
  };
}

export interface CampaignWorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: string;
}

export interface CampaignItem {
  id: string;
  role_category: string;
  name: string;
  description: string;
  is_active: boolean;
  auto_enroll: boolean;
  workflow_json: {
    nodes: CampaignWorkflowNode[];
    edges: CampaignWorkflowEdge[];
  };
  stats: CampaignStats;
  updated_at: string;
}

export interface CampaignStageAnalytics {
  node_id: string;
  label: string;
  node_type: string;
  passed_through: number;
  currently_at: number;
  paused_here: number;
}

export interface CampaignAnalyticsOverview {
  totals: CampaignStats;
  campaigns: {
    id: string;
    role_category: string;
    name: string;
    is_active: boolean;
    auto_enroll: boolean;
    stats: CampaignStats;
    stages: CampaignStageAnalytics[];
  }[];
}

export interface StageContactItem {
  enrollment_id: string;
  contact_id: string;
  full_name: string;
  title: string | null;
  company_name: string | null;
  linkedin_url: string | null;
  status: string;
  current_node_id: string;
  is_current_stage: boolean;
  connected_at: string | null;
  next_action_at: string | null;
  passed_at?: string | null;
}

export interface DiscoverySettings {
  max_contacts_per_company: number;
  hiring_managers_target: number;
  recruiters_target: number;
  employees_target: number;
  discovery_instructions: string;
}

export interface DiscoveryQueueItem {
  task_id: string;
  company_name: string;
  status: string;
  contacts_saved: number | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileEntry {
  id: string;
  section: string;
  title: string;
  content_json: Record<string, unknown>;
  verified: boolean;
  updated_at: string;
}

export interface QAEntry {
  id: string;
  question_normalized: string;
  question_raw: string;
  answer_text: string | null;
  status: string;
  updated_at: string;
}

export interface AgentTask {
  id: string;
  skill_name: string;
  task_type: string;
  status: string;
  priority: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error_message: string | null;
  claimed_by: string | null;
  attempts: number;
  max_attempts: number;
  created_at: string;
  updated_at: string;
}

export type JobSearchEnv = "prod" | "test";

let currentEnv: JobSearchEnv = "prod";

export function setActiveEnv(env: JobSearchEnv) {
  currentEnv = env === "test" ? "test" : "prod";
}

export function getActiveEnv(): JobSearchEnv {
  if (typeof window !== "undefined") {
    const saved = window.localStorage.getItem("jobsearch-env");
    if (saved === "test" || saved === "prod") {
      currentEnv = saved;
    }
  }
  return currentEnv;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-JobSearch-Env": getActiveEnv(),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    apiFetch<{ status: string; env?: string; database: string; version: string }>("/health"),
  resetTestDb: () =>
    apiFetch<{ jobs: number; applications: number; contacts: number; events: number }>(
      "/api/dev/reset-test-db",
      { method: "POST" }
    ),
  overview: () => apiFetch<DashboardOverview>("/api/dashboard/overview"),
  listJobs: (params?: JobListParams) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.source_portal) query.set("source_portal", params.source_portal);
    if (params?.min_score !== undefined) query.set("min_score", String(params.min_score));
    if (params?.search) query.set("search", params.search);
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    const qs = query.toString();
    return apiFetch<JobItem[]>(`/api/jobs${qs ? `?${qs}` : ""}`);
  },
  updateJobStatus: (job_id: string, status: string) =>
    apiFetch<JobItem>(`/api/jobs/${job_id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  deleteJob: (job_id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/jobs/${job_id}`, {
      method: "DELETE",
    }),
  deleteJobsBatch: (job_ids: string[]) =>
    apiFetch<{ deleted_count: number }>("/api/jobs/delete-batch", {
      method: "POST",
      body: JSON.stringify({ job_ids }),
    }),
  importJobs: (urls: string[], source_portal?: string) =>
    apiFetch<JobImportResult>("/api/jobs/import", {
      method: "POST",
      body: JSON.stringify({ urls, source_portal }),
    }),
  selectBatch: (job_ids: string[]) =>
    apiFetch<{ queued_applications: number }>("/api/jobs/select-batch", {
      method: "POST",
      body: JSON.stringify({ job_ids }),
    }),
  applyQualified: () =>
    apiFetch<{ queued_applications: number; archived_count: number; threshold: number }>(
      "/api/jobs/apply-qualified",
      { method: "POST" }
    ),
  listApplications: (status?: string) =>
    apiFetch<ApplicationItem[]>(`/api/applications${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  getPipelineSettings: () => apiFetch<PipelineSettings>("/api/applications/settings"),
  updatePipelineSettings: (settings: PipelineSettings) =>
    apiFetch<PipelineSettings>("/api/applications/settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    }),
  updateApplicationStage: (id: string, status: string, notes?: string) =>
    apiFetch<ApplicationItem>(`/api/applications/${id}/stage`, {
      method: "PATCH",
      body: JSON.stringify({ status, notes }),
    }),
  approveApplication: (id: string) =>
    apiFetch<ApplicationItem>(`/api/applications/${id}/approve`, { method: "POST" }),
  denyApplication: (id: string, reason = "Denied by user in Portal") =>
    apiFetch<ApplicationItem>(`/api/applications/${id}/deny`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  documentDownloadUrl: (docId: string) =>
    `${API_BASE_URL}/api/documents/${docId}/download?env=${getActiveEnv()}`,
  documentPreviewUrl: (docId: string) =>
    `${API_BASE_URL}/api/documents/${docId}/preview?env=${getActiveEnv()}`,
  listContacts: (role_category?: string) =>
    apiFetch<ContactItem[]>(
      `/api/outreach/contacts${role_category ? `?role_category=${encodeURIComponent(role_category)}` : ""}`
    ),
  triggerContactDiscovery: (company_name: string, job_id?: string) =>
    apiFetch<{ task_id: string; status: string }>("/api/outreach/contacts/discover", {
      method: "POST",
      body: JSON.stringify({ company_name, job_id }),
    }),
  createOutreachMessage: (payload: {
    contact_id: string;
    channel: "linkedin" | "email";
    sequence_step: number;
    subject?: string;
    body: string;
    auto_approve?: boolean;
  }) =>
    apiFetch<OutreachMessageItem>("/api/outreach/messages", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  approveOutreachMessage: (message_id: string) =>
    apiFetch<OutreachMessageItem>(`/api/outreach/messages/${message_id}/approve`, {
      method: "POST",
    }),
  getOutreachLimits: () => apiFetch<OutreachLimits>("/api/outreach/limits"),
  updateOutreachLimits: (limits: OutreachLimits) =>
    apiFetch<OutreachLimits>("/api/outreach/limits", {
      method: "PUT",
      body: JSON.stringify(limits),
    }),
  getDiscoverySettings: () => apiFetch<DiscoverySettings>("/api/outreach/discovery-settings"),
  updateDiscoverySettings: (settings: DiscoverySettings) =>
    apiFetch<DiscoverySettings>("/api/outreach/discovery-settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    }),
  listDiscoveryQueue: () => apiFetch<DiscoveryQueueItem[]>("/api/outreach/discovery-queue"),
  listProfile: () => apiFetch<ProfileEntry[]>("/api/knowledge-base/profile"),
  importResumeProfile: async (file: File, replaceExisting: boolean) => {
    const form = new FormData();
    form.append("file", file);
    form.append("replace_existing", String(replaceExisting));
    const res = await fetch(`${API_BASE_URL}/api/knowledge-base/profile/import-resume`, {
      method: "POST",
      headers: {
        "X-JobSearch-Env": getActiveEnv(),
      },
      body: form,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `Upload failed (${res.status})`);
    }
    return res.json() as Promise<ProfileEntry[]>;
  },
  createProfileEntry: (entry: {
    section: string;
    title: string;
    content_json: Record<string, unknown>;
    verified: boolean;
  }) =>
    apiFetch<ProfileEntry>("/api/knowledge-base/profile", {
      method: "POST",
      body: JSON.stringify(entry),
    }),
  updateProfileEntry: (
    id: string,
    entry: {
      section?: string;
      title?: string;
      content_json?: Record<string, unknown>;
      verified?: boolean;
    }
  ) =>
    apiFetch<ProfileEntry>(`/api/knowledge-base/profile/${id}`, {
      method: "PUT",
      body: JSON.stringify(entry),
    }),
  deleteProfileEntry: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/knowledge-base/profile/${id}`, {
      method: "DELETE",
    }),
  listQA: () => apiFetch<QAEntry[]>("/api/knowledge-base/qa"),
  createQA: (question_raw: string, answer_text: string) =>
    apiFetch<QAEntry>("/api/knowledge-base/qa", {
      method: "POST",
      body: JSON.stringify({ question_raw, answer_text, status: "verified" }),
    }),
  approveQA: (id: string, answer_text: string) =>
    apiFetch<QAEntry>(`/api/knowledge-base/qa/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ answer_text, status: "verified" }),
    }),
  updateQA: (id: string, question_raw: string, answer_text: string) =>
    apiFetch<QAEntry>(`/api/knowledge-base/qa/${id}`, {
      method: "PUT",
      body: JSON.stringify({ question_raw, answer_text, status: "verified" }),
    }),
  deleteQA: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/knowledge-base/qa/${id}`, {
      method: "DELETE",
    }),
  listTasks: (status?: string) =>
    apiFetch<AgentTask[]>(`/api/tasks${status ? `?status=${encodeURIComponent(status)}` : ""}`),
  retryTask: (id: string) =>
    apiFetch<AgentTask>(`/api/tasks/${id}/retry`, { method: "POST" }),
  reclaimExpiredTasks: () =>
    apiFetch<{ reclaimed: number }>("/api/tasks/reclaim-expired", { method: "POST" }),
  retryAllFailedTasks: () =>
    apiFetch<{ retried: number }>("/api/tasks/retry-all-failed", { method: "POST" }),
  listInboxEvents: (event_type?: string) =>
    apiFetch<ApplicationEventItem[]>(
      `/api/inbox/events${event_type ? `?event_type=${encodeURIComponent(event_type)}` : ""}`
    ),
  triggerInboxSync: () =>
    apiFetch<{ task_id: string; status: string }>("/api/inbox/sync/trigger", {
      method: "POST",
    }),
  listCampaigns: () => apiFetch<CampaignItem[]>("/api/campaigns"),
  updateCampaign: (
    id: string,
    payload: {
      name?: string;
      description?: string;
      is_active?: boolean;
      auto_enroll?: boolean;
      workflow_json?: { nodes: CampaignWorkflowNode[]; edges: CampaignWorkflowEdge[] };
    }
  ) =>
    apiFetch<CampaignItem>(`/api/campaigns/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  resetCampaignWorkflow: (id: string) =>
    apiFetch<CampaignItem>(`/api/campaigns/${id}/reset-workflow`, { method: "POST" }),
  campaignsAnalytics: () =>
    apiFetch<CampaignAnalyticsOverview>("/api/campaigns/analytics/overview"),
  listStageContacts: (campaignId: string, nodeId: string) =>
    apiFetch<StageContactItem[]>(`/api/campaigns/${campaignId}/stages/${nodeId}/contacts`),
  enrollContactsInCampaigns: (contact_ids: string[]) =>
    apiFetch<{ enrolled: number }>("/api/campaigns/enroll", {
      method: "POST",
      body: JSON.stringify({ contact_ids }),
    }),
  pauseEnrollment: (enrollmentId: string) =>
    apiFetch<{ status: string }>(`/api/campaigns/enrollments/${enrollmentId}/pause`, {
      method: "POST",
    }),
  resumeEnrollment: (enrollmentId: string) =>
    apiFetch<{ status: string }>(`/api/campaigns/enrollments/${enrollmentId}/resume`, {
      method: "POST",
    }),
  unenrollEnrollment: (enrollmentId: string) =>
    apiFetch<{ unenrolled: boolean }>(`/api/campaigns/enrollments/${enrollmentId}`, {
      method: "DELETE",
    }),
  deleteContact: (contactId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/outreach/contacts/${contactId}`, {
      method: "DELETE",
    }),
  triggerCampaignTick: () =>
    apiFetch<{ delays_advanced: number; timeouts_routed_no: number; tasks_queued: number }>(
      "/api/campaigns/tick",
      { method: "POST" }
    ),
  triggerSyncConnections: () =>
    apiFetch<{ task_id: string; status: string }>("/api/campaigns/sync-connections/trigger", {
      method: "POST",
    }),
  getCRMStatus: () =>
    apiFetch<{
      companies: { total: number; synced: number; unsynced: number };
      jobs: { total: number; synced: number; unsynced: number };
      applications: { total: number; synced: number; unsynced: number };
      contacts: { total: number; synced: number; unsynced: number };
      pending_tasks: number;
      failed_tasks: number;
    }>("/api/crm/status"),
  syncAllToCRM: () =>
    apiFetch<{
      queued: number;
      companies: number;
      jobs: number;
      applications: number;
      contacts: number;
    }>("/api/crm/sync-all", { method: "POST" }),
};
