"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Briefcase, Send } from "lucide-react";
import { Skeleton } from "@/components/ui/primitives";
import { JobBoardPanel } from "@/components/jobs/JobBoardPanel";
import { ApplicationsPanel } from "@/components/jobs/ApplicationsPanel";

type JobsTab = "board" | "applications";

function JobsHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as JobsTab | null;
  const activeTab: JobsTab = rawTab === "applications" ? "applications" : "board";

  const setTab = (tab: JobsTab) => {
    router.replace(`/jobs?tab=${tab}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Jobs &amp; Applications
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Import and score opportunities, toggle between cards and list views, and track every stage through Offer Letter.
        </p>
      </div>

      {/* Inner Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setTab("board")}
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
            activeTab === "board"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <Briefcase className="h-3.5 w-3.5" />
          Job Board
        </button>
        <button
          type="button"
          onClick={() => setTab("applications")}
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
            activeTab === "applications"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <Send className="h-3.5 w-3.5" />
          Applications
        </button>
      </div>

      {activeTab === "board" ? (
        <JobBoardPanel onSwitchToApplications={() => setTab("applications")} />
      ) : (
        <ApplicationsPanel onSwitchToBoard={() => setTab("board")} />
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <JobsHubContent />
    </Suspense>
  );
}
