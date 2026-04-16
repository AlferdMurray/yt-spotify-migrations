"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useSearchParams } from "next/navigation";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "prismjs/themes/prism-tomorrow.css"; // code block theme

const initialDocs: Record<string, string> = {
  "Playlist Migration": `# Playlist Migration\n\nA production-ready pipeline to migrate playlists from YouTube → Spotify with progress reporting, duplicate handling, robust error recovery, and a new Migration Command Center for review.\n\n---\n\n## Overview\n- **Source → Target**: YouTube → Spotify (Spotify → Spotify also supported within the app UI)\n- **Status updates**: Real-time via Server-Sent Events (SSE)\n- **Safety**: Idempotent inserts, duplicate filtering, partial retries\n- **Review layer**: Match confidence scoring, unresolved-track spotlight, and playlist health analytics\n\n## Prerequisites\n- Spotify app credentials (Client ID/Secret) and redirect URIs\n- Google OAuth client for YouTube Readonly scope\n- Your user account connected in the app\n\n## Authentication Flow (High level)\n1. User clicks Connect for Source and Target\n2. OAuth popup returns an authorization \`code\` to the app\n3. The app stores ephemeral codes locally and starts migration\n\n## Migration Flow\n1. Fetch user playlists from source\n2. For each selected playlist:\n   - Fetch all tracks (paginated)\n   - Normalize metadata (title, artists, thumbnails)\n   - Filter duplicates\n   - Search Spotify with multiple cleaned query variants\n   - Score the best candidate by title and artist overlap\n   - Create/append on target\n3. Stream progress via SSE: playlist start, per-track update, playlist complete\n\n## Migration Command Center\n- **Playlist hotspots**: Quickly spot which playlists still have unresolved tracks.\n- **Track radar**: Filter by actionable, misses, low confidence, or completed items.\n- **Confidence analytics**: Review the average confidence for YouTube → Spotify matches.\n- **CSV export**: Download the latest migration report for manual review or debugging.\n- **Retry prep**: One click to reselect unresolved tracks before rerunning a migration.\n\n## API Endpoints\n- \`POST /api/getUserYtPlaylists\` — Fetch playlists and tracks for YouTube\n- \`POST /api/migrateYtPlaylists\` — Start migration and stream progress events\n- \`POST /api/getMigrationInsights\` — Build the Command Center report\n- \`GET  /api/migration-events\` — SSE event source for UI updates\n\n## Example\n\n\`\`\`ts
await fetch('/api/migrateYtPlaylists', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userId, selectedPlaylistIds, sourceCode, targetCode })
});
\`\`\`\n\n## Troubleshooting\n- Ensure both source and target tokens are valid and not expired\n- Check console logs for playlist/track-level errors\n- Re-run migration; completed tracks will be skipped\n- Use the Command Center filters to isolate low-confidence or failed tracks before retrying\n\n## FAQ\n**Does it keep playlist order?**  Yes, we preserve order when possible.\n\n**What about private playlists?**  Allowed if your OAuth scopes include access.\n`,
  "Playlist Curator": `# Playlist Curator (Coming Soon)\n\nAn AI-powered system that learns your taste and proposes cohesive mixes.\n\n## Planned Capabilities\n- Smart seed selection and diversification\n- Mood + energy sliders\n- Duplicate and fatigue prevention\n\n> Follow updates in the changelog.`,
  "Song Finder": `# Song Similarity Finder (Coming Soon)\n\nDiscover music using audio similarity and rich metadata features.\n\n## Planned Capabilities\n- Acoustic-feature search (tempo, key, energy)\n- Vector similarity using embeddings\n- Export to new or existing playlists\n\n> Follow updates in the changelog.`,
  "How to get Google creds": `# Get Google (YouTube) OAuth Credentials\n\n1. Go to the [Google Cloud Console](https://console.cloud.google.com/).\n2. Create a project (or select an existing one).\n3. Enable the **YouTube Data API v3**.\n4. Navigate to **APIs & Services → Credentials**.\n5. Click **Create Credentials → OAuth client ID**.\n6. Configure **Authorized redirect URI** to:\n   - \`${process.env.NEXT_PUBLIC_YT_REDIRECTURI || 'https://yourapp.com/redirect'}\`\n7. Open **OAuth consent screen → User type (External)** and add the correct email addresses under **Test users** (User management). Only these emails can authorize during development.\n8. Copy **Client ID** and **Client Secret** and paste them in the app under YouTube source.\n\n> Scope used: \`https://www.googleapis.com/auth/youtube.readonly\``,
  "How to get Spotify creds": `# Get Spotify App Credentials\n\n1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard/).\n2. Click **Create App**.\n3. Add a **Redirect URI**:\n   - \`${process.env.NEXT_PUBLIC_REDIRECTURI || 'https://yourapp.com/spotifyRedirect'}\`\n4. Go to **User Management** and add the email addresses of users who will access the app in development (must match their Spotify account emails).\n5. Save and copy the **Client ID** and **Client Secret**.\n6. Use these for both Source and Target accounts in the app.\n\n## Required Scopes\n- \`playlist-modify-public\`\n- \`playlist-modify-private\`\n- \`user-library-read\`\n- \`user-read-email\`\n\n## Troubleshooting\n- Redirect URI mismatch → ensure the URI in Dashboard exactly matches the one in your environment.\n- Invalid client → verify you pasted the right credentials and didn\'t include extra spaces.`
};

