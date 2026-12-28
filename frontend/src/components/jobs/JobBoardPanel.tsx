"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowUpDown,
  Briefcase,
  Check,
  CheckSquare,
  ChevronDown,
  ExternalLink,
  Filter,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api, JobImportResult, JobItem, PipelineSettings } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const STATUS_OPTIONS = [
  { key: "", label: "All Statuses" },
  { key: "imported", label: "Imported" },
  { key: "processing", label: "Evaluating" },
  { key: "qualified", label: "Qualified" },
  { key: "selected", label: "Selected / In Progress" },
  { key: "applied", label: "Applied" },
  { key: "assessment", label: "Assessment" },
  { key: "interview", label: "Interview" },
  { key: "offer", label: "Offer Letter" },
  { key: "rejected", label: "Rejected" },
  { key: "filtered_out", label: "Filtered Out" },
];

const SCORE_OPTIONS = [
  { key: "", label: "Any Score" },
  { key: "60", label: "60%+" },
  { key: "70", label: "70%+" },
  { key: "80", label: "80%+" },
  { key: "90", label: "90%+" },
];

const PORTAL_OPTIONS = [
  { key: "", label: "All Portals" },
  { key: "jobright", label: "Jobright" },
  { key: "greenhouse", label: "Greenhouse" },
  { key: "builtin", label: "BuiltIn" },
  { key: "startups", label: "Startups" },
  { key: "linkedin", label: "LinkedIn" },
];

const SORT_OPTIONS: { key: "created_at" | "match_score"; label: string }[] = [
  { key: "created_at", label: "Newest First" },
  { key: "match_score", label: "Highest Qualified %" },
];

function getStatusBadge(status: string): {
  label: string;
  variant: "default" | "success" | "warning" | "danger" | "info";
} {
  switch (status) {
    case "offer":
      return { label: "Offer Letter", variant: "success" };
    case "interview":
      return { label: "Interview", variant: "success" };
    case "assessment":
      return { label: "Assessment", variant: "warning" };
    case "applied":
    case "submitted":
      return { label: "Applied", variant: "success" };
    case "qualified":
      return { label: "Qualified", variant: "success" };
    case "selected":
      return { label: "In Progress", variant: "info" };
    case "rejected":
    case "filtered_out":
      return { label: status === "rejected" ? "Rejected" : "Filtered Out", variant: "danger" };
    case "processing":
      return { label: "Evaluating", variant: "warning" };
    default:
      return { label: status, variant: "default" };
  }
}

