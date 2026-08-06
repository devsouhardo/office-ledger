"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthLayout } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function RegisterPageContent() {
  const [form, setForm] = useState({ name: "", email: "", password: "", phone: "" });
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"details" | "otp">("details");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const router = useRouter();

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [resendIn]);

  const requestOtp = async () => {
    const response = await fetch("/api/register/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not send verification code.");
    setStep("otp");
    setOtp("");
    setMessage(
      `We sent a 6 digit verification code to ${form.email}. It is valid for ${Number(data.expiresInMinutes ?? 3)} minutes.`,
    );
    setResendIn(Number(data.resendAfterSeconds ?? 60));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      if (step === "details") {
        await requestOtp();
        return;
      }

      const response = await fetch("/api/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, otp }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }
      router.push("/login?registered=true");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      await requestOtp();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create an account"
      description="Start with your personal account. Company access is set up after sign in."
      footer={
        <p>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--color-primary-text)] hover:underline"
          >
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Full name</Label>
            <Input
              id="name"
              required
              disabled={step === "otp"}
              placeholder="Jane Smith"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={120}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              required
              type="email"
              disabled={step === "otp"}
              placeholder="jane@company.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="phone">Phone number</Label>
            <Input
              id="phone"
              type="tel"
              disabled={step === "otp"}
              placeholder="+1 555 000 0000"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              maxLength={32}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              required
              type="password"
              disabled={step === "otp"}
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
        </div>

        {step === "otp" ? (
          <div className="space-y-1.5">
            <Label htmlFor="otp">Verification code</Label>
            <Input
              id="otp"
              required
              inputMode="numeric"
              maxLength={6}
              placeholder="123456"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </div>
        ) : null}

        {message ? <p className="text-sm text-[var(--color-success-text)]">{message}</p> : null}

        {error ? <p className="text-sm text-[var(--color-danger-text)]">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading
            ? step === "otp"
              ? "Verifying..."
              : "Sending code..."
            : step === "otp"
              ? "Verify and create account"
              : "Send verification code"}
        </Button>
        {step === "otp" ? (
          <div className="flex items-center justify-between text-sm text-[var(--color-muted-foreground)]">
            <button
              type="button"
              className="font-semibold text-[var(--color-primary-text)] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading || resendIn > 0}
              onClick={handleResend}
            >
              {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
            </button>
            <button
              type="button"
              className="font-semibold text-[var(--color-primary-text)]"
              onClick={() => {
                setStep("details");
                setOtp("");
                setMessage("");
                setError("");
              }}
            >
              Edit details
            </button>
          </div>
        ) : null}
      </form>
    </AuthLayout>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <RegisterPageContent />
    </Suspense>
  );
}
