"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  GitBranch,
  Heart,
  Linkedin,
  Mail,
  PauseCircle,
  Play,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";
import {
  api,
  CampaignAnalyticsOverview,
  CampaignItem,
  CampaignWorkflowEdge,
  CampaignWorkflowNode,
  ContactItem,
  DiscoveryQueueItem,
  DiscoverySettings,
  OutreachLimits,
} from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Skeleton,
} from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { CampaignFlowchart } from "@/components/outreach/CampaignFlowchart";
import { CampaignStageDashboard } from "@/components/outreach/CampaignStageDashboard";

type OutreachTab = "campaigns" | "dashboard" | "contacts" | "limits";

const DEFAULT_LIMITS: OutreachLimits = {
  linkedin_daily_connection_cap: 12,
  linkedin_daily_message_cap: 25,
  linkedin_daily_visit_cap: 30,
  linkedin_daily_like_cap: 20,
  linkedin_daily_endorse_cap: 15,
  email_daily_send_cap: 20,
  work_hours_start: "09:00",
  work_hours_end: "18:00",
  outreach_paused: false,
  linkedin_connections_sent_today: 0,
  linkedin_messages_sent_today: 0,
  linkedin_visits_today: 0,
  linkedin_likes_today: 0,
  linkedin_endorsements_today: 0,
  emails_sent_today: 0,
};

const DEFAULT_DISCOVERY: DiscoverySettings = {
  max_contacts_per_company: 15,
  hiring_managers_target: 5,
  recruiters_target: 5,
  employees_target: 5,
  discovery_instructions:
    "Find up to 15 relevant contacts per company: 5 Hiring Managers / Team Leaders, 5 Recruiters / TA, and 5 Employees on the target team.",
};

const ROLE_TABS = [
  { key: "", label: "All Contacts" },
  { key: "hiring_manager", label: "Hiring Managers" },
  { key: "recruiter", label: "Recruiters & TA" },
  { key: "employee", label: "Employees" },
];

const PAGE_TABS: { key: OutreachTab; label: string; icon: React.ReactNode }[] = [
  {
    key: "campaigns",
    label: "Campaigns & Flowcharts",
    icon: <GitBranch className="h-3.5 w-3.5" />,
  },
  {
    key: "dashboard",
    label: "Stage Dashboard",
    icon: <BarChart3 className="h-3.5 w-3.5" />,
  },
  {
    key: "contacts",
    label: "Contacts & Queue",
    icon: <Users className="h-3.5 w-3.5" />,
  },
  {
    key: "limits",
    label: "Limits & Rules",
    icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
  },
];

