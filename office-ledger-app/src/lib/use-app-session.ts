"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"

export type AppSessionUser = {
  id: string
  appUserId?: string | null
  name?: string | null
  email?: string | null
  phone?: string | null
  role?: "employee" | "manager" | "superadmin" | "onboarding"
  effectiveRole?: "employee" | "manager" | "superadmin" | "onboarding"
  systemRole?: string | null
  activeMembershipId?: string | null
  organizationId?: string | null
  locationId?: string | null
  membershipStatus?: string | null
  isSupermanager?: boolean
}

export type AppSession = { user: AppSessionUser }
export type AppSessionStatus = "loading" | "authenticated" | "unauthenticated"

const SESSION_PATCH_EVENT = "office-ledger-session-patch"
let cachedSession: AppSession | null = null

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function loadSessionOnce(): Promise<AppSession | null> {
  const response = await fetch("/api/auth/session", { cache: "no-store", credentials: "include" })
  if (!response.ok) return null
  const data = await response.json().catch(() => null)
  const session = data?.user ? data as AppSession : null
  cachedSession = session
  return session
}

async function loadSessionWithRetry(): Promise<AppSession | null> {
  const attempts = [0, 250, 600, 1000]

  for (const wait of attempts) {
    if (wait > 0) await delay(wait)
    const session = await loadSessionOnce()
    if (session?.user) return session
  }

  return null
}

export function useAppSession(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true
  const [data, setData] = useState<AppSession | null>(enabled ? cachedSession : null)
  const dataRef = useRef<AppSession | null>(enabled ? cachedSession : null)
  const [status, setStatus] = useState<AppSessionStatus>(enabled ? cachedSession ? "authenticated" : "loading" : "unauthenticated")

  useEffect(() => {
    dataRef.current = data
  }, [data])

  const applySessionPatch = useCallback((patch: Partial<AppSession["user"]>) => {
    setData((current) => {
      const base = current ?? cachedSession ?? (patch.id ? { user: patch as AppSession["user"] } : null)
      const next = base ? { user: { ...base.user, ...patch } } : base
      cachedSession = next
      dataRef.current = next
      return next
    })
    setStatus("authenticated")
  }, [])

  const refresh = useCallback(async () => {
    if (!enabled) {
      setData(null)
      setStatus("unauthenticated")
      return null
    }

    const hadSession = Boolean(dataRef.current?.user)
    if (!hadSession) setStatus("loading")

    const next = await loadSessionWithRetry()

    if (next?.user) {
      cachedSession = next
      dataRef.current = next
      setData(next)
      setStatus("authenticated")
      return next
    }

    // A route transition can briefly make the server session endpoint return null
    // while Supabase cookies are being refreshed. Do not throw away a known good
    // session because of one transient 401. Explicit sign-out still redirects.
    if (hadSession) {
      setStatus("authenticated")
      return dataRef.current
    }

    setData(null)
    cachedSession = null
    setStatus("unauthenticated")
    return null
  }, [enabled])

  useEffect(() => {
    let cancelled = false

    if (!enabled) {
      setData(null)
      setStatus("unauthenticated")
      return () => { cancelled = true }
    }

    void loadSessionWithRetry().then((next) => {
      if (cancelled) return
      dataRef.current = next
      setData(next)
      setStatus(next ? "authenticated" : "unauthenticated")
    })

    const handleFocus = () => {
      void refresh()
    }

    const handleSessionPatch = (event: Event) => {
      const patch = (event as CustomEvent<Partial<AppSession["user"]>>).detail
      if (patch) applySessionPatch(patch)
    }

    window.addEventListener("focus", handleFocus)
    window.addEventListener(SESSION_PATCH_EVENT, handleSessionPatch)

    return () => {
      cancelled = true
      window.removeEventListener("focus", handleFocus)
      window.removeEventListener(SESSION_PATCH_EVENT, handleSessionPatch)
    }
  }, [applySessionPatch, enabled, refresh])

  const update = useCallback(async (patch?: Partial<AppSession["user"]>) => {
    if (patch) {
      applySessionPatch(patch)
      window.dispatchEvent(new CustomEvent(SESSION_PATCH_EVENT, { detail: patch }))
    }
    return refresh()
  }, [applySessionPatch, refresh])

  return { data, status, update }
}

export function hydrateAppSession(session: AppSession) {
  cachedSession = session
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SESSION_PATCH_EVENT, { detail: session.user }))
  }
}

export async function signOut(options?: { callbackUrl?: string; redirect?: boolean }) {
  const supabase = createSupabaseBrowserClient()
  await supabase.auth.signOut()
  cachedSession = null
  if (options?.redirect === false) return
  window.location.href = options?.callbackUrl ?? "/login"
}
