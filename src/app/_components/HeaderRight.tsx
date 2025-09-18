"use client";

import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";

function getInitials(nameOrEmail?: string) {
  if (!nameOrEmail) return "?";
  const base = nameOrEmail.includes("@") ? nameOrEmail.split("@")[0] : nameOrEmail;
  const parts = base.replace(/[^a-zA-Z0-9 ]+/g, " ").trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function HeaderRight() {
  const { isAuthenticated, user } = useAuth();
  const pathname = usePathname();
  const onMigrationPage = pathname?.startsWith("/migration");

  // For any page except /migration, always show the Get Started pebble
  if (!onMigrationPage) {
    return (
      <div className="hidden sm:flex items-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-1.5 text-black font-semibold shadow-[inset_0_-2px_0_rgba(0,0,0,0.25),0_6px_16px_rgba(29,185,84,0.35)] hover:brightness-95 border border-black/10"
        >
          Get Started
        </Link>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="hidden sm:flex items-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-1.5 text-black font-semibold shadow-[inset_0_-2px_0_rgba(0,0,0,0.25),0_6px_16px_rgba(29,185,84,0.35)] hover:brightness-95 border border-black/10"
        >
          Get Started
        </Link>
      </div>
    );
  }

  const displayName = user?.username || user?.email || "User";
  const initials = getInitials(user?.username || user?.email);

  return (
    <div className="hidden sm:flex items-center gap-3">
      <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2.5 py-1.5">
        <div className="grid place-items-center w-7 h-7 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] text-xs font-bold">
          {initials}
        </div>
        <span className="text-sm max-w-[180px] truncate">{displayName}</span>
      </div>
    </div>
  );
}


