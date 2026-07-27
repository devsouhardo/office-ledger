import { Toaster } from "sonner";
import AppShell, { type BillingAccessState } from "@/components/AppShell";
import { ServerSessionProvider } from "@/lib/use-app-session";
import { handleBillingAccess } from "@/server/services/billing";
import { getSessionPayload } from "@/server/services/supabase-domain";

// Resolving the session and the billing gate here removes two round trips from the
// critical path: the client used to fetch /api/auth/session, wait for it, then fetch
// /api/billing/access before any page data could start.
//
// This layout renders in the RSC layer, which is bundled separately from the route
// handlers and so holds its own instance of the user-records cache -- one that
// clearUserRecordsCache() cannot reach. Reading through it handed the client a session
// from before the last membership change: AppShell saw "no active membership" and
// pushed to /setup-office, that page asked /api/memberships/current (a route handler,
// with a correctly invalidated cache), got "active", and pushed back. The two sides
// ping-ponged indefinitely. Read past the cache here; it is one lookup per navigation.
// ponytail: reuse the route handler instead of a parallel server-only variant — one
// payload, no drift. Split it out if the layout ever needs a different shape.
async function loadBillingAccess(): Promise<BillingAccessState | null> {
  const response = await handleBillingAccess();
  if (!response.ok) return null;
  return (await response.json().catch(() => null)) as BillingAccessState | null;
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, billingAccess] = await Promise.all([
    getSessionPayload({ skipCache: true }),
    loadBillingAccess(),
  ]);

  return (
    <>
      <ServerSessionProvider session={session}>
        <AppShell initialBillingAccess={billingAccess}>{children}</AppShell>
      </ServerSessionProvider>
      <Toaster position="bottom-right" richColors closeButton />
    </>
  );
}
