"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"

function CompleteProfileContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = searchParams.get("next") || "/setup-office"
  const [form, setForm] = useState({ fullName: "", phone: "" })
  const [email, setEmail] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function loadUser() {
      const supabase = createSupabaseBrowserClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (cancelled) return

      if (!user) {
        router.replace("/login")
        return
      }

      setEmail(user.email || "")
      setForm((current) => ({
        ...current,
        fullName: user.user_metadata?.full_name || user.user_metadata?.name || current.fullName,
      }))
      setInitializing(false)
    }

    void loadUser()
    return () => {
      cancelled = true
    }
  }, [router])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError("")
    setLoading(true)

    try {
      const response = await fetch("/api/auth/complete-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error || "Could not complete profile.")
        return
      }

      router.replace(next)
      router.refresh()
    } catch {
      setError("Failed to connect to server.")
    } finally {
      setLoading(false)
    }
  }

  if (initializing) {
    return <div className="min-h-[80vh]" />
  }

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <div className="w-full max-w-xl animate-fadeInUp">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-2xl shadow-sm">👤</div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Complete your profile</h1>
          <p className="mt-2 text-slate-500">Office Ledger needs a name and phone number before workspace setup.</p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-slate-400">Email address</label>
              <input disabled value={email} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-slate-400">Full name</label>
              <input required className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder="John Doe" />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-slate-400">Phone number</label>
              <input required type="tel" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+8801XXXXXXXXX" />
            </div>

            {error ? <p className="text-xs font-bold text-rose-500">{error}</p> : null}

            <button disabled={loading} type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-4 text-sm font-bold text-white shadow-lg shadow-slate-200 transition-all hover:bg-slate-800 disabled:opacity-60">
              {loading ? "Saving profile..." : "Continue →"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Signed in with the wrong account? <Link href="/login" className="font-bold text-emerald-600 hover:underline">Go back</Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default function CompleteProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-[80vh]" />}>
      <CompleteProfileContent />
    </Suspense>
  )
}
