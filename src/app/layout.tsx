import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Office Ledger",
  description: "Modern multi-office operations, people, and workspace management.",
  // ponytail: icons come from the app/ file conventions (favicon.ico, icon.png,
  // apple-icon.png) — an `icons` entry here would override and un-hash them.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
