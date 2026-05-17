"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { markSessionReady, SESSION_PENDING_LOGIN_KEY } from "@/lib/session-lifecycle"
import { hydrateAppSession } from "@/lib/use-app-session"

function LoginPageContent() {
  const [form, setForm] = useState({ email: "", password: "" })
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const success = Boolean(searchParams.get("registered"))
  const callbackError = searchParams.get("error") || ""

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError("")
    try {
      const supabase = createSupabaseBrowserClient()
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: form.email.trim(), password: form.password })
      if (signInError) {
        setError(signInError.message)
        return
      }

      const accessToken = data.session?.access_token
      const refreshToken = data.session?.refresh_token

      if (!accessToken || !refreshToken) {
        setError("Signed in, but the browser did not receive a valid Supabase session.")
        return
      }

      const syncResponse = await fetch("/api/auth/sync-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ access_token: accessToken, refresh_token: refreshToken }),
      })

      const session = await syncResponse.json().catch(() => null)

      if (!syncResponse.ok || !session?.user) {
        setError(session?.error ?? "Signed in, but the server session could not be synced. Please try again.")
        return
      }

      hydrateAppSession(session)
      markSessionReady()

      if (!session.user?.phone) router.replace("/complete-profile")
      else if (!session.user?.activeMembershipId) router.replace("/setup-office")
      else router.replace(session.user.role === "employee" ? "/employee-dashboard" : session.user.role === "superadmin" ? "/superadmin-dashboard" : "/manager-dashboard")
      router.refresh()
    } catch {
      setError("Failed to sign in.")
    } finally {
      setLoading(false)
    }
  }

  const signInWithGoogle = async () => {
    setError("")
    setLoading(true)
    window.sessionStorage.setItem(SESSION_PENDING_LOGIN_KEY, "1")
    const supabase = createSupabaseBrowserClient()
    const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "")
    const origin = configuredSiteUrl || window.location.origin
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback?next=/complete-profile` },
    })
    if (oauthError) {
      window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY)
      setError(oauthError.message)
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <div className="w-full max-w-md animate-fadeInUp">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-2xl shadow-sm">🏢</div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Sign in</h1>
          <p className="mt-2 text-slate-500">Use email and password or continue with Google.</p>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50">
          {success ? <div className="mb-6 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">Account created. Please sign in.</div> : null}
          <button type="button" disabled={loading} onClick={signInWithGoogle} className="mb-5 flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60">{loading ? "Opening Google..." : "Continue with Google"}</button>
          <form onSubmit={handleSubmit} className="space-y-6">
            <label className="input-shell"><span className="input-label">Email address</span><input required type="email" className="input-control" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label className="input-shell"><span className="input-label">Password</span><input required type="password" className="input-control" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
            {error || callbackError ? <p className="text-xs font-bold text-rose-500">{error || callbackError}</p> : null}
            <button disabled={loading} type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-4 text-sm font-bold text-white shadow-lg shadow-emerald-100 transition-all hover:bg-emerald-700 disabled:opacity-60">{loading ? "Signing in..." : "Sign in"}</button>
          </form>
          <p className="mt-8 text-center text-sm text-slate-500">New here? <Link href="/register" className="font-bold text-slate-900 hover:text-emerald-600">Create an account</Link></p>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return <Suspense fallback={<div className="min-h-[80vh]" />}><LoginPageContent /></Suspense>
}
