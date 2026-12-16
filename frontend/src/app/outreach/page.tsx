"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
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
import { api, ContactItem, OutreachLimits } from "@/lib/api";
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

const ROLE_TABS = [
  { key: "", label: "All Contacts" },
  { key: "hiring_manager", label: "Hiring Managers" },
  { key: "recruiter", label: "Recruiters & TA" },
  { key: "employee", label: "Employees" },
];

export default function OutreachPage() {
  const { toast } = useApp();
  const [contacts, setContacts] = useState<ContactItem[]>([]);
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
      const [c, l] = await Promise.all([
        api.listContacts(roleFilter || undefined),
        api.getOutreachLimits(),
      ]);
      setContacts(c);
      setLimits(l);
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
    toast("Outreach safety limits updated");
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
    toast(`Contact discovery queued for ${discoverCompany.trim()}`, {
      description: "OpenBot will find Hiring Managers, Recruiters/TA, and Employees.",
    });
    setDiscoverCompany("");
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Dripify-Style Outreach
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Coordinate LinkedIn &amp; email sequences with strict daily safety caps and automatic reply halting.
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
            Limits &amp; Discovery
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
          description="Trigger OpenBot Contact Discovery for a target company to find Hiring Managers, Recruiters/TA, and Employees."
          action={
            <Button size="sm" onClick={() => setSettingsOpen(true)}>
              <Search className="h-4 w-4" />
              Trigger Contact Discovery
            </Button>
          }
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

      {/* Safety Limits & Discovery Drawer */}
      <Drawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Outreach Safety Limits & Discovery"
        subtitle="Configure OpenBot daily rate limits and trigger company contact discovery."
      >
        <div className="space-y-6">
          <form onSubmit={handleDiscover} className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
            <h4 className="text-sm font-semibold text-foreground">
              Trigger OpenBot Contact Discovery
            </h4>
            <p className="text-xs text-muted-foreground">
              Finds Hiring Managers, Recruiters/TA, and Employees at a target company.
            </p>
            <div className="flex gap-2">
              <input
                value={discoverCompany}
                onChange={(e) => setDiscoverCompany(e.target.value)}
                placeholder="Company name (e.g., Stripe, Acme AI)..."
                className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
              <Button type="submit" size="sm">
                Queue
              </Button>
            </div>
          </form>

          <form onSubmit={handleSaveLimits} className="space-y-4">
            <h4 className="text-sm font-semibold text-foreground">Daily Platform Caps</h4>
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
            <Button type="submit" className="w-full">
              Save Safety Limits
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

            {/* Vertical Connected Step Timeline */}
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
                    <div key={m.id} className="relative rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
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
