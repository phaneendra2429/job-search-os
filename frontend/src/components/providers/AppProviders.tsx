"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from "lucide-react";
import { JobSearchEnv, setActiveEnv } from "@/lib/api";

type Theme = "dark" | "light";
type ToastType = "success" | "info" | "warning" | "error";

interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  description?: string;
}

interface AppContextValue {
  theme: Theme;
  toggleTheme: () => void;
  env: JobSearchEnv;
  setEnv: (next: JobSearchEnv) => void;
  envKey: number;
  bumpEnvKey: () => void;
  toast: (title: string, opts?: { type?: ToastType; description?: string }) => void;
  commandOpen: boolean;
  setCommandOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [env, setEnvState] = useState<JobSearchEnv>("prod");
  const [envKey, setEnvKey] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);

  const toast = useCallback(
    (title: string, opts?: { type?: ToastType; description?: string }) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [
        ...prev,
        { id, type: opts?.type || "success", title, description: opts?.description },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("jobsearch-theme") as Theme | null;
    const initialTheme = savedTheme === "light" ? "light" : "dark";
    setTheme(initialTheme);
    document.documentElement.classList.toggle("dark", initialTheme === "dark");

    const savedEnv = window.localStorage.getItem("jobsearch-env");
    if (savedEnv === "test" || savedEnv === "prod") {
      setActiveEnv(savedEnv);
      setEnvState(savedEnv);
      if (savedEnv === "test") {
        setEnvKey((k) => k + 1);
      }
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem("jobsearch-theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  }, []);

  const bumpEnvKey = useCallback(() => {
    setEnvKey((k) => k + 1);
  }, []);

  const setEnv = useCallback(
    (next: JobSearchEnv) => {
      if (next === env) return;
      window.localStorage.setItem("jobsearch-env", next);
      setActiveEnv(next);
      setEnvState(next);
      setEnvKey((k) => k + 1);
      if (next === "test") {
        toast("Switched to Test Environment", {
          type: "warning",
          description: "Using isolated sandbox database (jobsearch_os_test).",
        });
      } else {
        toast("Switched to Production", {
          type: "success",
          description: "Connected to your live database (jobsearch_os).",
        });
      }
    },
    [env, toast]
  );

  const dismissToast = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const iconFor = (type: ToastType) => {
    if (type === "success") return <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />;
    if (type === "warning") return <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />;
    if (type === "error") return <XCircle className="h-4 w-4 text-rose-500 shrink-0" />;
    return <Info className="h-4 w-4 text-primary shrink-0" />;
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        env,
        setEnv,
        envKey,
        bumpEnvKey,
        toast,
        commandOpen,
        setCommandOpen,
      }}
    >
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-card p-3.5 text-sm shadow-lg"
          >
            {iconFor(t.type)}
            <div className="min-w-0 flex-1">
              <p className="font-medium text-foreground">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
