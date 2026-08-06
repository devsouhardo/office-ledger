"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthLayout } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { DASHBOARD_SPLASH_PENDING_KEY } from "@/lib/session-lifecycle";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { hydrateAppSession } from "@/lib/use-app-session";

// The `error` query param round-trips through /auth/callback and can carry either a
// short OAuth error code or arbitrary free text (a rejected redirect, a crafted URL).
// Only map known codes to fixed copy so the banner can never echo attacker-supplied text.
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: "Sign-in was cancelled.",
  server_error: "Google sign-in failed. Please try again.",
  temporarily_unavailable: "Sign-in is temporarily unavailable. Please try again shortly.",
  invalid_request: "Sign-in failed. Please try again.",
  unauthorized_client: "Sign-in failed. Please try again.",
  unsupported_response_type: "Sign-in failed. Please try again.",
  invalid_scope: "Sign-in failed. Please try again.",
  otp_expired: "This link has expired. Please sign in again.",
  invalid_credentials: "Invalid email or password.",
};
const DEFAULT_AUTH_ERROR_MESSAGE = "Sign-in failed. Please try again.";

function callbackErrorMessage(code: string) {
  const knownMessage = AUTH_ERROR_MESSAGES[code];
  return typeof knownMessage === "string" ? knownMessage : DEFAULT_AUTH_ERROR_MESSAGE;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function LoginPageContent() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const success = Boolean(searchParams.get("registered"));
  const rawCallbackError = searchParams.get("error");
  const callbackError = rawCallbackError ? callbackErrorMessage(rawCallbackError) : "";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: form.email.trim(),
        password: form.password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }

      const accessToken = data.session?.access_token;
      const refreshToken = data.session?.refresh_token;
      if (!accessToken || !refreshToken) {
        setError("Signed in, but the browser did not receive a valid session.");
        return;
      }

      const syncResponse = await fetch("/api/auth/sync-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ access_token: accessToken, refresh_token: refreshToken }),
      });
      const session = await syncResponse.json().catch(() => null);
      if (!syncResponse.ok || !session?.user) {
        setError(
          session?.error ??
            "Signed in, but the server session could not be synced. Please try again.",
        );
        return;
      }

      hydrateAppSession(session);

      if (!session.user?.phone) router.replace("/complete-profile");
      else if (!session.user?.activeMembershipId) router.replace("/setup-office");
      else {
        const target =
          session.user.role === "employee"
            ? "/employee-dashboard"
            : session.user.role === "superadmin"
              ? "/superadmin"
              : "/manager-dashboard";
        if (target === "/employee-dashboard" || target === "/manager-dashboard") {
          window.sessionStorage.setItem(DASHBOARD_SPLASH_PENDING_KEY, "1");
        }
        router.replace(target);
      }
      router.refresh();
    } catch {
      setError("Failed to sign in.");
    } finally {
      setLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    setError("");
    setLoading(true);
    const supabase = createSupabaseBrowserClient();
    // Use the live browser origin (not build-time NEXT_PUBLIC_SITE_URL) so the OAuth
    // callback returns to the exact host the user is on and matches Supabase's
    // allow-listed redirect URL. A baked localhost value here sends prod users to a
    // dead callback, so Supabase falls back to the Site URL (the landing page).
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      variant="navy"
      title="Welcome back"
      description="Sign in to your Office Ledger account"
      footer={
        <p>
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-semibold text-[var(--color-primary-text)] hover:underline"
          >
            Create one
          </Link>
        </p>
      }
    >
      {success ? (
        <div className="mb-5 rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">
          Account created. Sign in to continue.
        </div>
      ) : null}

      <Button
        type="button"
        variant="outline"
        className="w-full gap-2.5"
        disabled={loading}
        onClick={signInWithGoogle}
      >
        <GoogleIcon />
        Continue with Google
      </Button>

      <div className="my-5 flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-xs text-[var(--color-muted-foreground)]">or</span>
        <Separator className="flex-1" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            required
            type="email"
            placeholder="name@company.com"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            required
            type="password"
            placeholder="••••••••"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>

        {error || callbackError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error || callbackError}</span>
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <LoginPageContent />
    </Suspense>
  );
}
