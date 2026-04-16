"use client";

import axios from "axios";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTokenMissing = useMemo(() => token.length === 0, [token]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await axios.post("/api/resetPassword", { token, password });
      setSuccess(response.data.message || "Password updated successfully.");
      setPassword("");
      setConfirmPassword("");
      window.setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const apiMessage = (err.response?.data as { error?: string } | undefined)?.error;
        setError(apiMessage || "Unable to reset password right now.");
      } else {
        setError("Unable to reset password right now.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-[60vh] grid place-items-center">
      <div className="w-full max-w-md rounded-lg border border-white/10 bg-zinc-900/60 p-6">
        <h1 className="text-xl font-bold">Reset your password</h1>
        <p className="mt-2 text-sm text-zinc-300/85">
          Choose a new password for your account and we&apos;ll send you back to login.
        </p>

        {error && (
          <div className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-4 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-300">
            {success}
          </div>
        )}

        {isTokenMissing ? (
          <div className="mt-5 rounded-md border border-white/10 bg-black/30 p-4 text-sm text-zinc-300">
            This reset link is missing its token. Request a fresh one from the{" "}
            <Link href="/login" className="text-[var(--accent)] hover:underline">
              login page
            </Link>
            .
          </div>
        ) : (
          <form className="mt-5 grid gap-4" onSubmit={onSubmit}>
            <div className="grid gap-1.5">
              <label className="text-sm text-zinc-300/90" htmlFor="password">
                New password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                required
                minLength={6}
              />
            </div>

            <div className="grid gap-1.5">
              <label className="text-sm text-zinc-300/90" htmlFor="confirmPassword">
                Confirm new password
              </label>
              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="rounded-md border border-white/10 bg-black/40 px-3 py-2 outline-none focus:border-[var(--accent)]"
                required
                minLength={6}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 rounded-md bg-[var(--accent)] px-4 py-2 font-semibold text-black hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSubmitting ? "Updating..." : "Update password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-sm text-zinc-300">Loading reset form...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
