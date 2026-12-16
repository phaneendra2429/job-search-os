"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Plus, Search, Sun } from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { Button } from "@/components/ui/primitives";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Overview",
  "/jobs": "Job Board",
  "/applications": "Applications Pipeline",
  "/outreach": "Dripify-Style Outreach",
  "/knowledge-base": "Knowledge Base",
  "/agent-tasks": "Agent Tasks & Recovery",
};

export function TopBar() {
  const pathname = usePathname();
  const { theme, toggleTheme, setCommandOpen } = useApp();
  const title = ROUTE_TITLES[pathname] || "Job Search OS";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card/80 px-6 backdrop-blur-sm">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Workspace</span>
        <span className="text-muted-foreground/50">/</span>
        <span className="font-semibold text-foreground">{title}</span>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          onClick={() => setCommandOpen(true)}
          className="hidden cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Quick command...</span>
          <kbd className="ml-2 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">
            Ctrl K
          </kbd>
        </button>

        <Link href="/jobs?import=1">
          <Button size="sm">
            <Plus className="h-3.5 w-3.5" />
            Import URLs
          </Button>
        </Link>

        <button
          onClick={toggleTheme}
          aria-label="Toggle Light/Dark theme"
          className="cursor-pointer rounded-lg border border-border bg-muted/50 p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
