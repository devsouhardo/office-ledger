"use client";

import { AlertTriangle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AuthLayout } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function SuperadminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [officialMail, setOfficialMail] = useState("");
  const [password, setPassword] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState("");

  const nextPath = useMemo(() => {
    const requested = searchParams.get("next") || "/superadmin";
    if (!requested.startsWith("/superadmin") || requested.startsWith("/superadmin/login"))
      return "/superadmin";
    return requested;
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/superadmin/access", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        if (!cancelled && response.ok && data?.authenticated) {
          router.replace(nextPath);
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nextPath, router]);

  const submitAccess = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setErrorText("");
    try {
      const response = await fetch("/api/superadmin/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ officialMail, password, accessKey }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Invalid superadmin credentials.");
      setOfficialMail("");
      setPassword("");
      setAccessKey("");
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Invalid superadmin credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      variant="navy"
      title="Superadmin sign in"
      description="Access protected platform operations"
      footer={
        <Link
          href="/login"
          className="font-semibold text-white/80 hover:text-white hover:underline"
        >
          Return to workspace sign in
        </Link>
      }
    >
      <form onSubmit={submitAccess} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="superadmin-official-mail">Official ID</Label>
          <Input
            id="superadmin-official-mail"
            value={officialMail}
            onChange={(event) => setOfficialMail(event.target.value)}
            autoComplete="username"
            disabled={checking || submitting}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="superadmin-password">Credential</Label>
          <Input
            id="superadmin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            disabled={checking || submitting}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="superadmin-access-key">Access key</Label>
          <Input
            id="superadmin-access-key"
            type="password"
            value={accessKey}
            onChange={(event) => setAccessKey(event.target.value)}
            autoComplete="off"
            disabled={checking || submitting}
            required
          />
        </div>

        {errorText ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{errorText}</span>
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={checking || submitting}>
          <ShieldCheck className="h-4 w-4" />
          {checking ? "Checking access..." : submitting ? "Verifying..." : "Enter platform console"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function SuperadminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--color-office-navy)]" />}>
      <SuperadminLoginContent />
    </Suspense>
  );
}