function DocsInner() {
  const navItems = useMemo(() => [
    { type: 'item', key: 'Playlist Migration' },
    { type: 'item', key: 'Playlist Curator' },
    { type: 'item', key: 'Song Finder' },
    { type: 'label', label: 'How to guides' },
    { type: 'item', key: 'How to get Google creds' },
    { type: 'item', key: 'How to get Spotify creds' },
  ], []);
  const sections = useMemo(() => navItems.filter((n: any) => n.type === 'item').map((n: any) => n.key), [navItems]);
  const params = useSearchParams();
  const [active, setActive] = useState<string>(sections[0]);

  // Sync active section with ?section= query param
  useEffect(() => {
    const q = params.get("section");
    if (q) {
      const match = sections.find((s) => s.toLowerCase() === q.toLowerCase());
      if (match) setActive(match);
    }
  }, [params, sections]);

  const activeDoc = useMemo(() => initialDocs[active] || '', [active]);

  return (
    <div className="mx-auto max-w-6xl">
      {/* Sticky subheader below the main site header */}
      <div className="sticky top-16 z-30 border-b border-white/10 bg-black/50 supports-[backdrop-filter]:bg-black/30 backdrop-blur">
        {/* <div className="px-4 sm:px-0 h-12 flex items-center justify-between">
          <div className="text-sm text-zinc-300/90">Documentation</div>
          <div className="text-sm text-zinc-400">{active}</div>
        </div> */}
      </div>

      <div className="px-4 sm:px-0 grid gap-6 sm:grid-cols-[240px_minmax(0,1fr)] mt-4">
        <aside className="rounded-xl border border-white/10 bg-black/30 p-3 h-max sticky top-28">
          <nav className="space-y-1">
            {navItems.map((n: any) => {
              if (n.type === 'label') {
                return (
                  <div key={n.label} className="pt-2 mt-2 border-t border-white/10">
                    <div className="px-3 pt-2 text-[10px] uppercase tracking-wider text-zinc-400">{n.label}</div>
                  </div>
                );
              }
              const s = n.key;
              return (
                <button
                  key={s}
                  className={`w-full text-left rounded-md px-3 py-2 text-sm hover:bg-white/5 flex items-center justify-between ${active === s ? "bg-white/10" : ""}`}
                  onClick={() => setActive(s)}
                >
                  <span>{s}</span>
                </button>
              );
            })}
          </nav>
        </aside>
        <section className="rounded-xl border border-white/10 bg-zinc-900/70 p-5 min-h-[60vh] overflow-x-auto">
          <div className="prose prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
              {activeDoc}
            </ReactMarkdown>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function DocumentationPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 sm:px-0 py-8 text-sm text-zinc-400">Loading documentation…</div>}>
      <DocsInner />
    </Suspense>
  );
}


