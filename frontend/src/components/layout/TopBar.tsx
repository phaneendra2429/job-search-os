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
  const { theme, toggleTheme, env, setEnv, setCommandOpen } = useApp();
  const title = ROUTE_TITLES[pathname] || "Job Search OS";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card/80 px-6 backdrop-blur-sm">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Workspace</span>
        <span className="text-muted-foreground/50">/</span>
        <span className="font-semibold text-foreground">{title}</span>
      </div>

      <div className="flex items-center gap-2.5">
        {/* Prod / Test Environment Switcher Pill */}
        <div
          role="group"
          aria-label="Environment Switcher"
          className="flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-xs font-medium"
        >
          <button
            type="button"
            onClick={() => setEnv("prod")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition-all ${
              env === "prod"
                ? "bg-card text-emerald-600 shadow-sm dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                env === "prod" ? "bg-emerald-500" : "bg-muted-foreground/40"
              }`}
            />
            Prod
          </button>
          <button
            type="button"
            onClick={() => setEnv("test")}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition-all ${
              env === "test"
                ? "bg-amber-500/20 text-amber-700 shadow-sm dark:text-amber-300"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                env === "test" ? "bg-amber-500" : "bg-muted-foreground/40"
              }`}
            />
            Test
          </button>
        </div>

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
