"use client";

import React from "react";
import { useApp } from "@/components/providers/AppProviders";

export function EnvKeyedMain({ children }: { children: React.ReactNode }) {
  const { envKey } = useApp();
  return (
    <main className="flex-1 overflow-y-auto p-6 md:p-8">
      <div key={envKey} className="mx-auto max-w-6xl">
        {children}
      </div>
    </main>
  );
}
