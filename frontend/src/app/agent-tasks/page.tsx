"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Cpu, Database, RefreshCw, RotateCcw, Unlock } from "lucide-react";
import { api, AgentTask } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const TASK_TABS = [
  { key: "", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "running", label: "Running" },
  { key: "waiting_user", label: "Waiting on You" },
  { key: "failed", label: "Failed" },
  { key: "completed", label: "Completed" },
];

export default function AgentTasksPage() {
  const { toast } = useApp();
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [crmStatus, setCrmStatus] = useState<{
    companies: { total: number; synced: number; unsynced: number };
    jobs: { total: number; synced: number; unsynced: number };
    applications: { total: number; synced: number; unsynced: number };
    contacts: { total: number; synced: number; unsynced: number };
    pending_tasks: number;
    failed_tasks: number;
  } | null>(null);
  const [syncingCrm, setSyncingCrm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [activeTask, setActiveTask] = useState<AgentTask | null>(null);

  const load = useCallback(async () => {
    try {
      const [data, crm] = await Promise.all([
        api.listTasks(statusFilter || undefined),
        api.getCRMStatus().catch(() => null),
      ]);
      setTasks(data);
      if (crm) setCrmStatus(crm);
      setActiveTask((prev) => (prev ? data.find((t) => t.id === prev.id) || prev : null));
    } catch {
      // backend offline
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const handleSyncAllCrm = async () => {
    setSyncingCrm(true);
    try {
      const res = await api.syncAllToCRM();
      toast(`Queued ${res.queued} record(s) for Twenty CRM sync`, {
        description: `Companies: ${res.companies} · Jobs: ${res.jobs} · Apps: ${res.applications} · Contacts: ${res.contacts}`,
      });
      await load();
    } finally {
      setSyncingCrm(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
  }, [load]);

  const handleRetry = async (id: string) => {
    await api.retryTask(id);
    toast("Task re-queued for OpenBot");
    await load();
  };

  const handleUnlockStuck = async () => {
    const res = await api.reclaimExpiredTasks();
    toast(`Unlocked ${res.reclaimed} stuck task(s)`, {
      type: "info",
      description: "Any task whose 5-minute worker lock timed out has been returned to Pending.",
    });
    await load();
  };

  const handleRetryAllFailed = async () => {
    const res = await api.retryAllFailedTasks();
    toast(`Re-queued ${res.retried} failed task(s)`);
    await load();
  };

  const badgeVariant = (status: string) => {
    if (status === "completed") return "success";
    if (status === "waiting_user") return "warning";
    if (status === "failed" || status === "dead_letter") return "danger";
    return "info";
  };

  const formatStatusLabel = (status: string) => {
    if (status === "dead_letter") return "Failed (Max Retries)";
    if (status === "waiting_user") return "Waiting on You";
    return status;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Agent Tasks &amp; Recovery
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Live queue of work polled by OpenBot, with one-click recovery for stuck or failed tasks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={handleUnlockStuck}
            title="Resets tasks stuck in Running if OpenBot crashed or your PC went to sleep mid-task"
          >
            <Unlock className="h-3.5 w-3.5" />
            Unlock Stuck Tasks
          </Button>
          <Button size="sm" variant="secondary" onClick={handleRetryAllFailed}>
            <RotateCcw className="h-3.5 w-3.5" />
            Retry All Failed
          </Button>
        </div>
      </div>

      {/* Compact Twenty CRM Sync Status Card */}
      {crmStatus && (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Twenty CRM Sync Status
              </h3>
              <div className="mt-1 flex flex-wrap gap-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                <span>
                  Companies:{" "}
                  <strong className="text-foreground">
                    {crmStatus.companies.synced}/{crmStatus.companies.total}
                  </strong>
                </span>
                <span>
                  Jobs:{" "}
                  <strong className="text-foreground">
                    {crmStatus.jobs.synced}/{crmStatus.jobs.total}
                  </strong>
                </span>
                <span>
                  Contacts:{" "}
                  <strong className="text-foreground">
                    {crmStatus.contacts.synced}/{crmStatus.contacts.total}
                  </strong>
                </span>
                <span>
                  Pending:{" "}
                  <strong className="text-amber-500">{crmStatus.pending_tasks}</strong>
                </span>
                {crmStatus.failed_tasks > 0 && (
                  <span>
                    Failed:{" "}
                    <strong className="text-rose-500">{crmStatus.failed_tasks}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={syncingCrm}
            onClick={handleSyncAllCrm}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {syncingCrm ? "Queueing..." : "Sync All Missing to CRM"}
          </Button>
        </Card>
      )}

      <div className="flex flex-wrap gap-1.5">
        {TASK_TABS.map((tab) => (
          <button
            key={tab.key || "all"}
            onClick={() => setStatusFilter(tab.key)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              statusFilter === tab.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Card className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<Cpu className="h-5 w-5" />}
          title="No tasks in this view"
          description="Import job URLs, trigger contact discovery, or sync your inbox to enqueue work for OpenBot."
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Skill &amp; Task Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Worker / Attempts</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tasks.map((task) => (
                <tr
                  key={task.id}
                  onClick={() => setActiveTask(task)}
                  className="cursor-pointer transition-colors hover:bg-muted/40"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{task.skill_name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {task.task_type}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={badgeVariant(task.status)}>
                      {formatStatusLabel(task.status)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">
                    {task.claimed_by || "unclaimed"} · {task.attempts}/{task.max_attempts}
                  </td>
                  <td
                    className="px-4 py-3 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {(task.status === "failed" || task.status === "dead_letter") && (
                      <Button size="sm" variant="secondary" onClick={() => handleRetry(task.id)}>
                        Retry
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Task Payload & Result Inspector Drawer */}
      <Drawer
        open={Boolean(activeTask)}
        onClose={() => setActiveTask(null)}
        title={activeTask?.task_type || "Task Details"}
        subtitle={`Skill: ${activeTask?.skill_name || ""} · ID: ${activeTask?.id || ""}`}
      >
        {activeTask && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={badgeVariant(activeTask.status)}>
                {formatStatusLabel(activeTask.status)}
              </Badge>
              <Badge>
                Attempts: {activeTask.attempts}/{activeTask.max_attempts}
              </Badge>
              {activeTask.claimed_by && <Badge>Worker: {activeTask.claimed_by}</Badge>}
            </div>

            {activeTask.error_message && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-500">
                <p className="font-semibold">Error Message</p>
                <p className="mt-1 font-mono">{activeTask.error_message}</p>
              </div>
            )}

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Payload
              </h4>
              <pre className="max-h-60 overflow-auto rounded-xl border border-border bg-background p-3 font-mono text-xs text-muted-foreground">
                {JSON.stringify(activeTask.payload, null, 2)}
              </pre>
            </div>

            {activeTask.result && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Result
                </h4>
                <pre className="max-h-60 overflow-auto rounded-xl border border-border bg-background p-3 font-mono text-xs text-muted-foreground">
                  {JSON.stringify(activeTask.result, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
