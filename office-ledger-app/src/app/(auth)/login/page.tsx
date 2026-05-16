"use client";

import { Suspense, useEffect, useState } from "react";
import { getSession, signIn, signOut, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  SESSION_PENDING_LOGIN_KEY,
  SESSION_READY_KEY,
  clearSessionLifecycle,
  hasTabSessionReady,
  isPageReload,
  markSessionReady,
} from "@/lib/session-lifecycle";
import { clearSeenNoticeIds } from "@/lib/notice-read-state";
import { resetWorkspaceSnapshot } from "@/lib/workspace-store";

function LoginPageContent() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();

  useEffect(() => {
    setSuccess(Boolean(searchParams.get("registered")));
  }, [searchParams]);

  useEffect(() => {
    if (status !== "authenticated") return;

    if (!hasTabSessionReady()) {
      if (isPageReload()) {
        markSessionReady();
        router.replace("/setup-office");
        return;
      }

      clearSessionLifecycle();
      clearSeenNoticeIds();
      resetWorkspaceSnapshot();
      void signOut({ redirect: false });
      return;
    }

    router.replace("/setup-office");
  }, [router, status]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      window.sessionStorage.setItem(SESSION_PENDING_LOGIN_KEY, "1");
      window.sessionStorage.removeItem(SESSION_READY_KEY);

      const result = await signIn("credentials", {
        redirect: false,
        email: form.email,
        password: form.password,
      });

      if (result?.error) {
        window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY);
        setError(result.error === "CredentialsSignin" ? "Email or password is incorrect." : result.error);
        return;
      }

      window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY);
      await getSession();
      markSessionReady();
      router.replace("/setup-office");
      router.refresh();
    } catch {
      window.sessionStorage.removeItem(SESSION_PENDING_LOGIN_KEY);
      setError("An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <div className="w-full max-w-md animate-fadeInUp">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-2xl shadow-sm">🏢</div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#10c6a9]">Sign in</h1>
          <p className="mt-2 text-slate-500">Use your personal account. Your workspace access is detected automatically.</p>
        </div>

        <div className="rounded-3xl border border-teal-600 bg-white p-8 shadow-xl shadow-slate-200/50">
          {success ? (
            <div className="mb-6 flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">
              <span className="text-lg">✅</span> Account created. Please sign in.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Email address</label>
              <input required type="email" placeholder="name@office.com" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Password</label>
              <input required type="password" placeholder="••••••••" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
            </div>

            {error ? <p className="text-xs font-bold text-rose-500">{error}</p> : null}

            <button disabled={loading} type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10c6a8] py-4 text-sm font-bold text-white shadow-lg shadow-cyan-100 transition-all hover:bg-[#0a9a81] disabled:opacity-60">
              {loading ? "Signing in..." : "Sign in →"}
            </button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-slate-500">
              New here? <Link href="/register" className="font-bold text-teal-800 transition-colors hover:text-emerald-600">Create an account</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#b9c9c6] via-white to-[#dcf5f5]">
      <Suspense fallback={<div className="min-h-[80vh]" />}>
        <LoginPageContent />
      </Suspense>
    </div>
  );
}
