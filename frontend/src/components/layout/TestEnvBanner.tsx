"use client";

import React, { useState } from "react";
import { FlaskConical, RotateCcw } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/primitives";

export function TestEnvBanner() {
  const { env, setEnv, bumpEnvKey, toast } = useApp();
  const [resetting, setResetting] = useState(false);

  if (env !== "test") return null;

  const handleReset = async () => {
    setResetting(true);
    try {
      const res = await api.resetTestDb();
      bumpEnvKey();
      toast("Test database reset & re-seeded", {
        type: "success",
        description: `Loaded ${res.jobs} jobs, ${res.applications} applications, ${res.contacts} contacts, and ${res.events} signals.`,
      });
    } catch (err) {
      toast("Failed to reset Test DB", {
        type: "error",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-6 py-2 text-xs text-amber-800 dark:text-amber-200">
      <div className="flex items-center gap-2 font-medium">
        <FlaskConical className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          <strong>TEST ENVIRONMENT</strong> — Isolated sandbox database (
          <code className="rounded bg-amber-500/20 px-1 py-0.5 font-mono">
            jobsearch_os_test
          </code>
          ). OpenBot will not submit real applications or send real outreach.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={resetting} onClick={handleReset}>
          <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
          {resetting ? "Resetting..." : "Reset & Reseed Test DB"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEnv("prod")}>
          Switch to Prod
        </Button>
      </div>
    </div>
  );
}
