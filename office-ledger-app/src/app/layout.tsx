import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import AppShell from "@/components/AppShell";
import { Toaster } from "react-hot-toast";

export const metadata: Metadata = {
  title: "Office Ledger",
  description: "Modern multi-office operations, people, and workspace management.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body className="min-h-screen text-slate-900" suppressHydrationWarning>
        <Providers>
          <AppShell>{children}</AppShell>
          <Toaster position="bottom-right" />
        </Providers>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
