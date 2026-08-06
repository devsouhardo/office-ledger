"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthLayout } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function CompleteProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNext = searchParams.get("next");
  // Only relative, same-origin paths are allowed here -- an unchecked `next` is an open
  // redirect (e.g. //evil.com or https://evil.com bypass a bare startsWith("/") check).
  const next = requestedNext && /^\/(?!\/)/.test(requestedNext) ? requestedNext : "/setup-office";
  const [form, setForm] = useState({ fullName: "", phone: "" });
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadUser() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (cancelled) return;
        if (!user) {
          router.replace("/login");
          return;
        }
        setEmail(user.email || "");
        setForm((current) => ({
          ...current,
          fullName: user.user_metadata?.full_name || user.user_metadata?.name || current.fullName,
        }));
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }
    void loadUser();
    return () => {
      cancelled = true;
    };
  }, [router, retryKey]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/complete-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "Could not complete profile.");
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  }

  if (initializing) return <div className="min-h-screen" />;

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-sm text-[var(--color-danger-text)]">
          Could not load your account. Please try again.
        </p>
        <Button
          onClick={() => {
            setInitializing(true);
            setLoadError(false);
            setRetryKey((key) => key + 1);
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    <AuthLayout
      title="Complete your profile"
      description="A name and phone number are required before workspace setup."
      footer={
        <p>
          Signed in with the wrong account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--color-primary-text)] hover:underline"
          >
            Go back
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input id="email" disabled value={email} className="opacity-60" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            required
            placeholder="Jane Smith"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            maxLength={120}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Phone number</Label>
          <Input
            id="phone"
            required
            type="tel"
            placeholder="+1 555 000 0000"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            maxLength={32}
          />
        </div>

        {error ? <p className="text-sm text-[var(--color-danger-text)]">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Saving..." : "Continue"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function CompleteProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <CompleteProfileContent />
    </Suspense>
  );
}
