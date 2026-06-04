import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import AppShell from "@/components/AppShell";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "Office Ledger",
  description: "Modern multi-office operations, people, and workspace management.",
  icons: {
    icon: "/office-ledger-iconn.png?v=20260603",
    shortcut: "/office-ledger-iconn.png?v=20260603",
    apple: "/office-ledger-iconn.png?v=20260603",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        <Providers>
          <AppShell>{children}</AppShell>
          <Toaster position="bottom-right" richColors closeButton />
        </Providers>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
