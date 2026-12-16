import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-colors",
        className
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  variant = "default",
  className,
}: {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  const styles: Record<string, string> = {
    default: "bg-muted text-foreground border-border",
    success:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    warning:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    danger:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    info: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}) {
  const styles = {
    primary:
      "bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 shadow-sm",
    secondary:
      "border border-border bg-muted/70 text-foreground hover:bg-muted disabled:opacity-50",
    ghost: "text-muted-foreground hover:text-foreground hover:bg-muted/60",
    danger:
      "bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 shadow-sm",
  };
  const sizes = {
    sm: "px-2.5 py-1.5 text-xs rounded-lg",
    md: "px-3.5 py-2 text-sm rounded-lg",
  };
  return (
    <button
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed",
        styles[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-lg bg-muted/70",
        className
      )}
    />
  );
}

export function ProgressBar({
  value,
  max,
  color = "primary",
}: {
  value: number;
  max: number;
  color?: "primary" | "emerald" | "amber" | "rose";
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const barColors = {
    primary: "bg-primary",
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    rose: "bg-rose-500",
  };
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full transition-all duration-300", barColors[color])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function ScoreBar({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="font-mono text-xs text-muted-foreground">—</span>;
  }
  const color = score >= 80 ? "emerald" : score >= 65 ? "primary" : "amber";
  const textColor =
    score >= 80
      ? "text-emerald-600 dark:text-emerald-400"
      : score >= 65
      ? "text-indigo-600 dark:text-indigo-400"
      : "text-amber-600 dark:text-amber-400";
  return (
    <div className="flex items-center gap-2.5 min-w-[92px]">
      <div className="w-12">
        <ProgressBar value={score} max={100} color={color} />
      </div>
      <span className={cn("font-mono text-xs font-semibold tabular-nums", textColor)}>
        {score}
      </span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        {icon}
      </div>
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
