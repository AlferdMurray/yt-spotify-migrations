import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import HeaderRight from "./_components/HeaderRight";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Playlist Portals • Spotify & YouTube Tools",
  description:
    "Migrate YouTube/Spotify playlists to Spotify, curate playlists, and find song similarities.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider>
        <header className="sticky top-0 z-50">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3">
            <div className="h-14 flex items-center justify-between rounded-full border border-white/10 bg-black/50 supports-[backdrop-filter]:bg-black/30 backdrop-blur px-3 sm:px-4 shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_8px_30px_rgba(0,0,0,0.45)]">
              <Link href="/" className="flex items-center gap-2">
                <img src="/logo.png" alt="Playlist Portals" width={28} height={28} />
                <span className="text-sm sm:text-base font-semibold tracking-wide bg-gradient-to-r from-zinc-400 to-white bg-clip-text text-transparent">PlayPortals</span>
              </Link>
              <nav className="hidden sm:flex items-center gap-6">
                <div className="relative group">
                  <button className="text-sm sm:text-base font-medium hover:text-[var(--accent)] transition-colors">
                    Products
                  </button>
                  <div className="invisible opacity-0 group-hover:visible group-hover:opacity-100 transition-all duration-150 absolute right-0 mt-2 min-w-60 rounded-md border border-white/10 bg-zinc-900/90 backdrop-blur shadow-xl">
                    <div className="p-2">
                      <Link href="/login" className="block rounded px-3 py-2 hover:bg-white/5">
                        <div className="text-[var(--accent)] font-semibold">Playlist Migration</div>
                        <div className="text-xs text-zinc-300/80">YouTube ↦ Spotify, Spotify ↦ Spotify</div>
                      </Link>
                      <Link href="/#curator" className="block rounded px-3 py-2 hover:bg-white/5">
                        <div className="text-[var(--accent)] font-semibold">Playlist Curator</div>
                        <div className="text-xs text-zinc-300/80">Smart suggestions and vibe controls</div>
                      </Link>
                      <Link href="/#similarity" className="block rounded px-3 py-2 hover:bg-white/5">
                        <div className="text-[var(--accent)] font-semibold">Song Similarity Finder</div>
                        <div className="text-xs text-zinc-300/80">Discover tracks that match the mood</div>
                      </Link>
                    </div>
                  </div>
                </div>
                <Link href="/#about" className="text-sm sm:text-base hover:text-[var(--accent)]">About</Link>
                <Link href="/documentation" className="text-sm sm:text-base hover:text-[var(--accent)]">Docs</Link>
              </nav>
              <HeaderRight />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16">
          {children}
        </main>
        <footer className="border-t border-white/10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 grid gap-8 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2">
              <img src="/logo.png" alt="Playlist Portals" width={28} height={28} />
              <span className="text-sm sm:text-base font-semibold tracking-wide bg-gradient-to-r from-zinc-400 to-white bg-clip-text text-transparent">PlayPortals</span>
              </div>
              <p className="mt-3 text-sm text-zinc-300/90 max-w-sm">
                Revolutionizing how you manage, discover, and enjoy your music across platforms.
              </p>
              <div className="mt-3 flex items-center gap-3 text-xl">
                <a href="#" aria-label="GitHub">🐙</a>
                <a href="#" aria-label="Twitter">🐦</a>
                <a href="#" aria-label="Email">✉️</a>
              </div>
            </div>
            <div>
              <div className="text-sm font-semibold mb-3">Products</div>
              <ul className="space-y-2 text-sm">
                <li><Link href="/login" className="hover:text-[var(--accent)]">Playlist Migration</Link></li>
                <li><Link href="/#curator" className="hover:text-[var(--accent)]">Playlist Curator</Link></li>
                <li><Link href="/#similarity" className="hover:text-[var(--accent)]">Similarity Finder</Link></li>
              </ul>
            </div>
            <div>
              <div className="text-sm font-semibold mb-3">Company</div>
              <ul className="space-y-2 text-sm">
                <li><Link href="/#about" className="hover:text-[var(--accent)]">About</Link></li>
                <li><Link href="/#contact" className="hover:text-[var(--accent)]">Contact</Link></li>
                <li><a href="#" className="hover:text-[var(--accent)]">Privacy</a></li>
                <li><a href="#" className="hover:text-[var(--accent)]">Terms</a></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-white/10 py-6 text-center text-xs text-zinc-400">
            <span>© {new Date().getFullYear()} Playlist Portals. Built with passion for music lovers.</span>
          </div>
        </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
