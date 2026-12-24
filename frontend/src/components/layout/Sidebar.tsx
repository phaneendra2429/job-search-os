"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Cpu,
  LayoutDashboard,
  Send,
  Users,
} from "lucide-react";
import { api, DashboardOverview } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { cn } from "@/components/ui/primitives";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard, badgeKey: null },
  {
    href: "/jobs",
    label: "Jobs & Applications",
    icon: Briefcase,
    badgeKey: "awaiting_approval" as const,
    badgeTone: "amber",
  },
  { href: "/outreach", label: "Outreach", icon: Users, badgeKey: null },
  {
    href: "/knowledge-base",
    label: "Knowledge Base",
    icon: BookOpen,
    badgeKey: "pending_questions" as const,
    badgeTone: "amber",
  },
  {
    href: "/agent-tasks",
    label: "Agent Tasks",
    icon: Cpu,
    badgeKey: "failed_tasks" as const,
    badgeTone: "rose",
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { env, envKey } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<DashboardOverview | null>(null);

  useEffect(() => {
    let active = true;
    const probe = async () => {
      try {
        const [h, ov] = await Promise.all([api.health(), api.overview()]);
        if (active) {
          setHealthy(h.status === "ok");
          setCounts(ov);
        }
      } catch {
        if (active) setHealthy(false);
      }
    };
    probe();
    const id = setInterval(probe, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [env, envKey]);

  return (
    <aside
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-border bg-card transition-all duration-200",
        collapsed ? "w-[68px]" : "w-60"
      )}
    >
      <div className="flex h-14 items-center justify-between border-b border-border px-3.5">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Activity className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
                Job Search OS
              </h1>
              <p className="truncate text-[11px] text-muted-foreground">
                Local-First · OpenBot
              </p>
            </div>
          )}
        </Link>
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-2.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : item.href === "/jobs"
              ? pathname.startsWith("/jobs") || pathname.startsWith("/applications")
              : pathname.startsWith(item.href);
          const badgeVal = item.badgeKey && counts ? counts[item.badgeKey] : 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/12 text-primary"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-2.5 overflow-hidden">
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && badgeVal > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                    item.badgeTone === "rose"
                      ? "bg-rose-500/20 text-rose-500"
                      : "bg-amber-500/20 text-amber-500"
                  )}
                >
                  {badgeVal}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-3">
        <div
          className={cn(
            "flex items-center rounded-lg bg-muted/60 px-2.5 py-2 text-xs",
            collapsed ? "justify-center" : "justify-between"
          )}
          title="FastAPI Backend Status"
        >
          {!collapsed && <span className="text-muted-foreground">FastAPI</span>}
          <span className="flex items-center gap-1.5 font-medium">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                healthy === null
                  ? "bg-slate-400"
                  : healthy
                  ? "bg-emerald-500"
                  : "bg-rose-500"
              )}
            />
            {!collapsed && (healthy === null ? "Checking" : healthy ? "Online" : "Offline")}
          </span>
        </div>
      </div>
    </aside>
  );
}
