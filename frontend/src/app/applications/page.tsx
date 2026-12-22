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
} from "lucide-react";
import { api, ApplicationItem } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const KANBAN_COLUMNS = [
  { key: "preparing", label: "Queued & Preparing", statuses: ["queued", "preparing_docs", "filling_form"] },
  { key: "needs_answers", label: "Needs Answers", statuses: ["needs_answers"] },
  { key: "awaiting_approval", label: "Awaiting Approval", statuses: ["awaiting_approval"] },
  { key: "submitted", label: "Submitting / Submitted", statuses: ["submitting", "submitted"] },
  { key: "progress", label: "Assessment / Interview", statuses: ["assessment", "interview", "offer"] },
];

export default function ApplicationsPage() {
  const { toast } = useApp();
  const [apps, setApps] = useState<ApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [activeApp, setActiveApp] = useState<ApplicationItem | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const openApplication = (app: ApplicationItem) => {
    setActiveApp(app);
    setPreviewDocId(null);
  };

  const load = useCallback(async () => {
    try {
      const data = await api.listApplications();
      setApps(data);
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
      description: "Marked as rejected; OpenBot will not submit this application.",
    });
    await load();
  };

  const statusVariant = (status: string) => {
    if (["submitted", "interview", "offer"].includes(status)) return "success";
    if (["needs_answers", "awaiting_approval", "assessment"].includes(status)) return "warning";
    if (status === "rejected") return "danger";
    return "info";
  };

  const canSubmitOrDeny = (app: ApplicationItem) =>
    app.status === "awaiting_approval" ||
    (!app.approval_granted && !["submitted", "rejected", "submitting"].includes(app.status));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Applications Pipeline
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Inspect tailored resumes, resolve paused questions, and grant final submission approval.
          </p>
        </div>

        <div className="flex items-center rounded-lg border border-border bg-muted/50 p-1">
          <button
            onClick={() => setViewMode("table")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "table"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Table
          </button>
          <button
            onClick={() => setViewMode("kanban")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === "kanban"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            Kanban
          </button>
        </div>
      </div>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </Card>
      ) : apps.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title="No applications queued yet"
          description="Select qualified jobs on the Job Board to start OpenBot resume tailoring and form filling."
          action={
            <Link href="/jobs">
              <Button size="sm">Open Job Board</Button>
            </Link>
          }
        />
      ) : viewMode === "table" ? (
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
              {apps.map((app) => (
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
                            {d.doc_type === "resume" ? "Resume" : "Cover"} ({d.file_format.toUpperCase()})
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
                    {app.status === "rejected" ? (
                      <Badge variant="danger">Denied</Badge>
                    ) : canSubmitOrDeny(app) ? (
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" variant="danger" onClick={() => handleDeny(app.id)}>
                          <XCircle className="h-3.5 w-3.5" />
                          Deny
                        </Button>
                        <Button size="sm" onClick={() => handleApprove(app.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Submit
                        </Button>
                      </div>
                    ) : (
                      <Badge variant="success">
                        {app.status === "submitted" ? "Submitted" : "Authorized"}
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-5">
          {KANBAN_COLUMNS.map((col) => {
            const colApps = apps.filter((a) => col.statuses.includes(a.status));
            return (
              <div
                key={col.key}
                className="flex flex-col rounded-xl border border-border bg-muted/25 p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-foreground">{col.label}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                    {colApps.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {colApps.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">Empty</p>
                  ) : (
                    colApps.map((app) => (
                      <div
                        key={app.id}
                        onClick={() => openApplication(app)}
                        className="w-full cursor-pointer rounded-lg border border-border bg-card p-3 text-left shadow-xs transition-all hover:border-primary/50"
                      >
                        <p className="text-xs font-semibold text-foreground">
                          {app.job_title || "Untitled Role"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {app.company_name || "Unknown Company"}
                        </p>
                        <div className="mt-2.5 flex items-center justify-between">
                          <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {app.documents.length} doc(s)
                          </span>
                        </div>
                        {canSubmitOrDeny(app) && (
                          <div
                            className="mt-2.5 flex items-center gap-1.5 border-t border-border pt-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="sm"
                              className="flex-1 text-[11px]"
                              onClick={() => handleApprove(app.id)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Submit
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              className="text-[11px]"
                              onClick={() => handleDeny(app.id)}
                            >
                              <XCircle className="h-3 w-3" />
                              Deny
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Approval Review & PDF Preview Slide-Over Drawer */}
      <Drawer
        open={Boolean(activeApp)}
        onClose={() => setActiveApp(null)}
        widthClass="max-w-2xl"
        title={activeApp?.job_title || "Application Review"}
        subtitle={`${activeApp?.company_name || "Unknown Company"} · Status: ${activeApp?.status || ""}`}
        footer={
          activeApp && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                {activeApp.approval_granted
                  ? "Submission already authorized."
                  : "Review resume & form fields before authorizing OpenBot to submit."}
              </span>
              {canSubmitOrDeny(activeApp) && (
                <div className="flex items-center gap-2">
                  <Button variant="danger" onClick={() => handleDeny(activeApp.id)}>
                    <XCircle className="h-4 w-4" />
                    Deny
                  </Button>
                  <Button onClick={() => handleApprove(activeApp.id)}>
                    <CheckCircle2 className="h-4 w-4" />
                    Approve &amp; Submit
                  </Button>
                </div>
              )}
            </div>
          )
        }
      >
        {activeApp && (
          <div className="space-y-5">
            {/* Documents & Truthfulness Validation */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Tailored Documents
              </h4>
              {activeApp.documents.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  OpenBot has not rendered tailored documents for this application yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-muted/30 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck
                          className={`h-4 w-4 ${
                            doc.validation_passed ? "text-emerald-500" : "text-amber-500"
                          }`}
                        />
                        <div>
                          <p className="font-medium text-foreground">
                            {doc.doc_type} ({doc.file_format.toUpperCase()})
                          </p>
                          <p className="text-muted-foreground">
                            Pages: {doc.page_count ?? "—"} ·{" "}
                            {doc.validation_passed
                              ? "Truthfulness Verified"
                              : "Validation Needs Review"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {doc.file_format === "pdf" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              setPreviewDocId((prev) => (prev === doc.id ? null : doc.id))
                            }
                          >
                            {previewDocId === doc.id ? (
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
                        >
                          <Button size="sm" variant="secondary">
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </Button>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {previewDocId && (
                <div className="overflow-hidden rounded-xl border border-border bg-background">
                  <iframe
                    src={api.documentPreviewUrl(previewDocId)}
                    title="Resume PDF Preview"
                    className="h-96 w-full"
                  />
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
                  No form fields captured yet.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border bg-background">
                  {Object.entries(activeApp.form_snapshot).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-3 gap-2 px-3.5 py-2.5 text-xs">
                      <span className="font-mono text-muted-foreground">{k}</span>
                      <span className="col-span-2 font-medium text-foreground">
                        {typeof v === "string" ? v : JSON.stringify(v)}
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
