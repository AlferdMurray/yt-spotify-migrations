"use client";
import React from "react";

export default function DonatePage() {
  const qrSrc = "/donation.jpg"; // Replace with your QR image path when available
  return (
    <div className="mx-auto max-w-3xl grid gap-6 place-items-center text-center">
      <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">Support the Project</h1>
      <p className="text-sm sm:text-base text-zinc-300/90 max-w-prose">
        Your donation helps keep playlist transfers fast and free for everyone. Scan the QR below to donate.
      </p>
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
        <img src={qrSrc} alt="Donation QR" className="w-[320px] h-[320px] sm:w-[420px] sm:h-[420px] object-contain" />
      </div>
    </div>
  );
}


