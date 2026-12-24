import type { Metadata } from "next";
import "./globals.css";
import { AppProviders } from "@/components/providers/AppProviders";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { TestEnvBanner } from "@/components/layout/TestEnvBanner";
import { EnvKeyedMain } from "@/components/layout/EnvKeyedMain";
import { CommandPalette } from "@/components/layout/CommandPalette";

export const metadata: Metadata = {
  title: "Job Search OS — OpenBot Control Portal",
  description: "Single-user, local-first Job Search OS powered by OpenBot",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="flex h-screen overflow-hidden font-sans antialiased">
        <AppProviders>
          <Sidebar />
          <div className="flex h-screen flex-1 flex-col overflow-hidden">
            <TopBar />
            <TestEnvBanner />
            <EnvKeyedMain>{children}</EnvKeyedMain>
          </div>
          <CommandPalette />
        </AppProviders>
      </body>
    </html>
  );
}
