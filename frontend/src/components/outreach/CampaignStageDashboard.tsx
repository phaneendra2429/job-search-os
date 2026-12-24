"use client";

import React, { useState } from "react";
import { PauseCircle, PlayCircle, Users } from "lucide-react";
import {
  api,
  CampaignAnalyticsOverview,
  CampaignStageAnalytics,
  StageContactItem,
} from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, ProgressBar } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

export function CampaignStageDashboard({
  analytics,
  onRefresh,
}: {
  analytics: CampaignAnalyticsOverview | null;
  onRefresh: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState("");
  const [drawerSubtitle, setDrawerSubtitle] = useState("");
  const [stageContacts, setStageContacts] = useState<StageContactItem[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);

  if (!analytics) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title="Loading stage analytics..."
        description="Fetching live enrollment and funnel counts across your 3 constant LinkedIn campaigns."
      />
    );
  }

  const openStage = async (
    campaignId: string,
    campaignName: string,
    stage: CampaignStageAnalytics
  ) => {
    setDrawerTitle(stage.label);
    setDrawerSubtitle(`${campaignName} · Passed: ${stage.passed_through} · Currently at: ${stage.currently_at}`);
    setDrawerOpen(true);
    setLoadingContacts(true);
    try {
      const list = await api.listStageContacts(campaignId, stage.node_id);
      setStageContacts(list);
    } finally {
      setLoadingContacts(false);
    }
  };

  const handlePause = async (enrId: string) => {
    await api.pauseEnrollment(enrId);
    toast("Contact enrollment paused", { type: "warning" });
    setStageContacts((prev) =>
      prev.map((c) => (c.enrollment_id === enrId ? { ...c, status: "paused_manual" } : c))
    );
    await onRefresh();
  };

  const handleResume = async (enrId: string) => {
    await api.resumeEnrollment(enrId);
    toast("Contact enrollment resumed");
    setStageContacts((prev) =>
      prev.map((c) => (c.enrollment_id === enrId ? { ...c, status: "active" } : c))
    );
    await onRefresh();
  };

  const totals = analytics.totals;
  const kpis = [
    { label: "Total Enrolled", value: totals.total_enrolled, tone: "text-foreground" },
    { label: "Active in Flow", value: totals.active, tone: "text-primary" },
    { label: "Connected", value: totals.connected, tone: "text-emerald-500" },
    { label: "Paused (Replied)", value: totals.paused_replied, tone: "text-amber-500" },
    { label: "Completed", value: totals.completed, tone: "text-emerald-600 dark:text-emerald-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Cross-Campaign Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
            <p className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${k.tone}`}>
              {k.value}
            </p>
          </Card>
        ))}
      </div>

      {/* Per-Campaign Funnel & Stage Breakdown */}
      <div className="space-y-5">
        {analytics.campaigns.map((camp) => {
          const maxPassed = Math.max(camp.stats.total_enrolled, 1);
          return (
            <Card key={camp.id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-foreground">{camp.name}</h3>
                    <Badge variant={camp.is_active ? "success" : "danger"}>
                      {camp.is_active ? "Active" : "Paused"}
                    </Badge>
                    <Badge variant={camp.auto_enroll ? "info" : "default"}>
                      {camp.auto_enroll ? "Auto-Enroll ON" : "Auto-Enroll OFF"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Click any stage row to drill down into the contacts currently at or passed through it.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 font-mono text-xs tabular-nums">
                  <Badge>Enrolled: {camp.stats.total_enrolled}</Badge>
                  <Badge variant="success">Connected: {camp.stats.connected}</Badge>
                  <Badge variant="warning">Replied/Paused: {camp.stats.paused_replied}</Badge>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Stage</th>
                      <th className="px-4 py-2.5">Funnel Progress</th>
                      <th className="px-4 py-2.5 text-right">Passed Through</th>
                      <th className="px-4 py-2.5 text-right">Currently At</th>
                      <th className="px-4 py-2.5 text-right">Paused Here</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {camp.stages.map((st) => (
                      <tr
                        key={st.node_id}
                        onClick={() => openStage(camp.id, camp.name, st)}
                        className="cursor-pointer transition-colors hover:bg-muted/40"
                      >
                        <td className="px-4 py-2.5">
                          <span className="font-medium text-foreground">{st.label}</span>
                          <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                            {st.node_type}
                          </span>
                        </td>
                        <td className="w-48 px-4 py-2.5">
                          <ProgressBar
                            value={st.passed_through}
                            max={maxPassed}
                            color={st.paused_here > 0 ? "amber" : "primary"}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-foreground">
                          {st.passed_through}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-primary">
                          {st.currently_at}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-500">
                          {st.paused_here}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Stage Contacts Drill-Down Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={drawerTitle}
        subtitle={drawerSubtitle}
      >
        {loadingContacts ? (
          <p className="text-xs text-muted-foreground">Loading contacts...</p>
        ) : stageContacts.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No contacts have entered this stage yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {stageContacts.map((c) => {
              const isPaused = c.status === "paused_replied" || c.status === "paused_manual";
              return (
                <div
                  key={c.enrollment_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-foreground">{c.full_name}</div>
                    <div className="text-muted-foreground">
                      {c.title || "—"}
                      {c.company_name ? ` · ${c.company_name}` : ""}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge
                        variant={
                          c.status === "paused_replied"
                            ? "warning"
                            : c.status === "completed"
                            ? "success"
                            : "info"
                        }
                      >
                        {c.status}
                      </Badge>
                      {c.is_current_stage && <Badge>Current Stage</Badge>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isPaused ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleResume(c.enrollment_id)}
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume
                      </Button>
                    ) : c.status !== "completed" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handlePause(c.enrollment_id)}
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Pause
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>
    </div>
  );
}
