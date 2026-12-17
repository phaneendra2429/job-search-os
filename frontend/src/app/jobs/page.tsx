"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownWideNarrow,
  Briefcase,
  CheckSquare,
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api, JobImportResult, JobItem } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ScoreBar,
  Skeleton,
} from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const STATUS_TABS = [
  { key: "", label: "All" },
  { key: "imported", label: "Imported" },
  { key: "processing", label: "Evaluating" },
  { key: "qualified", label: "Qualified" },
  { key: "selected", label: "Selected" },
  { key: "applied", label: "Applied" },
  { key: "filtered_out", label: "Filtered Out" },
];

const SCORE_FILTERS = [
  { key: "", label: "Any" },
  { key: "60", label: "60+" },
  { key: "75", label: "75+" },
  { key: "85", label: "85+" },
];

export default function JobBoardPage() {
  const { toast } = useApp();
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Batch import drawer
  const [importOpen, setImportOpen] = useState(false);
  const [rawUrls, setRawUrls] = useState("");
  const [sourcePortal, setSourcePortal] = useState("jobright");
  const [importing, setImporting] = useState(false);
  const [lastImport, setLastImport] = useState<JobImportResult | null>(null);

  // Selection & Detail Drawer
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeJob, setActiveJob] = useState<JobItem | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [minScore, setMinScore] = useState<string>("");
  const [sortBy, setSortBy] = useState<"created_at" | "match_score">("created_at");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("import") === "1") setImportOpen(true);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const data = await api.listJobs({
        status: statusFilter || undefined,
        search: searchQuery.trim() || undefined,
        min_score: minScore ? Number(minScore) : undefined,
        sort_by: sortBy,
      });
      setJobs(data);
      setActiveJob((prev) => (prev ? data.find((j) => j.id === prev.id) || prev : null));
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, minScore, sortBy]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = rawUrls
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (!urls.length) return;
    setImporting(true);
    try {
      const res = await api.importJobs(urls, sourcePortal);
      setLastImport(res);
      setRawUrls("");
      toast(`Imported ${res.imported_count} new job(s)`, {
        description: `${res.duplicate_count} duplicate(s) removed by backend.`,
      });
      await loadJobs();
    } catch {
      toast("Failed to import URLs", { type: "error" });
    } finally {
      setImporting(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    jobs.length > 0 && jobs.every((j) => selectedIds.has(j.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(jobs.map((j) => j.id)));
    }
  };

  const selectAllQualified = () => {
    const qualifiedIds = jobs.filter((j) => j.status === "qualified").map((j) => j.id);
    if (!qualifiedIds.length) {
      toast("No qualified jobs visible", { type: "info" });
      return;
    }
    setSelectedIds(new Set(qualifiedIds));
    toast(`Selected ${qualifiedIds.length} qualified job(s)`, { type: "info" });
  };

  const handleQueueBatch = async () => {
    if (!selectedIds.size) return;
    try {
      const res = await api.selectBatch(Array.from(selectedIds));
      toast(`Queued ${res.queued_applications} application(s)`, {
        description: "OpenBot Resume Building tasks have been added to the queue.",
      });
      setSelectedIds(new Set());
      await loadJobs();
    } catch {
      toast("Failed to queue applications", { type: "error" });
    }
  };

  const handleOverrideStatus = async (jobId: string, nextStatus: string) => {
    try {
      const updated = await api.updateJobStatus(jobId, nextStatus);
      setActiveJob(updated);
      toast(`Job marked as ${nextStatus}`, { type: "info" });
      await loadJobs();
    } catch {
      toast("Failed to update job status", { type: "error" });
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    try {
      await api.deleteJob(jobId);
      if (activeJob?.id === jobId) setActiveJob(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
      toast("Job deleted", { type: "info" });
      await loadJobs();
    } catch (err) {
      toast("Failed to delete job", {
        type: "error",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleDeleteBatch = async () => {
    if (!selectedIds.size) return;
    try {
      const ids = Array.from(selectedIds);
      const res = await api.deleteJobsBatch(ids);
      if (activeJob && selectedIds.has(activeJob.id)) setActiveJob(null);
      setSelectedIds(new Set());
      toast(`Deleted ${res.deleted_count} job(s)`, { type: "info" });
      await loadJobs();
    } catch (err) {
      toast("Failed to delete selected jobs", {
        type: "error",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-5 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Job Board</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Backend deduplicates batch URLs; OpenBot extracts JDs and evaluates profile fit.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={selectAllQualified}>
            <CheckSquare className="h-4 w-4" />
            Select Qualified
          </Button>
          <Button onClick={() => setImportOpen(true)}>
            <Plus className="h-4 w-4" />
            Batch Import URLs
          </Button>
        </div>
      </div>

      {/* Polished Filter & Sort Toolbar */}
      <Card className="space-y-3.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key || "all"}
                onClick={() => setStatusFilter(tab.key)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                  statusFilter === tab.key
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Min Score Segmented Pill */}
            <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
              <span className="px-2 text-[11px] font-medium text-muted-foreground">
                Score
              </span>
              {SCORE_FILTERS.map((sf) => (
                <button
                  key={sf.key || "any"}
                  onClick={() => setMinScore(sf.key)}
                  className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] font-medium transition-all ${
                    minScore === sf.key
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {sf.label}
                </button>
              ))}
            </div>

            {/* Sort Segmented Toggle */}
            <div className="flex items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
              <ArrowDownWideNarrow className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" />
              <button
                onClick={() => setSortBy("created_at")}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all ${
                  sortBy === "created_at"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Newest
              </button>
              <button
                onClick={() => setSortBy("match_score")}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition-all ${
                  sortBy === "match_score"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Top Score
              </button>
            </div>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by role title, company, location, or URL..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>
      </Card>

      {/* Full-Width Job Table */}
      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="No jobs match your filters"
          description="Paste a batch of up to 50 job URLs from Jobright, BuiltIn, or startup portals to start OpenBot evaluation."
          action={
            <Button size="sm" onClick={() => setImportOpen(true)}>
              <Plus className="h-4 w-4" />
              Import Batch URLs
            </Button>
          }
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all visible jobs"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 cursor-pointer accent-primary"
                  />
                </th>
                <th className="px-4 py-3">Role &amp; Company</th>
                <th className="px-4 py-3">Portal</th>
                <th className="px-4 py-3">AI Score</th>
                <th className="px-4 py-3">Status</th>
                <th className="w-12 px-4 py-3 text-right">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {jobs.map((job) => (
                <tr
                  key={job.id}
                  onClick={() => setActiveJob(job)}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                >
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(job.id)}
                      onChange={() => toggleSelect(job.id)}
                      className="h-4 w-4 cursor-pointer accent-primary"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">
                      {job.title || "Pending JD Extraction"}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{job.company_name || "Awaiting OpenBot"}</span>
                      {job.location && <span>· {job.location}</span>}
                      {job.salary_range && (
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          · {job.salary_range}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge>{job.source_portal || "manual"}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <ScoreBar score={job.match_score} />
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        job.status === "qualified" ||
                        job.status === "selected" ||
                        job.status === "applied"
                          ? "success"
                          : job.status === "filtered_out"
                          ? "warning"
                          : "info"
                      }
                    >
                      {job.status}
                    </Badge>
                  </td>
                  <td
                    className="px-4 py-3 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleDeleteJob(job.id)}
                      aria-label="Delete job"
                      className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Sticky Bulk Action Bar (Queue OR Bulk Delete) */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-primary/40 bg-card px-4 py-2.5 shadow-2xl">
          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
            {selectedIds.size} selected
          </span>
          <Button size="sm" onClick={handleQueueBatch}>
            Queue for Applications
          </Button>
          <Button size="sm" variant="danger" onClick={handleDeleteBatch}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete Selected
          </Button>
          <button
            onClick={() => setSelectedIds(new Set())}
            aria-label="Clear selection"
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Batch Import Slide-Over Drawer */}
      <Drawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Batch Import Job URLs"
        subtitle="Tracking params (utm_*, ref, gh_src) are stripped and duplicate links are removed automatically."
      >
        <form onSubmit={handleImport} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Source Portal Tag</span>
            <select
              value={sourcePortal}
              onChange={(e) => setSourcePortal(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
            >
              <option value="jobright">Jobright / Jobwrite</option>
              <option value="builtin">BuiltIn</option>
              <option value="startups">Startups &amp; Others</option>
              <option value="linkedin">LinkedIn</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Job Posting URLs (one per line, up to 50)</span>
            <textarea
              rows={10}
              value={rawUrls}
              onChange={(e) => setRawUrls(e.target.value)}
              placeholder={"https://boards.greenhouse.io/company/jobs/12345\nhttps://builtin.com/job/..."}
              className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </label>
          <Button type="submit" disabled={importing} className="w-full">
            {importing ? "Deduplicating & Queueing..." : "Import & Queue for OpenBot"}
          </Button>
        </form>

        {lastImport && (
          <div className="mt-5 space-y-2 rounded-xl border border-border bg-muted/40 p-4 text-xs">
            <p className="font-semibold text-foreground">Last Import Result</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="success">Imported: {lastImport.imported_count}</Badge>
              <Badge variant="warning">Duplicates Removed: {lastImport.duplicate_count}</Badge>
              <Badge>Invalid: {lastImport.invalid_count}</Badge>
            </div>
          </div>
        )}
      </Drawer>

      {/* Job Detail & AI Evaluation Drawer */}
      <Drawer
        open={Boolean(activeJob)}
        onClose={() => setActiveJob(null)}
        title={activeJob?.title || "Pending JD Extraction"}
        subtitle={`${activeJob?.company_name || "Unknown Company"}${activeJob?.location ? ` · ${activeJob.location}` : ""}`}
        footer={
          activeJob && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a
                href={activeJob.canonical_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                Open Posting <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => handleDeleteJob(activeJob.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleOverrideStatus(activeJob.id, "filtered_out")}
                >
                  Filter Out
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleOverrideStatus(activeJob.id, "qualified")}
                >
                  Mark Qualified
                </Button>
              </div>
            </div>
          )
        }
      >
        {activeJob && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">{activeJob.status}</Badge>
              <Badge>{activeJob.source_portal || "manual"}</Badge>
              {activeJob.salary_range && (
                <Badge variant="success">{activeJob.salary_range}</Badge>
              )}
            </div>

            {activeJob.evaluation_json?.summary ? (
              <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    OpenBot AI Evaluation
                  </span>
                  <ScoreBar score={activeJob.match_score} />
                </div>
                <p className="text-sm text-foreground">{activeJob.evaluation_json.summary}</p>
                {activeJob.evaluation_json.strengths &&
                  activeJob.evaluation_json.strengths.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        Strengths
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {activeJob.evaluation_json.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                {activeJob.evaluation_json.gaps &&
                  activeJob.evaluation_json.gaps.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Gaps &amp; Risks
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                        {activeJob.evaluation_json.gaps.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Waiting for OpenBot to extract JD and run AI evaluation.
              </p>
            )}

            {activeJob.jd_text && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Extracted Job Description
                </h4>
                <div className="whitespace-pre-wrap rounded-xl border border-border bg-background p-4 text-xs leading-relaxed text-muted-foreground">
                  {activeJob.jd_text}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
