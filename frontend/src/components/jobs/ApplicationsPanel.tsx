"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Kanban,
  List,
  Send,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { api, ApplicationItem, PipelineSettings } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const STAGE_OPTIONS = [
  { value: "queued", label: "1. Queued" },
  { value: "preparing_docs", label: "1. Preparing Resume" },
  { value: "filling_form", label: "2. Filling the Form" },
  { value: "needs_answers", label: "Blocked / Question" },
  { value: "blocked", label: "Blocked / Issue (CAPTCHA, etc.)" },
  { value: "awaiting_approval", label: "Awaiting Approval" },
  { value: "submitting", label: "3. Submitting" },
  { value: "submitted", label: "3. Submitted" },
  { value: "assessment", label: "4. Assessment" },
  { value: "interview", label: "4. Interview" },
  { value: "offer", label: "5. Offer Letter" },
  { value: "rejected", label: "Rejected / Denied" },
];

export function ApplicationsPanel({
  onSwitchToBoard,
}: {
  onSwitchToBoard?: () => void;
}) {
  const { toast } = useApp();
  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<PipelineSettings>({
    auto_apply_without_approval: false,
    min_qualified_percent: 70,
  });
  const [showRejected, setShowRejected] = useState(false);

  // Default to Kanban view (persisted in localStorage)
  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("jobsearch_apps_view");
      if (saved === "kanban" || saved === "table") setViewMode(saved);
    }
  }, []);
  const setAndPersistView = (mode: "kanban" | "table") => {
    setViewMode(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("jobsearch_apps_view", mode);
    }
  };

  const [activeApp, setActiveApp] = useState<ApplicationItem | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [movingStage, setMovingStage] = useState(false);

  const openApplication = (app: ApplicationItem) => {
    setActiveApp(app);
    setPreviewDocId(null);
  };

  const load = useCallback(async () => {
    try {
      const [data, cfg] = await Promise.all([
        api.listApplications(),
        api.getPipelineSettings(),
      ]);
      setApps(data);
      setSettings(cfg);
      setActiveApp((prev) => (prev ? data.find((a) => a.id === prev.id) || prev : null));
    } catch {
      // backend offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleAggressive = async () => {
    const next = !settings.auto_apply_without_approval;
    const updated = await api.updatePipelineSettings({
      ...settings,
      auto_apply_without_approval: next,
    });
    setSettings(updated);
    toast(
      next
        ? "Aggressive Apply ON — ready forms auto-submit without waiting approval"
        : "Aggressive Apply OFF — forms pause in Awaiting Approval",
      {
        type: next ? "warning" : "success",
        description: next
          ? "Unknown questions will still pause in Needs Answers for safety."
          : undefined,
      }
    );
  };

  const handleApprove = async (id: string) => {
    await api.approveApplication(id);
    toast("Submission approved", {
      description: "OpenBot has been authorized to submit this application.",
    });
    await load();
  };

  const handleDeny = async (id: string) => {
    await api.denyApplication(id);
    toast("Application denied", {
      type: "warning",
      description: "Marked as rejected; synced to Job Board.",
    });
    await load();
  };

  const handleMoveStage = async (appId: string, nextStatus: string) => {
    setMovingStage(true);
    try {
      await api.updateApplicationStage(appId, nextStatus);
      toast(`Moved stage to ${nextStatus.replaceAll("_", " ")}`, {
        description: "Job Board status synced automatically.",
      });
      await load();
    } finally {
      setMovingStage(false);
    }
  };

  const statusVariant = (status: string) => {
    if (["submitted", "interview", "offer"].includes(status)) return "success";
    if (["needs_answers", "blocked", "awaiting_approval", "assessment"].includes(status))
      return "warning";
    if (status === "rejected") return "danger";
    return "info";
  };

  const getBlockerTags = (app: ApplicationItem): { label: string; variant: "warning" | "danger" | "info" }[] => {
    const tags: { label: string; variant: "warning" | "danger" | "info" }[] = [];
    const notesLower = (app.notes || "").toLowerCase();
    if (app.status === "needs_answers" || app.pending_questions_count > 0) {
      tags.push({
        label: app.pending_questions_count > 0 ? `Question (${app.pending_questions_count})` : "Question",
        variant: "warning",
      });
    }
    if (notesLower.includes("captcha") || notesLower.includes("bot") || notesLower.includes("verify")) {
      tags.push({ label: "CAPTCHA", variant: "danger" });
    }
    if (notesLower.includes("login") || notesLower.includes("auth") || notesLower.includes("2fa")) {
      tags.push({ label: "Auth / Login", variant: "danger" });
    }
    if (app.status === "blocked" && tags.length === 0) {
      tags.push({ label: "Blocked Issue", variant: "danger" });
    }
    return tags;
  };

  const canSubmitOrDeny = (app: ApplicationItem) =>
    !settings.auto_apply_without_approval &&
    (app.status === "awaiting_approval" ||
      (!app.approval_granted && !["submitted", "rejected", "submitting", "assessment", "interview", "offer"].includes(app.status)));

  const rejectedApps = apps.filter((a) => a.status === "rejected");
  const rejectedCount = rejectedApps.length;
  const activeApps = apps.filter((a) => a.status !== "rejected");
  const visibleApps = showRejected ? rejectedApps : activeApps;

  // 5 Core Kanban columns + conditional Awaiting Approval when Aggressive mode is OFF
  const kanbanColumns = [
    {
      key: "preparing",
      label: "Preparing Resume",
      statuses: ["queued", "preparing_docs"],
    },
    {
      key: "filling",
      label: "Filling Form",
      statuses: ["filling_form"],
    },
    {
      key: "blocked",
      label: "Blocked / Needs You",
      statuses: ["needs_answers", "blocked"],
    },
    ...(!settings.auto_apply_without_approval
      ? [
          {
            key: "awaiting_approval",
            label: "Awaiting Approval",
            statuses: ["awaiting_approval"],
          },
        ]
      : []),
    {
      key: "submitted",
      label: "Submitted",
      statuses: ["submitting", "submitted"],
    },
    {
      key: "progress",
      label: "Assessment / Interview",
      statuses: ["assessment", "interview"],
    },
    {
      key: "offer",
      label: "Offer Letter",
      statuses: ["offer"],
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Controls: Aggressive Apply Toggle + Show Rejected + Kanban/Table Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Aggressive Apply Pill Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={settings.auto_apply_without_approval}
            onClick={handleToggleAggressive}
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-sm transition-colors hover:border-amber-500/40"
          >
            <Zap
              className={`h-3.5 w-3.5 ${
                settings.auto_apply_without_approval ? "text-amber-500" : "text-muted-foreground"
              }`}
            />
            <span className="text-foreground">Apply without Approval</span>
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                settings.auto_apply_without_approval ? "bg-amber-500" : "bg-muted-foreground/30"
              }`}
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform"
                style={{
                  transform: settings.auto_apply_without_approval
                    ? "translateX(19px)"
                    : "translateX(2px)",
                }}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowRejected((v) => !v)}
            className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showRejected
                ? "border-rose-500/40 bg-rose-500/15 text-rose-500"
                : "border-border bg-muted/50 text-muted-foreground hover:text-foreground"
            }`}
          >
            {showRejected ? "Back to Pipeline" : `Rejected (${rejectedCount})`}
          </button>
        </div>

        <div className="flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setAndPersistView("kanban")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              viewMode === "kanban"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            Kanban
          </button>
          <button
            type="button"
            onClick={() => setAndPersistView("table")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              viewMode === "table"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Table
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title="No applications queued yet"
          description="Select qualified jobs on the Job Board tab to start OpenBot resume tailoring and form filling."
          action={
            <Button size="sm" onClick={onSwitchToBoard}>
              Open Job Board
            </Button>
          }
        />
      ) : showRejected ? (
        rejectedApps.length === 0 ? (
          <EmptyState
            icon={<XCircle className="h-5 w-5" />}
            title="No rejected applications"
            description="Denied or rejected applications will appear here when they happen."
            action={
              <Button size="sm" variant="secondary" onClick={() => setShowRejected(false)}>
                Back to Pipeline
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rejectedApps.map((app) => (
              <div
                key={app.id}
                onClick={() => openApplication(app)}
                className="cursor-pointer space-y-2 rounded-xl border border-rose-500/25 bg-card p-3.5 shadow-sm transition-colors hover:border-rose-500/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-xs font-semibold text-foreground">
                      {app.job_title || "Untitled Role"}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {app.company_name || "Unknown Company"}
                    </div>
                  </div>
                  <Badge variant="danger" className="text-[10px]">
                    Rejected
                  </Badge>
                </div>
                {app.notes && (
                  <p className="line-clamp-2 text-[11px] text-muted-foreground">{app.notes}</p>
                )}
              </div>
            ))}
          </div>
        )
      ) : viewMode === "kanban" ? (
        <div
          className={`grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 ${
            kanbanColumns.length >= 7 ? "xl:grid-cols-7" : "xl:grid-cols-6"
          }`}
        >
          {kanbanColumns.map((col) => {
            const colApps = activeApps.filter((a) => col.statuses.includes(a.status));
            return (
              <div
                key={col.key}
                className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-muted/25 p-2.5"
              >
                <div className="flex items-center justify-between gap-1.5 pb-1">
                  <span className="text-[11px] font-semibold leading-tight text-foreground">
                    {col.label}
                  </span>
                  <span className="shrink-0 rounded-full bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                    {colApps.length}
                  </span>
                </div>

                {colApps.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border py-6 text-center text-[11px] text-muted-foreground">
                    Empty
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {colApps.map((app) => (
                      <div
                        key={app.id}
                        onClick={() => openApplication(app)}
                        className="cursor-pointer space-y-2 rounded-xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-primary/50"
                      >
                        <div>
                          <div className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
                            {app.job_title || "Untitled Role"}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {app.company_name || "Unknown Company"}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {getBlockerTags(app).map((tag) => (
                            <Badge key={tag.label} variant={tag.variant} className="text-[10px]">
                              {tag.label}
                            </Badge>
                          ))}
                          {app.status === "assessment" && (
                            <Badge variant="warning" className="text-[10px]">
                              Assessment
                            </Badge>
                          )}
                          {app.status === "interview" && (
                            <Badge variant="success" className="text-[10px]">
                              Interview
                            </Badge>
                          )}
                          {app.documents.length > 0 && (
                            <Badge className="text-[10px]">
                              {app.documents.length} doc(s)
                            </Badge>
                          )}
                        </div>

                        {canSubmitOrDeny(app) && (
                          <div
                            className="flex items-center gap-1.5 border-t border-border pt-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="sm"
                              className="flex-1 px-2 py-1 text-[11px]"
                              onClick={() => handleApprove(app.id)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Submit
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              className="px-2 py-1 text-[11px]"
                              onClick={() => handleDeny(app.id)}
                            >
                              <XCircle className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Role &amp; Company</th>
                <th className="px-4 py-3">Documents</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleApps.map((app) => (
                <tr
                  key={app.id}
                  onClick={() => openApplication(app)}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">
                      {app.job_title || "Untitled Role"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {app.company_name || "Unknown Company"}
                    </div>
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-wrap gap-1.5">
                      {app.documents.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Pending</span>
                      ) : (
                        app.documents.map((d) => (
                          <a
                            key={d.id}
                            href={api.documentDownloadUrl(d.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs text-primary hover:bg-muted"
                          >
                            <FileText className="h-3 w-3" />
                            {d.doc_type === "resume" ? "Resume" : "Cover"} (
                            {d.file_format.toUpperCase()})
                          </a>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                      {app.pending_questions_count > 0 && (
                        <Link
                          href="/knowledge-base"
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs font-medium text-amber-500 underline"
                        >
                          {app.pending_questions_count} Qs
                        </Link>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1.5">
                      {canSubmitOrDeny(app) && (
                        <>
                          <Button size="sm" onClick={() => handleApprove(app.id)}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve &amp; Submit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => handleDeny(app.id)}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Deny
                          </Button>
                        </>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => openApplication(app)}>
                        Review
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Application Detail & Stage Control Drawer */}
      <Drawer
        open={Boolean(activeApp)}
        onClose={() => setActiveApp(null)}
        title={activeApp?.job_title || "Application Review"}
        subtitle={`${activeApp?.company_name || "Unknown"} · Status: ${activeApp?.status || ""}`}
        footer={
          activeApp && canSubmitOrDeny(activeApp) ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button size="sm" variant="danger" onClick={() => handleDeny(activeApp.id)}>
                <XCircle className="h-3.5 w-3.5" />
                Deny
              </Button>
              <Button size="sm" onClick={() => handleApprove(activeApp.id)}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve &amp; Submit
              </Button>
            </div>
          ) : undefined
        }
      >
        {activeApp && (
          <div className="space-y-6">
            {/* Manual Stage Override */}
            <div className="space-y-1.5 rounded-xl border border-border bg-muted/25 p-3.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Move Pipeline Stage (syncs Job Board)
              </label>
              <select
                value={activeApp.status}
                disabled={movingStage}
                onChange={(e) => handleMoveStage(activeApp.id, e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
              >
                {STAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Tailored Documents */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Tailored Documents
              </h4>
              {activeApp.documents.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No tailored documents generated yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeApp.documents.map((doc) => {
                    const isPdf = doc.file_format.toLowerCase() === "pdf";
                    const isPreviewing = previewDocId === doc.id;
                    return (
                      <div key={doc.id} className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 p-3 text-xs">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-emerald-500" />
                            <div>
                              <div className="font-semibold text-foreground">
                                {doc.doc_type} ({doc.file_format.toUpperCase()})
                              </div>
                              <div className="text-muted-foreground">
                                Pages: {doc.page_count ?? "—"} ·{" "}
                                {doc.validation_passed
                                  ? "Truthfulness Verified"
                                  : "Check Validation"}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {isPdf && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setPreviewDocId(isPreviewing ? null : doc.id)
                                }
                              >
                                {isPreviewing ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" /> Hide
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3.5 w-3.5" /> Preview
                                  </>
                                )}
                              </Button>
                            )}
                            <a
                              href={api.documentDownloadUrl(doc.id)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </a>
                          </div>
                        </div>
                        {isPdf && isPreviewing && (
                          <iframe
                            src={api.documentPreviewUrl(doc.id)}
                            title="Resume PDF Preview"
                            className="h-[440px] w-full rounded-xl border border-border bg-white"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Filled Form Snapshot */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Filled Form Snapshot
              </h4>
              {Object.keys(activeApp.form_snapshot || {}).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  OpenBot has not attached a form snapshot yet.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border bg-muted/20 text-xs">
                  {Object.entries(activeApp.form_snapshot).map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-4 p-2.5">
                      <span className="font-mono text-muted-foreground">{k}</span>
                      <span className="text-right font-medium text-foreground">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