function OutreachHubContent() {
  const { toast } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as OutreachTab | null;
  const activeTab: OutreachTab =
    rawTab && ["campaigns", "dashboard", "contacts", "limits"].includes(rawTab)
      ? rawTab
      : "campaigns";

  const setActiveTab = (tab: OutreachTab) => {
    router.replace(`/outreach?tab=${tab}`, { scroll: false });
  };

  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<CampaignAnalyticsOverview | null>(null);
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [discoveryQueue, setDiscoveryQueue] = useState<DiscoveryQueueItem[]>([]);
  const [discoverySettings, setDiscoverySettings] =
    useState<DiscoverySettings>(DEFAULT_DISCOVERY);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("");
  const [activeContact, setActiveContact] = useState<ContactItem | null>(null);
  const [limits, setLimits] = useState<OutreachLimits>(DEFAULT_LIMITS);
  const [ticking, setTicking] = useState(false);
  const [syncingConnections, setSyncingConnections] = useState(false);

  // Trigger discovery
  const [discoverCompany, setDiscoverCompany] = useState("");

  // Draft new message
  const [channel, setChannel] = useState<"linkedin" | "email">("linkedin");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [camps, an, c, l, dq, ds] = await Promise.all([
        api.listCampaigns(),
        api.campaignsAnalytics(),
        api.listContacts(roleFilter || undefined),
        api.getOutreachLimits(),
        api.listDiscoveryQueue(),
        api.getDiscoverySettings(),
      ]);
      setCampaigns(camps);
      setSelectedCampaignId((prev) =>
        prev && camps.some((x) => x.id === prev) ? prev : camps[0]?.id || null
      );
      setAnalytics(an);
      setContacts(c);
      setLimits(l);
      setDiscoveryQueue(dq);
      setDiscoverySettings(ds);
      setActiveContact((prev) => (prev ? c.find((x) => x.id === prev.id) || prev : null));
    } catch {
      // backend offline
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedCampaign =
    campaigns.find((c) => c.id === selectedCampaignId) || campaigns[0] || null;
  const selectedCampaignAnalytics = analytics?.campaigns.find(
    (c) => c.id === selectedCampaign?.id
  );

  const handleToggleCampaignField = async (
    camp: CampaignItem,
    field: "is_active" | "auto_enroll"
  ) => {
    const updated = await api.updateCampaign(camp.id, {
      [field]: !camp[field],
    });
    setCampaigns((prev) => prev.map((c) => (c.id === camp.id ? updated : c)));
    toast(
      field === "is_active"
        ? `${camp.name} ${updated.is_active ? "activated" : "paused"}`
        : `${camp.name} auto-enroll ${updated.auto_enroll ? "enabled" : "disabled"}`
    );
    await loadAll();
  };

  const handleSaveWorkflow = async (workflow: {
    nodes: CampaignWorkflowNode[];
    edges: CampaignWorkflowEdge[];
  }) => {
    if (!selectedCampaign) return;
    await api.updateCampaign(selectedCampaign.id, { workflow_json: workflow });
    toast(`Saved flowchart for ${selectedCampaign.name}`);
    await loadAll();
  };

  const handleResetWorkflow = async () => {
    if (!selectedCampaign) return;
    await api.resetCampaignWorkflow(selectedCampaign.id);
    toast(`Reset ${selectedCampaign.name} to default warm-up + drip flow`);
    await loadAll();
  };

  const handleRunTick = async () => {
    setTicking(true);
    try {
      const res = await api.triggerCampaignTick();
      toast("Campaign tick complete", {
        description: `Delays advanced: ${res.delays_advanced} · Timeouts → NO: ${res.timeouts_routed_no} · Tasks queued: ${res.tasks_queued}`,
      });
      await loadAll();
    } finally {
      setTicking(false);
    }
  };

  const handleSyncConnections = async () => {
    setSyncingConnections(true);
    try {
      await api.triggerSyncConnections();
      toast("Queued accepted-connections sync for OpenBot", {
        description: "OpenBot will inspect accepted LinkedIn invitations and advance YES branches.",
      });
      await loadAll();
    } finally {
      setSyncingConnections(false);
    }
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.updateOutreachLimits({
      linkedin_daily_connection_cap: limits.linkedin_daily_connection_cap,
      linkedin_daily_message_cap: limits.linkedin_daily_message_cap,
      linkedin_daily_visit_cap: limits.linkedin_daily_visit_cap ?? 30,
      linkedin_daily_like_cap: limits.linkedin_daily_like_cap ?? 20,
      linkedin_daily_endorse_cap: limits.linkedin_daily_endorse_cap ?? 15,
      email_daily_send_cap: limits.email_daily_send_cap,
      work_hours_start: limits.work_hours_start,
      work_hours_end: limits.work_hours_end,
      outreach_paused: limits.outreach_paused,
    });
    setLimits(updated);
    toast("Daily outreach safety limits updated");
  };

  const handleSaveDiscoverySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.updateDiscoverySettings(discoverySettings);
    setDiscoverySettings(updated);
    toast("Discovery limits & OpenBot instructions saved");
  };

  const handleTogglePause = async () => {
    const nextPaused = !limits.outreach_paused;
    const updated = await api.updateOutreachLimits({
      linkedin_daily_connection_cap: limits.linkedin_daily_connection_cap,
      linkedin_daily_message_cap: limits.linkedin_daily_message_cap,
      linkedin_daily_visit_cap: limits.linkedin_daily_visit_cap ?? 30,
      linkedin_daily_like_cap: limits.linkedin_daily_like_cap ?? 20,
      linkedin_daily_endorse_cap: limits.linkedin_daily_endorse_cap ?? 15,
      email_daily_send_cap: limits.email_daily_send_cap,
      work_hours_start: limits.work_hours_start,
      work_hours_end: limits.work_hours_end,
      outreach_paused: nextPaused,
    });
    setLimits(updated);
    toast(nextPaused ? "All outreach paused" : "Outreach resumed", {
      type: nextPaused ? "warning" : "success",
    });
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discoverCompany.trim()) return;
    await api.triggerContactDiscovery(discoverCompany.trim());
    toast(`Queued ${discoverCompany.trim()} for contact discovery`, {
      description: `Target: ${discoverySettings.max_contacts_per_company} contacts (${discoverySettings.hiring_managers_target} HM / ${discoverySettings.recruiters_target} Recruiter / ${discoverySettings.employees_target} Employee).`,
    });
    setDiscoverCompany("");
    await loadAll();
  };

  const handleEnrollContact = async (contactId: string) => {
    const res = await api.enrollContactsInCampaigns([contactId]);
    toast(
      res.enrolled > 0
        ? "Contact enrolled in its role campaign"
        : "Contact is already enrolled in its campaign"
    );
    await loadAll();
  };

  const handleDraftMessage = async (autoApprove: boolean) => {
    if (!activeContact || !body.trim()) return;
    const outboundSteps = activeContact.messages.filter((m) => m.direction === "outbound").length;
    await api.createOutreachMessage({
      contact_id: activeContact.id,
      channel,
      sequence_step: outboundSteps + 1,
      subject: channel === "email" ? subject.trim() || undefined : undefined,
      body: body.trim(),
      auto_approve: autoApprove,
    });
    setSubject("");
    setBody("");
    toast(autoApprove ? "Message queued for OpenBot send" : "Draft saved");
    await loadAll();
  };

  const handleApproveMessage = async (messageId: string) => {
    await api.approveOutreachMessage(messageId);
    toast("Message approved & queued for OpenBot");
    await loadAll();
  };

  const quotaCards = [
    {
      label: "Profile Visits Today",
      used: limits.linkedin_visits_today ?? 0,
      cap: limits.linkedin_daily_visit_cap ?? 30,
      icon: <Eye className="h-4 w-4 text-sky-500" />,
    },
    {
      label: "Post Likes Today",
      used: limits.linkedin_likes_today ?? 0,
      cap: limits.linkedin_daily_like_cap ?? 20,
      icon: <Heart className="h-4 w-4 text-pink-500" />,
    },
    {
      label: "Skill Endorsements Today",
      used: limits.linkedin_endorsements_today ?? 0,
      cap: limits.linkedin_daily_endorse_cap ?? 15,
      icon: <Award className="h-4 w-4 text-violet-500" />,
    },
    {
      label: "Connection Requests Today",
      used: limits.linkedin_connections_sent_today ?? 0,
      cap: limits.linkedin_daily_connection_cap,
      icon: <UserPlus className="h-4 w-4 text-primary" />,
    },
    {
      label: "LinkedIn Messages Today",
      used: limits.linkedin_messages_sent_today ?? 0,
      cap: limits.linkedin_daily_message_cap,
      icon: <Send className="h-4 w-4 text-indigo-500" />,
    },
    {
      label: "Outbound Emails Today",
      used: limits.emails_sent_today ?? 0,
      cap: limits.email_daily_send_cap,
      icon: <Mail className="h-4 w-4 text-emerald-500" />,
    },
  ];

  const queueStatusVariant = (status: string) => {
    if (status === "completed") return "success";
    if (status === "failed" || status === "dead_letter") return "danger";
    if (status === "claimed" || status === "running") return "warning";
    return "info";
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            LinkedIn Outreach &amp; Campaigns
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Manage 3 constant role-based drip flowcharts, monitor stage funnels, and enforce daily safety caps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="py-1">
            <Clock className="h-3 w-3" />
            {limits.work_hours_start}–{limits.work_hours_end}
          </Badge>
          <Button
            size="sm"
            variant="secondary"
            onClick={handleSyncConnections}
            disabled={syncingConnections}
          >
            <Linkedin className="h-3.5 w-3.5 text-primary" />
            {syncingConnections ? "Syncing..." : "Sync Accepted Connections"}
          </Button>
          <Button size="sm" variant="secondary" onClick={handleRunTick} disabled={ticking}>
            <Play className="h-3.5 w-3.5" />
            {ticking ? "Running..." : "Run Campaign Tick"}
          </Button>
          <Button
            size="sm"
            variant={limits.outreach_paused ? "primary" : "secondary"}
            onClick={handleTogglePause}
          >
            {limits.outreach_paused ? (
              <>
                <PlayCircle className="h-4 w-4" /> Resume All
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4" /> Pause All
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        {PAGE_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              activeTab === t.key
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Campaigns & Flowcharts */}
      {activeTab === "campaigns" && (
        <div className="space-y-5">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {campaigns.map((camp) => {
                const isSelected = camp.id === selectedCampaign?.id;
                return (
                  <div
                    key={camp.id}
                    onClick={() => setSelectedCampaignId(camp.id)}
                    className={`cursor-pointer rounded-xl border bg-card p-4 shadow-sm transition-all ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/20"
                        : "border-border hover:border-primary/40"
                    } space-y-3`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">{camp.name}</h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {camp.description}
                        </p>
                      </div>
                      <Badge variant={camp.is_active ? "success" : "danger"}>
                        {camp.is_active ? "Active" : "Paused"}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
                      <span>{camp.stats.total_enrolled} enrolled</span>
                      <span>·</span>
                      <span className="text-primary">{camp.stats.active} active</span>
                      <span>·</span>
                      <span className="text-emerald-500">{camp.stats.connected} connected</span>
                      <span>·</span>
                      <span className="text-amber-500">{camp.stats.paused_replied} replied</span>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleCampaignField(camp, "is_active")}
                        className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          camp.is_active
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                            : "border-border bg-muted text-muted-foreground"
                        }`}
                      >
                        {camp.is_active ? "Campaign ON" : "Campaign OFF"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleCampaignField(camp, "auto_enroll")}
                        className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          camp.auto_enroll
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border bg-muted text-muted-foreground"
                        }`}
                      >
                        {camp.auto_enroll ? "Auto-Enroll ON" : "Auto-Enroll OFF"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedCampaign && (
            <CampaignFlowchart
              campaign={selectedCampaign}
              stagesAnalytics={selectedCampaignAnalytics?.stages}
              onSave={handleSaveWorkflow}
              onReset={handleResetWorkflow}
            />
          )}
        </div>
      )}

      {/* TAB 2: Stage Dashboard */}
      {activeTab === "dashboard" && (
        <CampaignStageDashboard analytics={analytics} onRefresh={loadAll} />
      )}

      {/* TAB 3: Contacts & Discovery Queue */}
      {activeTab === "contacts" && (
        <div className="space-y-5">
          {/* Discovery Queue */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Contact Discovery Queue ({discoveryQueue.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Target per company: {discoverySettings.max_contacts_per_company} contacts (
                    {discoverySettings.hiring_managers_target} HM ·{" "}
                    {discoverySettings.recruiters_target} Recruiter ·{" "}
                    {discoverySettings.employees_target} Employee)
                  </p>
                </div>
              </div>
              <form onSubmit={handleDiscover} className="flex w-full gap-2 sm:w-auto">
                <input
                  value={discoverCompany}
                  onChange={(e) => setDiscoverCompany(e.target.value)}
                  placeholder="Add company to discovery queue..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none sm:w-64"
                />
                <Button type="submit" size="sm">
                  <Search className="h-3.5 w-3.5" />
                  Queue Company
                </Button>
              </form>
            </div>

            {discoveryQueue.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-4 text-center text-xs text-muted-foreground">
                No companies queued for discovery yet. Type a company name above to queue OpenBot.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {discoveryQueue.map((item) => (
                  <div
                    key={item.task_id}
                    className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-xs"
                  >
                    <span className="font-medium text-foreground">{item.company_name}</span>
                    <Badge variant={queueStatusVariant(item.status)}>{item.status}</Badge>
                    {item.contacts_saved !== null && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        +{item.contacts_saved}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Role Category Filter Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {ROLE_TABS.map((tab) => (
              <button
                key={tab.key || "all"}
                onClick={() => setRoleFilter(tab.key)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  roleFilter === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Contacts Table */}
          {loading ? (
            <Card className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </Card>
          ) : contacts.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No contacts discovered yet"
              description="Queue a company above and let OpenBot discover Hiring Managers, Recruiters/TA, and Employees."
            />
          ) : (
            <Card className="overflow-x-auto p-0">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Tier</th>
                    <th className="px-4 py-3">Sequence Progress</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Campaign</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {contacts.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setActiveContact(c)}
                      className="cursor-pointer transition-colors hover:bg-muted/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{c.full_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.title || "—"}
                          {c.company_name ? ` · ${c.company_name}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge>{c.role_category}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">
                        {c.messages.length} step(s)
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            c.outreach_status === "replied"
                              ? "success"
                              : c.outreach_status === "discovered"
                              ? "default"
                              : "info"
                          }
                        >
                          {c.outreach_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleEnrollContact(c.id)}
                        >
                          <GitBranch className="h-3 w-3" />
                          Enroll
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* TAB 4: Limits & Discovery Rules */}
      {activeTab === "limits" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {quotaCards.map((q) => {
              const ratio = q.cap > 0 ? q.used / q.cap : 0;
              const color = ratio >= 0.9 ? "rose" : ratio >= 0.7 ? "amber" : "emerald";
              return (
                <Card key={q.label} className="space-y-2.5 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">{q.label}</span>
                    {q.icon}
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                      {q.used}
                      <span className="text-sm font-normal text-muted-foreground"> / {q.cap}</span>
                    </span>
                    <Badge variant={limits.outreach_paused ? "danger" : "success"}>
                      {limits.outreach_paused ? "Paused" : "Active"}
                    </Badge>
                  </div>
                  <ProgressBar value={q.used} max={Math.max(q.cap, 1)} color={color} />
                </Card>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <form onSubmit={handleSaveLimits} className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Global Daily Safety Caps (Shared Across All 3 Campaigns)
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Enforced across Visits, Likes, Endorsements, Connections, Messages, and Email.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Visits / Day</span>
                    <input
                      type="number"
                      value={limits.linkedin_daily_visit_cap ?? 30}
                      onChange={(e) =>
                        setLimits({ ...limits, linkedin_daily_visit_cap: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Likes / Day</span>
                    <input
                      type="number"
                      value={limits.linkedin_daily_like_cap ?? 20}
                      onChange={(e) =>
                        setLimits({ ...limits, linkedin_daily_like_cap: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Endorsements / Day</span>
                    <input
                      type="number"
                      value={limits.linkedin_daily_endorse_cap ?? 15}
                      onChange={(e) =>
                        setLimits({ ...limits, linkedin_daily_endorse_cap: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Connections / Day</span>
                    <input
                      type="number"
                      value={limits.linkedin_daily_connection_cap}
                      onChange={(e) =>
                        setLimits({
                          ...limits,
                          linkedin_daily_connection_cap: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>LI Messages / Day</span>
                    <input
                      type="number"
                      value={limits.linkedin_daily_message_cap}
                      onChange={(e) =>
                        setLimits({
                          ...limits,
                          linkedin_daily_message_cap: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Emails / Day</span>
                    <input
                      type="number"
                      value={limits.email_daily_send_cap}
                      onChange={(e) =>
                        setLimits({ ...limits, email_daily_send_cap: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Work Hours Start</span>
                    <input
                      value={limits.work_hours_start}
                      onChange={(e) => setLimits({ ...limits, work_hours_start: e.target.value })}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Work Hours End</span>
                    <input
                      value={limits.work_hours_end}
                      onChange={(e) => setLimits({ ...limits, work_hours_end: e.target.value })}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                </div>
                <Button type="submit" className="w-full">
                  Save Global Daily Caps
                </Button>
              </form>
            </Card>

            <Card className="p-5">
              <form onSubmit={handleSaveDiscoverySettings} className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Contact Discovery Limits &amp; Agent Instructions
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Passed directly into every OpenBot contact discovery task.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Max Contacts / Company</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={discoverySettings.max_contacts_per_company}
                      onChange={(e) =>
                        setDiscoverySettings({
                          ...discoverySettings,
                          max_contacts_per_company: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Hiring Managers Target</span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={discoverySettings.hiring_managers_target}
                      onChange={(e) =>
                        setDiscoverySettings({
                          ...discoverySettings,
                          hiring_managers_target: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Recruiters / TA Target</span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={discoverySettings.recruiters_target}
                      onChange={(e) =>
                        setDiscoverySettings({
                          ...discoverySettings,
                          recruiters_target: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    <span>Employees Target</span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={discoverySettings.employees_target}
                      onChange={(e) =>
                        setDiscoverySettings({
                          ...discoverySettings,
                          employees_target: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs text-muted-foreground">
                  <span>Custom Instructions for OpenBot</span>
                  <textarea
                    rows={4}
                    value={discoverySettings.discovery_instructions}
                    onChange={(e) =>
                      setDiscoverySettings({
                        ...discoverySettings,
                        discovery_instructions: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-border bg-background p-2.5 text-xs leading-relaxed text-foreground"
                  />
                </label>
                <Button type="submit" variant="secondary" className="w-full">
                  Save Discovery Rules
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* Dripify Sequence Step Timeline Drawer */}
      <Drawer
        open={Boolean(activeContact)}
        onClose={() => setActiveContact(null)}
        title={activeContact?.full_name || "Contact Sequence"}
        subtitle={`${activeContact?.title || activeContact?.role_category || ""}${activeContact?.company_name ? ` · ${activeContact.company_name}` : ""}`}
      >
        {activeContact && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{activeContact.role_category}</Badge>
              <Badge variant={activeContact.outreach_status === "replied" ? "success" : "info"}>
                {activeContact.outreach_status}
              </Badge>
              {activeContact.email && <Badge>{activeContact.email}</Badge>}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleEnrollContact(activeContact.id)}
              >
                <RefreshCw className="h-3 w-3" />
                Enroll in Role Campaign
              </Button>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Sequence Timeline
              </h4>
              {activeContact.messages.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No outreach steps created yet. Draft Step 1 below or enroll in the role campaign.
                </p>
              ) : (
                <div className="relative space-y-4 border-l-2 border-border pl-5">
                  {activeContact.messages.map((m) => (
                    <div
                      key={m.id}
                      className="relative rounded-xl border border-border bg-muted/30 p-3.5 text-xs"
                    >
                      <span
                        className={`absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-card ${
                          m.status === "sent" || m.status === "replied"
                            ? "bg-emerald-500"
                            : m.status === "draft"
                            ? "bg-amber-500"
                            : "bg-primary"
                        }`}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {m.direction === "inbound"
                            ? `Inbound Reply (${m.channel})`
                            : `Step ${m.sequence_step} · ${m.channel}`}
                        </span>
                        <Badge
                          variant={
                            m.status === "sent" || m.status === "replied"
                              ? "success"
                              : m.status === "draft"
                              ? "warning"
                              : "info"
                          }
                        >
                          {m.status}
                        </Badge>
                      </div>
                      {m.subject && (
                        <p className="mt-1 font-medium text-foreground">Subject: {m.subject}</p>
                      )}
                      <p className="mt-1.5 whitespace-pre-wrap text-muted-foreground">{m.body}</p>
                      {m.status === "draft" && (
                        <div className="mt-2.5">
                          <Button size="sm" onClick={() => handleApproveMessage(m.id)}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve &amp; Queue Send
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {activeContact.outreach_status !== "replied" ? (
              <div className="space-y-3 border-t border-border pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Compose Next Sequence Step
                </h4>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as "linkedin" | "email")}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                >
                  <option value="linkedin">LinkedIn Message / Connection</option>
                  <option value="email">Outbound Email</option>
                </select>
                {channel === "email" && (
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Email subject..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                )}
                <textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write personalized message..."
                  className="w-full rounded-lg border border-border bg-background p-3 text-xs text-foreground"
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleDraftMessage(false)}
                  >
                    Save Draft
                  </Button>
                  <Button size="sm" onClick={() => handleDraftMessage(true)}>
                    Queue for OpenBot Send
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-300">
                Contact replied — automated follow-ups and campaign steps are paused automatically.
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}

export default function OutreachPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <OutreachHubContent />
    </Suspense>
  );
}
