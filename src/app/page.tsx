"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function Home() {
  const [showBanner, setShowBanner] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const dismissedAt = localStorage.getItem('landing_banner_dismissed_at');
    if (!dismissedAt) {
      setShowBanner(true);
      return;
    }
    const ageMs = Date.now() - Number(dismissedAt);
    const oneDayMs = 24 * 60 * 60 * 1000;
    setShowBanner(ageMs > oneDayMs);
  }, []);
  const dismiss = () => {
    localStorage.setItem('landing_banner_dismissed_at', String(Date.now()));
    setShowBanner(false);
  };
  return (
    <div className="font-sans space-y-24">
      {showBanner && (
        <div className="rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white px-4 sm:px-6 py-3 flex items-center justify-between shadow-[0_10px_30px_rgba(168,85,247,0.25)]">
          <span className="text-sm sm:text-base truncate pr-3">Hi! Help keep transfers free by supporting development.</span>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/donate" className="rounded-full bg-white/90 text-black text-sm font-semibold px-4 py-1.5 hover:bg-white">$ Donate</Link>
            <button aria-label="Dismiss" onClick={dismiss} className="ml-1 w-7 h-7 grid place-items-center rounded-full bg-white/20 hover:bg-white/30 text-white">✕</button>
          </div>
        </div>
      )}
		  {/* Hero */}
		  <section id="get-started" className="grid gap-5 sm:gap-7">
				{/* <div className="text-center inline-flex items-center gap-2 self-start rounded-full border border-white/10 bg-zinc-900/70 px-3 py-1 text-xs text-zinc-300">
					<span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)]" />
					Revolutionizing Music Management
				</div> */}
				<h1 className="text-4xl sm:text-6xl font-extrabold leading-tight tracking-tight">
					Your Music, <span className="text-[var(--accent)]">Everywhere</span>
				</h1>
				<p className="text-base sm:text-lg text-zinc-300/90 max-w-2xl">
					Seamlessly migrate playlists, discover new music, and curate the perfect soundtrack with our intelligent tools.
				</p>
				{/* <div className="flex flex-wrap items-center gap-3 sm:gap-4">
					<a href="#migrations" className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-black font-semibold shadow-[0_0_16px_rgba(29,185,84,0.45)] hover:brightness-95">
						Explore Products
						<span>→</span>
					</a>
					<a href="#demo" className="inline-flex items-center gap-2 rounded-md border border-white/10 px-4 py-2 text-sm hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors">
						Watch Demo
						<span className="text-[var(--accent)]">▸</span>
					</a>
				</div> */}
				<div className="grid grid-cols-3 max-w-md sm:max-w-none sm:grid-cols-3 gap-6 pt-6 text-center">
					<div>
						<div className="text-2xl sm:text-3xl font-extrabold text-[var(--accent)]">10K+</div>
						<div className="text-xs sm:text-sm text-zinc-300/80">Playlists Migrated</div>
					</div>
					<div>
						<div className="text-2xl sm:text-3xl font-extrabold text-[var(--accent)]">50K+</div>
						<div className="text-xs sm:text-sm text-zinc-300/80">Songs Analyzed</div>
					</div>
					<div>
						<div className="text-2xl sm:text-3xl font-extrabold text-[var(--accent)]">5K+</div>
						<div className="text-xs sm:text-sm text-zinc-300/80">Happy Users</div>
					</div>
				</div>
		  </section>

		  {/* Product Cards */}
		  <section aria-labelledby="products-title" className="grid gap-6">
				<h2 id="products-title" className="text-3xl sm:text-4xl font-extrabold text-center">Powerful Music Tools</h2>
				<p className="text-center text-sm sm:text-base text-zinc-300/90">Three innovative applications to transform how you interact with your music library</p>
				<div className="grid gap-4 sm:grid-cols-3">
					<a href="/documentation?section=Playlist%20Migration" className="relative rounded-lg border border-white/10 bg-zinc-900/60 p-5 hover:border-[var(--accent)] transition-colors">
						<div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 grid place-items-center mb-3">🔁</div>
						<h3 className="text-lg sm:text-xl font-semibold">Playlist Migration</h3>
						<p className="text-sm text-zinc-300/90 mt-1">Move playlists and review every match with a live migration command center.</p>
						<ul className="mt-3 space-y-1 text-sm text-zinc-300/90">
							<li>✦ Cross‑platform compatibility</li>
							<li>✦ Batch migration</li>
							<li>✦ Confidence analytics and retry prep</li>
						</ul>
						<div className="mt-4 inline-flex items-center gap-2 text-[var(--accent)] font-semibold">Learn More <span>→</span></div>
					</a>
					<a href="/documentation?section=Playlist%20Curator" className="relative rounded-lg border border-white/10 bg-zinc-900/60 p-5 hover:border-[var(--accent)] transition-colors">
						<span className="absolute right-3 top-3 text-[10px] uppercase tracking-wide bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full px-2 py-0.5">Coming soon</span>
						<div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 grid place-items-center mb-3">🎵</div>
						<h3 className="text-lg sm:text-xl font-semibold">Playlist Curator</h3>
						<p className="text-sm text-zinc-300/90 mt-1">AI-powered curation that learns your taste and builds perfect mixes.</p>
						<ul className="mt-3 space-y-1 text-sm text-zinc-300/90">
							<li>✦ Smart recommendations</li>
							<li>✦ Mood-based playlists</li>
							<li>✦ Genre blending</li>
						</ul>
						<div className="mt-4 inline-flex items-center gap-2 text-[var(--accent)] font-semibold">Learn More <span>→</span></div>
					</a>
					<a href="/documentation?section=Song%20Finder" className="relative rounded-lg border border-white/10 bg-zinc-900/60 p-5 hover:border-[var(--accent)] transition-colors">
						<span className="absolute right-3 top-3 text-[10px] uppercase tracking-wide bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full px-2 py-0.5">Coming soon</span>
						<div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 grid place-items-center mb-3">🔎</div>
						<h3 className="text-lg sm:text-xl font-semibold">Song Similarity Finder</h3>
						<p className="text-sm text-zinc-300/90 mt-1">Discover new music based on audio features and characteristics.</p>
						<ul className="mt-3 space-y-1 text-sm text-zinc-300/90">
							<li>✦ Audio analysis</li>
							<li>✦ Similar artist discovery</li>
							<li>✦ Recommendation engine</li>
						</ul>
						<div className="mt-4 inline-flex items-center gap-2 text-[var(--accent)] font-semibold">Learn More <span>→</span></div>
					</a>
				</div>
		  </section>

		  {/* Highlights strip */}
		  <section className="grid place-items-center">
				<div className="w-full max-w-3xl rounded-xl border border-white/10 bg-zinc-900/60 px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
					<div className="flex items-center justify-center gap-2 text-sm sm:text-base"><span>⚡</span>Lightning Fast</div>
					<div className="flex items-center justify-center gap-2 text-sm sm:text-base"><span>🔒</span>Secure & Private</div>
					<div className="flex items-center justify-center gap-2 text-sm sm:text-base"><span>🎧</span>Music Focused</div>
				</div>
		  </section>
    </div>
  );
}
