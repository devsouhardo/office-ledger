"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type AppSessionUser = {
  id: string;
  appUserId?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  role?: "employee" | "manager" | "superadmin" | "onboarding";
  effectiveRole?: "employee" | "manager" | "superadmin" | "onboarding";
  systemRole?: string | null;
  activeMembershipId?: string | null;
  organizationId?: string | null;
  locationId?: string | null;
  membershipStatus?: string | null;
  isSupermanager?: boolean;
};

export type AppSession = { user: AppSessionUser };
export type AppSessionStatus = "loading" | "authenticated" | "unauthenticated";

const SESSION_PATCH_EVENT = "office-ledger-session-patch";
// AppShell and the page component both mount this hook on every navigation, so an
// unshared fetch means two /api/auth/session round trips per page. Keep the payload
// with a timestamp: concurrent mounts share one request, and a session younger than
// the server's own user-records cache is reused without any request at all.
const SESSION_FRESH_MS = 30_000;
let cachedSession: AppSession | null = null;
let cachedAt = 0;
let inFlight: Promise<AppSession | null> | null = null;
let adoptedServerSession: AppSession | null = null;

function isSessionFresh() {
  return Boolean(cachedSession) && Date.now() - cachedAt < SESSION_FRESH_MS;
}

function seedSessionCache(session: AppSession) {
  cachedSession = session;
  cachedAt = Date.now();
}

// The dashboard layout resolves the session server-side and provides it here, so the
// first client render already has it and /api/auth/session leaves the critical path.
const ServerSessionContext = createContext<AppSession | null>(null);

export function ServerSessionProvider({
  session,
  children,
}: {
  session: AppSession | null;
  children: React.ReactNode;
}) {
  return createElement(ServerSessionContext.Provider, { value: session }, children);
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function loadSessionOnce(): Promise<AppSession | null> {
  const response = await fetch("/api/auth/session", { cache: "no-store", credentials: "include" });
  if (!response.ok) return null;
  const data = await response.json().catch(() => null);
  const session = data?.user ? (data as AppSession) : null;
  cachedSession = session;
  cachedAt = Date.now();
  return session;
}

async function loadSessionWithRetry(): Promise<AppSession | null> {
  // The ladder exists for the post-login cookie-refresh race, where the endpoint can
  // transiently answer null. Once a session is known there is no race left to lose, so
  // ordinary navigations fail fast instead of waiting up to 1.85s.
  const attempts = cachedSession ? [0] : [0, 250, 600, 1000];

  for (const wait of attempts) {
    if (wait > 0) await delay(wait);
    const session = await loadSessionOnce();
    if (session?.user) return session;
  }

  return null;
}

export function loadSessionShared(options: { force?: boolean } = {}): Promise<AppSession | null> {
  if (!options.force && isSessionFresh()) return Promise.resolve(cachedSession);
  inFlight ??= loadSessionWithRetry().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export function useAppSession(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  const serverSession = useContext(ServerSessionContext);
  const seed = enabled ? (cachedSession ?? serverSession) : null;
  const [data, setData] = useState<AppSession | null>(seed);
  const dataRef = useRef<AppSession | null>(seed);
  const [status, setStatus] = useState<AppSessionStatus>(
    enabled ? (seed ? "authenticated" : "loading") : "unauthenticated",
  );

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const applySessionPatch = useCallback((patch: Partial<AppSession["user"]>) => {
    setData((current) => {
      const base =
        current ?? cachedSession ?? (patch.id ? { user: patch as AppSession["user"] } : null);
      const next = base ? { user: { ...base.user, ...patch } } : base;
      cachedSession = next;
      dataRef.current = next;
      return next;
    });
    setStatus("authenticated");
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setData(null);
      setStatus("unauthenticated");
      return null;
    }

    const hadSession = Boolean(dataRef.current?.user);
    if (!hadSession) setStatus("loading");

    const next = await loadSessionShared({ force: true });

    if (next?.user) {
      seedSessionCache(next);
      dataRef.current = next;
      setData(next);
      setStatus("authenticated");
      return next;
    }

    // A route transition can briefly make the server session endpoint return null
    // while Supabase cookies are being refreshed. Do not throw away a known good
    // session because of one transient 401. Explicit sign-out still redirects.
    if (hadSession) {
      setStatus("authenticated");
      return dataRef.current;
    }

    setData(null);
    cachedSession = null;
    setStatus("unauthenticated");
    return null;
  }, [enabled]);

  useEffect(() => {
    let cancelled = false;

    if (!enabled) {
      setData(null);
      setStatus("unauthenticated");
      return () => {
        cancelled = true;
      };
    }

    // Adopt the server-rendered session on mount so the shared loader below finds a
    // fresh cache and this load costs no session request at all. Adopt each payload
    // once: the layout only re-renders on a real server pass, so re-seeding it later
    // would keep resetting the freshness window and never revalidate.
    if (serverSession && serverSession !== adoptedServerSession && !isSessionFresh()) {
      adoptedServerSession = serverSession;
      seedSessionCache(serverSession);
    }

    void loadSessionShared().then((next) => {
      if (cancelled) return;
      dataRef.current = next;
      setData(next);
      setStatus(next ? "authenticated" : "unauthenticated");
    });

    const handleFocus = () => {
      if (isSessionFresh()) return;
      void refresh();
    };

    const handleSessionPatch = (event: Event) => {
      const patch = (event as CustomEvent<Partial<AppSession["user"]>>).detail;
      if (patch) applySessionPatch(patch);
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener(SESSION_PATCH_EVENT, handleSessionPatch);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener(SESSION_PATCH_EVENT, handleSessionPatch);
    };
  }, [applySessionPatch, enabled, refresh, serverSession]);

  const update = useCallback(
    async (patch?: Partial<AppSession["user"]>) => {
      if (patch) {
        applySessionPatch(patch);
        window.dispatchEvent(new CustomEvent(SESSION_PATCH_EVENT, { detail: patch }));
      }
      return refresh();
    },
    [applySessionPatch, refresh],
  );

  return { data, status, update };
}

export function hydrateAppSession(session: AppSession) {
  seedSessionCache(session);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_PATCH_EVENT, { detail: session.user }));
  }
}

export async function signOut(options?: { callbackUrl?: string; redirect?: boolean }) {
  const supabase = createSupabaseBrowserClient();
  await supabase.auth.signOut();
  cachedSession = null;
  cachedAt = 0;
  if (options?.redirect === false) return;
  window.location.href = options?.callbackUrl ?? "/login";
}
