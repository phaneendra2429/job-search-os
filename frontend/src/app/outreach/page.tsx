"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  Linkedin,
  Mail,
  PauseCircle,
  PlayCircle,
  Search,
  Send,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import {
  api,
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

const DEFAULT_LIMITS: OutreachLimits = {
  linkedin_daily_connection_cap: 12,
  linkedin_daily_message_cap: 25,
  email_daily_send_cap: 20,
  work_hours_start: "09:00",
  work_hours_end: "18:00",
  outreach_paused: false,
  linkedin_connections_sent_today: 0,
  linkedin_messages_sent_today: 0,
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

export default function OutreachPage() {
  const { toast } = useApp();
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [discoveryQueue, setDiscoveryQueue] = useState<DiscoveryQueueItem[]>([]);
  const [discoverySettings, setDiscoverySettings] =
    useState<DiscoverySettings>(DEFAULT_DISCOVERY);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("");
  const [activeContact, setActiveContact] = useState<ContactItem | null>(null);
  const [limits, setLimits] = useState<OutreachLimits>(DEFAULT_LIMITS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Trigger discovery
  const [discoverCompany, setDiscoverCompany] = useState("");

  // Draft new message
  const [channel, setChannel] = useState<"linkedin" | "email">("linkedin");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [c, l, dq, ds] = await Promise.all([
        api.listContacts(roleFilter || undefined),
        api.getOutreachLimits(),
        api.listDiscoveryQueue(),
        api.getDiscoverySettings(),
      ]);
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

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.updateOutreachLimits({
      linkedin_daily_connection_cap: limits.linkedin_daily_connection_cap,
      linkedin_daily_message_cap: limits.linkedin_daily_message_cap,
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
      label: "LinkedIn Connections Today",
      used: limits.linkedin_connections_sent_today ?? 0,
      cap: limits.linkedin_daily_connection_cap,
      icon: <Linkedin className="h-4 w-4 text-primary" />,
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Dripify-Style Outreach
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Queue companies for contact discovery, configure OpenBot limits, and track LinkedIn/Email sequences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="py-1">
            <Clock className="h-3 w-3" />
            {limits.work_hours_start}–{limits.work_hours_end}
          </Badge>
          <Button
            size="sm"
            variant={limits.outreach_paused ? "primary" : "secondary"}
            onClick={handleTogglePause}
          >
            {limits.outreach_paused ? (
              <>
                <PlayCircle className="h-4 w-4" /> Resume Outreach
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4" /> Pause Outreach
              </>
            )}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
            <SlidersHorizontal className="h-4 w-4" />
            Limits &amp; Agent Rules
          </Button>
        </div>
      </div>

      {/* Live Daily Safety Quota Bars */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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

      {/* Visible Contact Discovery Queue + Inline Add Company */}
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
                {discoverySettings.hiring_managers_target} HM · {discoverySettings.recruiters_target}{" "}
                Recruiter · {discoverySettings.employees_target} Employee)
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
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Safety Limits & Discovery Agent Rules Drawer */}
      <Drawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Outreach Limits & OpenBot Discovery Rules"
        subtitle="Configure per-company contact targets, agent instructions, and daily platform caps."
      >
        <div className="space-y-6">
          <form
            onSubmit={handleSaveDiscoverySettings}
            className="space-y-4 rounded-xl border border-border bg-muted/25 p-4"
          >
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                Contact Discovery Limits &amp; Agent Instructions
              </h4>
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
            <Button type="submit" className="w-full">
              Save Discovery Rules
            </Button>
          </form>

          <form onSubmit={handleSaveLimits} className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground">Daily Platform Send Caps</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs text-muted-foreground">
                <span>LI Connects / Day</span>
                <input
                  type="number"
                  value={limits.linkedin_daily_connection_cap}
                  onChange={(e) =>
                    setLimits({ ...limits, linkedin_daily_connection_cap: Number(e.target.value) })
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
                    setLimits({ ...limits, linkedin_daily_message_cap: Number(e.target.value) })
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
            <Button type="submit" variant="secondary" className="w-full">
              Save Daily Send Caps
            </Button>
          </form>
        </div>
      </Drawer>

      {/* Dripify Sequence Step Timeline Drawer */}
      <Drawer
        open={Boolean(activeContact)}
        onClose={() => setActiveContact(null)}
        title={activeContact?.full_name || "Contact Sequence"}
        subtitle={`${activeContact?.title || activeContact?.role_category || ""}${activeContact?.company_name ? ` · ${activeContact.company_name}` : ""}`}
      >
        {activeContact && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <Badge>{activeContact.role_category}</Badge>
              <Badge variant={activeContact.outreach_status === "replied" ? "success" : "info"}>
                {activeContact.outreach_status}
              </Badge>
              {activeContact.email && <Badge>{activeContact.email}</Badge>}
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Sequence Timeline
              </h4>
              {activeContact.messages.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No outreach steps created yet. Draft Step 1 below.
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
                Contact replied — automated follow-ups are halted automatically.
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
