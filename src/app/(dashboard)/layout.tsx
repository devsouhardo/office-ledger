import { Toaster } from "sonner";
import AppShell, { type BillingAccessState } from "@/components/AppShell";
import { ServerSessionProvider } from "@/lib/use-app-session";
import { handleBillingAccess } from "@/server/services/billing";
import { getSessionPayload } from "@/server/services/supabase-domain";

// Resolving the session and the billing gate here removes two round trips from the
// critical path: the client used to fetch /api/auth/session, wait for it, then fetch
// /api/billing/access before any page data could start. Both derive from the same
// cached auth context the middleware already loaded for this request, so they are
// nearly free server-side.
// ponytail: reuse the route handler instead of a parallel server-only variant — one
// payload, no drift. Split it out if the layout ever needs a different shape.
async function loadBillingAccess(): Promise<BillingAccessState | null> {
  const response = await handleBillingAccess();
  if (!response.ok) return null;
  return (await response.json().catch(() => null)) as BillingAccessState | null;
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [session, billingAccess] = await Promise.all([getSessionPayload(), loadBillingAccess()]);

  return (
    <>
      <ServerSessionProvider session={session}>
        <AppShell initialBillingAccess={billingAccess}>{children}</AppShell>
      </ServerSessionProvider>
      <Toaster position="bottom-right" richColors closeButton />
    </>
  );
}
