"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Briefcase,
  Cpu,
  LayoutDashboard,
  Mail,
  Moon,
  RefreshCw,
  Search,
  Send,
  Sun,
  Users,
} from "lucide-react";
import { useApp } from "@/components/providers/AppProviders";
import { api } from "@/lib/api";

interface CommandAction {
  id: string;
  label: string;
  group: "Navigate" | "Actions";
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const { commandOpen, setCommandOpen, theme, toggleTheme, toast } = useApp();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!commandOpen) setQuery("");
  }, [commandOpen]);

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commandOpen, setCommandOpen]);

  const actions = useMemo<CommandAction[]>(
    () => [
      {
        id: "nav-overview",
        label: "Go to Overview",
        group: "Navigate",
        icon: <LayoutDashboard className="h-4 w-4" />,
        run: () => router.push("/"),
      },
      {
        id: "nav-jobs",
        label: "Go to Job Board & Batch Import",
        group: "Navigate",
        icon: <Briefcase className="h-4 w-4" />,
        run: () => router.push("/jobs"),
      },
      {
        id: "nav-apps",
        label: "Go to Applications Pipeline",
        group: "Navigate",
        icon: <Send className="h-4 w-4" />,
        run: () => router.push("/applications"),
      },
      {
        id: "nav-outreach",
        label: "Go to Dripify-Style Outreach",
        group: "Navigate",
        icon: <Users className="h-4 w-4" />,
        run: () => router.push("/outreach"),
      },
      {
        id: "nav-kb",
        label: "Go to Knowledge Base & Unknown Questions",
        group: "Navigate",
        icon: <BookOpen className="h-4 w-4" />,
        run: () => router.push("/knowledge-base"),
      },
      {
        id: "nav-tasks",
        label: "Go to Agent Tasks & Recovery",
        group: "Navigate",
        icon: <Cpu className="h-4 w-4" />,
        run: () => router.push("/agent-tasks"),
      },
      {
        id: "act-sync",
        label: "Sync Email Inbox via OpenBot",
        group: "Actions",
        icon: <Mail className="h-4 w-4" />,
        run: async () => {
          await api.triggerInboxSync();
          toast("Inbox sync queued", { description: "OpenBot Email Management will scan for replies & interviews." });
        },
      },
      {
        id: "act-reclaim",
        label: "Reclaim Expired OpenBot Task Leases",
        group: "Actions",
        icon: <RefreshCw className="h-4 w-4" />,
        run: async () => {
          const res = await api.reclaimExpiredTasks();
          toast(`Reclaimed ${res.reclaimed} expired lease(s)`, { type: "info" });
        },
      },
      {
        id: "act-theme",
        label: theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
        group: "Actions",
        icon: theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        run: () => toggleTheme(),
      },
    ],
    [router, theme, toggleTheme, toast]
  );

  const filtered = actions.filter((a) =>
    a.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  if (!commandOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        onClick={() => setCommandOpen(false)}
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or jump to a page..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              No matching commands.
            </p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setCommandOpen(false);
                  item.run();
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted"
              >
                <span className="flex items-center gap-2.5">
                  <span className="text-muted-foreground">{item.icon}</span>
                  {item.label}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
