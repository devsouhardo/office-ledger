import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Office Ledger",
  description: "Modern multi-office operations, people, and workspace management.",
  icons: {
    icon: "/office-ledger-icon.png?v=20260603",
    shortcut: "/office-ledger-icon.png?v=20260603",
    apple: "/office-ledger-icon.png?v=20260603",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
