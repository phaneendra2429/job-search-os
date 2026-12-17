"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Inbox,
  Mail,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { api, ApplicationEventItem, DashboardOverview } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, ProgressBar, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const EMPTY_OVERVIEW: DashboardOverview = {
  total_jobs: 0,
  qualified_jobs: 0,
  active_applications: 0,
  awaiting_approval: 0,
  pending_questions: 0,
  discovered_contacts: 0,
  replied_contacts: 0,
  recruiter_replies_count: 0,
  assessments_count: 0,
  interviews_count: 0,
  pending_tasks: 0,
  running_tasks: 0,
  failed_tasks: 0,
};

const SIGNAL_TABS = [
  { key: "", label: "All Signals" },
  { key: "recruiter_reply", label: "Recruiter Replies" },
  { key: "assessment", label: "Assessments" },
  { key: "interview", label: "Interviews" },
  { key: "offer", label: "Offers" },
  { key: "rejection", label: "Rejections" },
];

export default function OverviewPage() {
  const { toast } = useApp();
  const [data, setData] = useState<DashboardOverview>(EMPTY_OVERVIEW);
  const [events, setEvents] = useState<ApplicationEventItem[]>([]);
  const [signalTab, setSignalTab] = useState("");
  const [activeEvent, setActiveEvent] = useState<ApplicationEventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    try {
      const [ov, ev] = await Promise.all([api.overview(), api.listInboxEvents()]);
      setData(ov);
      setEvents(ev);
    } catch {
      toast("Backend unreachable", {
        type: "warning",
        description: "Start Docker containers with python scripts/jobsearch.py start",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSyncInbox = async () => {
    setSyncing(true);
    try {
      await api.triggerInboxSync();
      toast("Inbox sync queued", {
        description: "OpenBot Email Management is scanning for replies, assessments & interviews.",
      });
      await load();
    } catch {
      toast("Failed to queue inbox sync", { type: "error" });
    } finally {
      setSyncing(false);
    }
  };

  const primaryKpis = [
    {
      label: "Qualified Jobs",
      value: data.qualified_jobs,
      sub: `of ${data.total_jobs} imported`,
      href: "/jobs",
      icon: <Briefcase className="h-4 w-4 text-primary" />,
    },
    {
      label: "Applications",
      value: data.active_applications,
      sub: `${data.awaiting_approval} awaiting approval`,
      href: "/applications",
      icon: <Send className="h-4 w-4 text-indigo-500" />,
    },
    {
      label: "Interviews & Assessments",
      value: data.interviews_count + data.assessments_count,
      sub: `${data.interviews_count} interviews · ${data.assessments_count} OAs`,
      href: "#inbox-signals",
      icon: <Sparkles className="h-4 w-4 text-emerald-500" />,
    },
    {
      label: "Outreach Replies",
      value: data.replied_contacts,
      sub: `of ${data.discovered_contacts} contacts · ${data.recruiter_replies_count} emails`,
      href: "/outreach",
      icon: <Users className="h-4 w-4 text-amber-500" />,
    },
  ];

  const funnelBase = Math.max(data.total_jobs, 1);
  const funnelStages = [
    { label: "Imported URLs", count: data.total_jobs, color: "primary" as const },
    { label: "AI Qualified", count: data.qualified_jobs, color: "primary" as const },
    { label: "Applications Started", count: data.active_applications, color: "emerald" as const },
    { label: "Assessments Received", count: data.assessments_count, color: "amber" as const },
    { label: "Interviews Scheduled", count: data.interviews_count, color: "emerald" as const },
  ];

  const actionItems = [
    {
      label: "Applications Awaiting Final Approval",
      count: data.awaiting_approval,
      href: "/applications",
      tone: "warning" as const,
      icon: <CheckCircle2 className="h-4 w-4 text-amber-500" />,
    },
    {
      label: "Unknown Form Questions to Answer",
      count: data.pending_questions,
      href: "/knowledge-base",
      tone: "warning" as const,
      icon: <HelpCircle className="h-4 w-4 text-amber-500" />,
    },
    {
      label: "Failed / Dead-Letter OpenBot Tasks",
      count: data.failed_tasks,
      href: "/agent-tasks",
      tone: "danger" as const,
      icon: <AlertTriangle className="h-4 w-4 text-rose-500" />,
    },
    {
      label: "Active OpenBot Queue (Pending / Running)",
      count: data.pending_tasks + data.running_tasks,
      href: "/agent-tasks",
      tone: "info" as const,
      icon: <Cpu className="h-4 w-4 text-primary" />,
    },
  ];

  const eventBadge = (type: string) => {
    if (type === "interview" || type === "offer") return "success";
    if (type === "assessment" || type === "recruiter_reply") return "warning";
    if (type === "rejection") return "danger";
    return "info";
  };

  const countForTab = (key: string) =>
    key === "" ? events.length : events.filter((e) => e.event_type === key).length;

  const visibleEvents = signalTab
    ? events.filter((e) => e.event_type === signalTab)
    : events;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Command Center
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The portal displays. The backend manages. PostgreSQL remembers. OpenBot executes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/jobs?import=1">
            <Button>Import Batch URLs</Button>
          </Link>
          <Button variant="secondary" onClick={handleSyncInbox} disabled={syncing}>
            <Mail className="h-4 w-4" />
            {syncing ? "Queueing..." : "Sync Inbox"}
          </Button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)
          : primaryKpis.map((kpi) => (
              <Link key={kpi.label} href={kpi.href}>
                <Card className="group h-full hover:border-primary/50">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      {kpi.label}
                    </span>
                    <div className="rounded-lg bg-muted p-1.5">{kpi.icon}</div>
                  </div>
                  <p className="mt-3 font-mono text-3xl font-semibold tracking-tight tabular-nums text-foreground">
                    {kpi.value}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{kpi.sub}</p>
                </Card>
              </Link>
            ))}
      </div>

      {/* Pipeline Funnel + Action Required Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="space-y-4 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Conversion Funnel</h3>
              <p className="text-xs text-muted-foreground">
                End-to-end job search progression from imported URLs to interviews
              </p>
            </div>
            <Badge variant="info" className="shrink-0 whitespace-nowrap">
              Live PostgreSQL
            </Badge>
          </div>
          <div className="space-y-3.5 pt-1">
            {funnelStages.map((stage) => {
              const pct = data.total_jobs > 0 ? Math.round((stage.count / funnelBase) * 100) : 0;
              return (
                <div key={stage.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{stage.label}</span>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {stage.count} ({pct}%)
                    </span>
                  </div>
                  <ProgressBar value={stage.count} max={funnelBase} color={stage.color} />
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="space-y-3 lg:col-span-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Action Required</h3>
            <p className="text-xs text-muted-foreground">
              Human-in-the-loop checkpoints waiting on your decision
            </p>
          </div>
          <div className="space-y-2 pt-1">
            {actionItems.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/60"
              >
                <span className="flex items-center gap-2.5 font-medium text-foreground">
                  {item.icon}
                  {item.label}
                </span>
                <span className="flex items-center gap-1.5">
                  <Badge variant={item.count > 0 ? item.tone : "default"}>
                    <span className="font-mono tabular-nums">{item.count}</span>
                  </Badge>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </span>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {/* Segregated Closed-Loop Inbox Signals */}
      <Card className="space-y-4">
        <div id="inbox-signals" className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Closed-Loop Inbox Signals (Segregated Emails)
            </h3>
            <p className="text-xs text-muted-foreground">
              Click any category tab to filter emails classified by OpenBot, or click a signal to inspect full details.
            </p>
          </div>
          <Badge variant="success">5/5 Phases Active</Badge>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {SIGNAL_TABS.map((tab) => {
            const cnt = countForTab(tab.key);
            return (
              <button
                key={tab.key || "all"}
                onClick={() => setSignalTab(tab.key)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all ${
                  signalTab === tab.key
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>

        {visibleEvents.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" />}
            title="No inbox signals in this category"
            description="Trigger an OpenBot Email Management sync to scan your inbox for recruiter replies, coding assessments, and interview invites."
            action={
              <Button size="sm" variant="secondary" onClick={handleSyncInbox}>
                Sync Inbox Now
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border">
            {visibleEvents.map((ev) => (
              <button
                key={ev.id}
                onClick={() => setActiveEvent(ev)}
                className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Badge variant={eventBadge(ev.event_type)} className="shrink-0">
                    {ev.event_type}
                  </Badge>
                  <div className="min-w-0">
                    {ev.company_name && (
                      <span className="mr-1.5 font-semibold text-foreground">
                        {ev.company_name}
                        {ev.job_title ? ` (${ev.job_title})` : ""}:
                      </span>
                    )}
                    <span className="text-muted-foreground">{ev.summary}</span>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                  {new Date(ev.occurred_at).toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Email Signal Detail Drawer */}
      <Drawer
        open={Boolean(activeEvent)}
        onClose={() => setActiveEvent(null)}
        title="Classified Email Signal"
        subtitle={
          activeEvent
            ? `${activeEvent.company_name || "Inbox Event"} · ${new Date(
                activeEvent.occurred_at
              ).toLocaleString()}`
            : ""
        }
        footer={
          activeEvent?.application_id ? (
            <Link href="/applications">
              <Button size="sm" className="w-full">
                View Linked Application in Pipeline
              </Button>
            </Link>
          ) : undefined
        }
      >
        {activeEvent && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={eventBadge(activeEvent.event_type)}>
                {activeEvent.event_type}
              </Badge>
              {activeEvent.application_status && (
                <Badge variant="info">
                  Pipeline Stage: {activeEvent.application_status}
                </Badge>
              )}
            </div>

            {activeEvent.company_name && (
              <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
                <p className="font-semibold text-foreground">{activeEvent.company_name}</p>
                {activeEvent.job_title && (
                  <p className="mt-0.5 text-muted-foreground">{activeEvent.job_title}</p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Email Summary / Extracted Message
              </h4>
              <div className="whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-sm leading-relaxed text-foreground">
                {activeEvent.summary}
              </div>
            </div>

            {activeEvent.email_thread_id && (
              <p className="font-mono text-xs text-muted-foreground">
                Email Thread ID: {activeEvent.email_thread_id}
              </p>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