export function JobBoardPanel({
  onSwitchToApplications,
}: {
  onSwitchToApplications?: () => void;
}) {
  const { toast } = useApp();
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pipelineSettings, setPipelineSettings] = useState<PipelineSettings>({
    auto_apply_without_approval: false,
    min_qualified_percent: 70,
  });

  // View mode (default: 4-col cards, remembered in localStorage)
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("jobsearch_jobs_view");
      if (saved === "cards" || saved === "list") setViewMode(saved);
    }
  }, []);
  const setAndPersistView = (mode: "cards" | "list") => {
    setViewMode(mode);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("jobsearch_jobs_view", mode);
    }
  };

  // Batch import drawer
  const [importOpen, setImportOpen] = useState(false);
  const [rawUrls, setRawUrls] = useState("");
  const [sourcePortal, setSourcePortal] = useState("jobright");
  const [importing, setImporting] = useState(false);
  const [lastImport, setLastImport] = useState<JobImportResult | null>(null);

  // Selection & Detail Drawer
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeJob, setActiveJob] = useState<JobItem | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [overviewScope, setOverviewScope] = useState<"all" | "today">("all");

  // Filters & Sort
  const [statusFilter, setStatusFilter] = useState("");
  const [portalFilter, setPortalFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [minScore, setMinScore] = useState("");
  const [sortBy, setSortBy] = useState<"created_at" | "match_score">("created_at");

  // Dropdown popovers
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("import") === "1") setImportOpen(true);
    }
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
        setSortMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const [data, cfg] = await Promise.all([
        api.listJobs({
          status: statusFilter || undefined,
          source_portal: portalFilter || undefined,
          search: searchQuery.trim() || undefined,
          min_score: minScore ? Number(minScore) : undefined,
          sort_by: sortBy,
        }),
        api.getPipelineSettings(),
      ]);
      setJobs(data);
      setPipelineSettings(cfg);
      setActiveJob((prev) => (prev ? data.find((j) => j.id === prev.id) || prev : null));
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  }, [statusFilter, portalFilter, searchQuery, minScore, sortBy]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleSaveThreshold = async (nextThreshold: number) => {
    const clamped = Math.max(0, Math.min(100, nextThreshold));
    const updated = await api.updatePipelineSettings({
      ...pipelineSettings,
      min_qualified_percent: clamped,
    });
    setPipelineSettings(updated);
    toast(`Qualified % threshold updated to ${clamped}%`);
  };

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

  const archivedJobs = jobs.filter((j) => (j.effective_status || j.status) === "filtered_out");
  const activeJobs = jobs.filter((j) => (j.effective_status || j.status) !== "filtered_out");
  const displayedJobs =
    statusFilter === "filtered_out"
      ? jobs
      : showArchived
      ? archivedJobs
      : activeJobs;

  const toggleSelectAll = () => {
    if (selectedIds.size === displayedJobs.length && displayedJobs.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedJobs.map((j) => j.id)));
    }
  };

  const [selectionApplying, setSelectionApplying] = useState(false);

  const handleApplyQualified = async () => {
    setSelectionApplying(true);
    try {
      const res = await api.applyQualified();
      toast(`Queued ${res.queued_applications} qualified job(s)`, {
        description: `Threshold: ${res.threshold}% · Archived ${res.archived_count} below threshold.`,
      });
      setSelectedIds(new Set());
      await loadJobs();
      if (res.queued_applications > 0) {
        onSwitchToApplications?.();
      }
    } catch {
      toast("Failed to apply qualified jobs", { type: "error" });
    } finally {
      setSelectionApplying(false);
    }
  };

  const handleQueueApply = async () => {
    if (selectedIds.size === 0) return;
    try {
      const res = await api.selectBatch(Array.from(selectedIds));
      toast(`Queued ${res.queued_applications} job(s) for OpenBot`, {
        description: "Resume tailoring and form prep tasks are now in the queue.",
      });
      setSelectedIds(new Set());
      await loadJobs();
      onSwitchToApplications?.();
    } catch {
      toast("Failed to queue batch applications", { type: "error" });
    }
  };

  const handleDeleteBatch = async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    try {
      const res = await api.deleteJobsBatch(Array.from(selectedIds));
      toast(`Deleted ${res.deleted_count} job(s)`, { type: "warning" });
      if (activeJob && selectedIds.has(activeJob.id)) setActiveJob(null);
      setSelectedIds(new Set());
      await loadJobs();
    } catch {
      toast(`Failed to delete ${count} job(s)`, { type: "error" });
    }
  };

  const handleDeleteSingle = async (job: JobItem) => {
    try {
      await api.deleteJob(job.id);
      toast(`Deleted "${job.title || job.canonical_url}"`, { type: "warning" });
      setActiveJob(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(job.id);
        return next;
      });
      await loadJobs();
    } catch {
      toast("Failed to delete job", { type: "error" });
    }
  };

  const activeFilterCount =
    (statusFilter ? 1 : 0) + (portalFilter ? 1 : 0) + (minScore ? 1 : 0);

  const renderQualifiedPill = (score: number | null) => {
    if (score === null) {
      return <span className="font-mono text-xs text-muted-foreground">—</span>;
    }
    const qualifies = score >= pipelineSettings.min_qualified_percent;
    return (
      <span
        className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${
          qualifies
            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            : score >= 50
            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
            : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
        }`}
      >
        {score}%
      </span>
    );
  };

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const scopedJobsForStats =
    overviewScope === "today"
      ? jobs.filter((j) => new Date(j.created_at) >= todayStart)
      : jobs;
  const totalTrackedCount = scopedJobsForStats.length;
  const queuedApplicationsCount = scopedJobsForStats.filter(
    (j) =>
      j.application_status !== null &&
      ["queued", "preparing_docs", "filling_form", "submitting"].includes(
        j.application_status || ""
      )
  ).length;
  const needsYouCount = scopedJobsForStats.filter(
    (j) =>
      j.application_status !== null &&
      ["needs_answers", "blocked", "awaiting_approval"].includes(
        j.application_status || ""
      )
  ).length;
  const assessmentInterviewCount = scopedJobsForStats.filter(
    (j) =>
      j.application_status !== null &&
      ["assessment", "interview"].includes(j.application_status || "")
  ).length;

  return (
    <div className="space-y-4">
      {/* Compact Overview Strip with All Time | Today toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Total Tracked
            </p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {totalTrackedCount}
            </p>
          </div>
          <div className="h-9 w-px bg-border" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Queued
            </p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-primary">
              {queuedApplicationsCount}
            </p>
          </div>
          <div className="h-9 w-px bg-border" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Needs You
            </p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-amber-500">
              {needsYouCount}
            </p>
          </div>
          <div className="h-9 w-px bg-border" />
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Assessments / Interviews
            </p>
            <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-emerald-500">
              {assessmentInterviewCount}
            </p>
          </div>
        </div>

        <div className="flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setOverviewScope("all")}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              overviewScope === "all"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            All Time
          </button>
          <button
            type="button"
            onClick={() => setOverviewScope("today")}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              overviewScope === "today"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Today
          </button>
        </div>
      </div>

      {/* Single Clean Toolbar: Search on left | Apply Qualified, Filter, Sort, Cards|List, Import URLs on right */}
      <div ref={toolbarRef} className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search job title, company, or location..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-8 pr-3 text-xs text-foreground focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={selectionApplying}
            onClick={handleApplyQualified}
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
            {selectionApplying ? "Queueing..." : "Apply Qualified"}
          </Button>

          {/* Filter Dropdown */}
          <div className="relative">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setFilterMenuOpen((o) => !o);
                setSortMenuOpen(false);
              }}
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
              {activeFilterCount > 0 && (
                <Badge variant="info" className="ml-1 px-1.5 py-0 text-[10px]">
                  {activeFilterCount}
                </Badge>
              )}
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>

            {filterMenuOpen && (
              <div className="absolute right-0 z-30 mt-2 w-72 space-y-4 rounded-xl border border-border bg-card p-4 shadow-xl">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Pipeline Status
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.key || "all"} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Source Portal
                  </label>
                  <select
                    value={portalFilter}
                    onChange={(e) => setPortalFilter(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  >
                    {PORTAL_OPTIONS.map((o) => (
                      <option key={o.key || "all"} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Minimum Match Filter
                  </label>
                  <select
                    value={minScore}
                    onChange={(e) => setMinScore(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  >
                    {SCORE_OPTIONS.map((o) => (
                      <option key={o.key || "any"} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 border-t border-border pt-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                      Min Qualified % Threshold
                    </span>
                    <span className="font-mono font-semibold text-primary">
                      {pipelineSettings.min_qualified_percent}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={pipelineSettings.min_qualified_percent}
                    onChange={(e) =>
                      setPipelineSettings((p) => ({
                        ...p,
                        min_qualified_percent: Number(e.target.value),
                      }))
                    }
                    onMouseUp={(e) =>
                      handleSaveThreshold(Number((e.target as HTMLInputElement).value))
                    }
                    onTouchEnd={(e) =>
                      handleSaveThreshold(Number((e.target as HTMLInputElement).value))
                    }
                    className="w-full accent-primary"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setStatusFilter("");
                      setPortalFilter("");
                      setMinScore("");
                    }}
                  >
                    Clear
                  </Button>
                  <Button size="sm" onClick={() => setFilterMenuOpen(false)}>
                    Done
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSortMenuOpen((o) => !o);
                setFilterMenuOpen(false);
              }}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {SORT_OPTIONS.find((s) => s.key === sortBy)?.label}
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            {sortMenuOpen && (
              <div className="absolute right-0 z-30 mt-2 w-48 rounded-xl border border-border bg-card p-1.5 shadow-xl">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setSortBy(opt.key);
                      setSortMenuOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-xs text-foreground hover:bg-muted"
                  >
                    <span>{opt.label}</span>
                    {sortBy === opt.key && <Check className="h-3.5 w-3.5 text-primary" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
            <button
              type="button"
              onClick={() => setAndPersistView("cards")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "cards"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setAndPersistView("list")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>

          <Button size="sm" onClick={() => setImportOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Import URLs
          </Button>
        </div>
      </div>

      {/* Contextual Batch Action Bar (appears only when jobs are selected) */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <CheckSquare className="h-4 w-4 text-primary" />
            <span>{selectedIds.size} job(s) selected</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
            <Button size="sm" variant="danger" onClick={handleDeleteBatch}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected ({selectedIds.size})
            </Button>
            <Button size="sm" onClick={handleQueueApply}>
              <Sparkles className="h-3.5 w-3.5" />
              Apply Selected ({selectedIds.size})
            </Button>
          </div>
        </div>
      )}

      {/* Jobs Display: 4-Column Cards (default) or List */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full rounded-xl" />
          ))}
        </div>
      ) : displayedJobs.length === 0 ? (
        <EmptyState
          icon={showArchived ? <Archive className="h-5 w-5" /> : <Briefcase className="h-5 w-5" />}
          title={showArchived ? "No archived jobs" : "No jobs found"}
          description={
            showArchived
              ? "Jobs below your Min Qualified % threshold archived by Apply Qualified will appear here."
              : "Import batch URLs or adjust your filters to see matching opportunities."
          }
          action={
            showArchived ? (
              <Button size="sm" variant="secondary" onClick={() => setShowArchived(false)}>
                Back to Job Board
              </Button>
            ) : (
              <Button size="sm" onClick={() => setImportOpen(true)}>
                <Plus className="h-3.5 w-3.5" /> Import Job URLs
              </Button>
            )
          }
        />
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {displayedJobs.map((job) => {
            const checked = selectedIds.has(job.id);
            const effStatus = job.effective_status || job.status;
            const badge = getStatusBadge(effStatus);
            return (
              <div
                key={job.id}
                onClick={() => setActiveJob(job)}
                className={`group flex cursor-pointer flex-col justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm transition-all hover:border-primary/50 ${
                  checked ? "border-primary ring-2 ring-primary/20" : "border-border"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-0.5"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(job.id)}
                        aria-label={`Select ${job.title || "job"}`}
                        className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
                      />
                    </div>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </div>

                  <div>
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground group-hover:text-primary">
                      {job.title || "Pending JD Extraction"}
                    </h3>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {job.company_name || "Extracting company..."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    {job.location && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {job.location}
                      </span>
                    )}
                    {job.source_portal && (
                      <Badge className="px-1.5 py-0 text-[10px]">{job.source_portal}</Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px]">
                  <span className="truncate font-mono text-muted-foreground">
                    {job.salary_range || "Salary N/A"}
                  </span>
                  {renderQualifiedPill(job.match_score)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={displayedJobs.length > 0 && selectedIds.size === displayedJobs.length}
                    onChange={toggleSelectAll}
                    aria-label="Select all jobs"
                    className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
                  />
                </th>
                <th className="px-4 py-3">Role &amp; Company</th>
                <th className="px-4 py-3">Salary</th>
                <th className="px-4 py-3">Portal</th>
                <th className="px-4 py-3">Qualified %</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {displayedJobs.map((job) => {
                const checked = selectedIds.has(job.id);
                const effStatus = job.effective_status || job.status;
                const badge = getStatusBadge(effStatus);
                return (
                  <tr
                    key={job.id}
                    onClick={() => setActiveJob(job)}
                    className={`cursor-pointer transition-colors hover:bg-muted/40 ${
                      checked ? "bg-primary/5" : ""
                    }`}
                  >
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(job.id)}
                        aria-label={`Select ${job.title || "job"}`}
                        className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {job.title || "Pending JD Extraction"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {job.company_name || job.canonical_url}
                        {job.location ? ` · ${job.location}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {job.salary_range || "Salary N/A"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge>{job.source_portal || "other"}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      {renderQualifiedPill(job.match_score)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* Bottom footer bar with count, threshold, and Archive toggle */}
      {!loading && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Showing{" "}
              <span className="font-mono font-medium text-foreground">
                {displayedJobs.length}
              </span>{" "}
              {showArchived ? "archived" : "active"} job(s)
            </span>
            <span>·</span>
            <span>
              Min qualified threshold:{" "}
              <span className="font-mono font-medium text-foreground">
                {pipelineSettings.min_qualified_percent}%
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedIds(new Set());
              setShowArchived((v) => !v);
            }}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showArchived
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-muted/50 text-muted-foreground hover:text-foreground"
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? "Back to Job Board" : `Archived (${archivedJobs.length})`}
          </button>
        </div>
      )}

      {/* Batch Import Drawer */}
      <Drawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Batch Import Job URLs"
        subtitle="Paste one URL per line. Backend deduplicates automatically and queues OpenBot extraction."
      >
        <form onSubmit={handleImport} className="space-y-4">
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>Default Source Portal</span>
            <select
              value={sourcePortal}
              onChange={(e) => setSourcePortal(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="jobright">Jobright</option>
              <option value="greenhouse">Greenhouse</option>
              <option value="builtin">BuiltIn</option>
              <option value="startups">Startups</option>
              <option value="linkedin">LinkedIn</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>Job Posting URLs (one per line)</span>
            <textarea
              rows={8}
              value={rawUrls}
              onChange={(e) => setRawUrls(e.target.value)}
              placeholder={"https://boards.greenhouse.io/...\nhttps://www.linkedin.com/jobs/view/..."}
              className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground"
            />
          </label>
          <Button type="submit" disabled={importing} className="w-full">
            {importing ? "Importing..." : "Import & Queue Extraction"}
          </Button>
          {lastImport && (
            <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              Imported <strong className="text-foreground">{lastImport.imported_count}</strong> new,{" "}
              <strong className="text-foreground">{lastImport.duplicate_count}</strong> duplicate(s),{" "}
              <strong className="text-foreground">{lastImport.invalid_count}</strong> invalid.
            </div>
          )}
        </form>
      </Drawer>

      {/* Job Detail Drawer */}
      <Drawer
        open={Boolean(activeJob)}
        onClose={() => setActiveJob(null)}
        title={activeJob?.title || "Job Details"}
        subtitle={`${activeJob?.company_name || "Extracting..."}${activeJob?.location ? ` · ${activeJob.location}` : ""}`}
        footer={
          activeJob ? (
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="danger"
                onClick={() => handleDeleteSingle(activeJob)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Job
              </Button>
              <div className="flex items-center gap-2">
                <a
                  href={activeJob.canonical_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Posting
                </a>
                {!activeJob.application_id && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await api.selectBatch([activeJob.id]);
                      toast("Queued job for application prep");
                      setActiveJob(null);
                      await loadJobs();
                      onSwitchToApplications?.();
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Queue Apply
                  </Button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {activeJob && (() => {
          const eff = activeJob.effective_status || activeJob.status;
          const badge = getStatusBadge(eff);
          return (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={badge.variant}>{badge.label}</Badge>
                <Badge variant={activeJob.twenty_crm_id ? "success" : "default"}>
                  {activeJob.twenty_crm_id ? "CRM ✓" : "CRM Pending"}
                </Badge>
                {activeJob.source_portal && <Badge>{activeJob.source_portal}</Badge>}
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Qualified %:</span>
                  {renderQualifiedPill(activeJob.match_score)}
                </div>
                {activeJob.salary_range && <Badge>{activeJob.salary_range}</Badge>}
              </div>

              {activeJob.evaluation_json?.summary && (
                <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5">
                  <h4 className="font-semibold text-foreground">AI Match Summary</h4>
                  <p className="leading-relaxed text-muted-foreground">
                    {activeJob.evaluation_json.summary}
                  </p>
                  {activeJob.evaluation_json.strengths &&
                    activeJob.evaluation_json.strengths.length > 0 && (
                      <div className="pt-1">
                        <span className="font-semibold text-emerald-500">Strengths: </span>
                        <span className="text-muted-foreground">
                          {activeJob.evaluation_json.strengths.join(" · ")}
                        </span>
                      </div>
                    )}
                  {activeJob.evaluation_json.gaps && activeJob.evaluation_json.gaps.length > 0 && (
                    <div>
                      <span className="font-semibold text-amber-500">Gaps: </span>
                      <span className="text-muted-foreground">
                        {activeJob.evaluation_json.gaps.join(" · ")}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {activeJob.jd_text && (
                <div className="space-y-2">
                  <h4 className="font-semibold uppercase tracking-wider text-muted-foreground">
                    Job Description
                  </h4>
                  <div className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-3.5 leading-relaxed text-muted-foreground">
                    {activeJob.jd_text}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Drawer>
    </div>
  );
}
