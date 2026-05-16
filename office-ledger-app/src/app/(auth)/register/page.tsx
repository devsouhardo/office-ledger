"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

function RegisterPageContent() {
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }
      router.push("/login?registered=true");
    } catch {
      setError("Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center p-4">
      <div className="w-full max-w-2xl animate-fadeInUp">
        <div className="mb-10 text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-2xl shadow-sm">🏢</div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#10c6a9]">Create account</h1>
          <p className="mt-2 text-slate-500">Create your personal account first. Company access is handled after login.</p>
        </div>

        <div className="rounded-3xl border border-teal-600 bg-white p-8 shadow-xl shadow-slate-200/50">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Full name</label>
                <input required className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="John Doe" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Email address</label>
                <input required type="email" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@office.com" />
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Contact number</label>
                <input type="tel" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+8801XXXXXXXXX" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-widest text-teal-800">Password</label>
                <input required type="password" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none transition-all focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="••••••••" />
              </div>
            </div>

            {error ? <p className="text-xs font-bold text-rose-500">{error}</p> : null}

            <button disabled={loading} type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10c6a8] py-4 text-sm font-bold text-white shadow-lg shadow-cyan-100 transition-all hover:bg-[#0a9a81] disabled:opacity-60">
              {loading ? "Creating account..." : "Create account →"}
            </button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-slate-500">
              Already have an account? <Link href="/login" className="font-bold text-emerald-600 hover:underline">Sign in here</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#b9c9c6] via-white to-[#dcf5f5]">
      <Suspense fallback={<div className="min-h-[80vh]" />}>
        <RegisterPageContent />
      </Suspense>
    </div>
  );
}
