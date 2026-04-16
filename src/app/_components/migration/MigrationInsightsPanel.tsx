"use client";

import { useMemo } from "react";
import {
  LOW_CONFIDENCE_THRESHOLD,
  formatConfidenceLabel,
  isActionableStatus,
  isLowConfidenceTrack,
  type MigrationInsightTrack,
  type MigrationInsightsResponse,
  type MigrationMode,
} from "@/lib/migrationInsightsShared";

export type InsightFilter =
  | "all"
  | "actionable"
  | "low-confidence"
  | "completed"
  | "not-found";

interface MigrationInsightsPanelProps {
  mode: MigrationMode;
  insights: MigrationInsightsResponse | null;
  loading: boolean;
  filter: InsightFilter;
  searchValue: string;
  onFilterChange: (filter: InsightFilter) => void;
  onSearchChange: (value: string) => void;
  onRefresh: () => void;
  onExport: () => void;
  onSelectActionable: () => void;
}

function MetricCard({
  label,
  value,
  tone,
  subtitle,
}: {
  label: string;
  value: string | number;
  tone: "neutral" | "good" | "warn" | "danger";
  subtitle?: string;
}) {
  const toneClasses =
    tone === "good"
      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-200"
      : tone === "warn"
        ? "border-amber-500/20 bg-amber-500/10 text-amber-200"
        : tone === "danger"
          ? "border-rose-500/20 bg-rose-500/10 text-rose-200"
          : "border-white/10 bg-white/5 text-zinc-100";

  return (
    <div className={`rounded-2xl border p-4 ${toneClasses}`}>
      <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400">{label}</div>
      <div className="mt-2 text-2xl font-black">{value}</div>
      {subtitle ? <div className="mt-1 text-xs text-zinc-300/80">{subtitle}</div> : null}
    </div>
  );
}

function TrackSpotlight({ track }: { track: MigrationInsightTrack }) {
  const confidence = typeof track.matchConfidence === "number" ? track.matchConfidence : null;
  const barWidth = confidence === null ? 0 : `${Math.max(8, confidence)}%`;
  const statusTone =
    track.status === "completed"
      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-200"
      : track.status === "in_progress"
        ? "bg-sky-500/15 border-sky-500/30 text-sky-200"
        : track.status === "failed"
          ? "bg-rose-500/15 border-rose-500/30 text-rose-200"
          : track.status === "not_found"
            ? "bg-orange-500/15 border-orange-500/30 text-orange-200"
            : "bg-amber-500/15 border-amber-500/30 text-amber-200";

  return (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
      <div className="flex items-start gap-3">
        <div className="h-12 w-12 overflow-hidden rounded-xl bg-white/5">
          {track.sourceThumbnail ? (
            <img src={track.sourceThumbnail} alt={track.sourceName} className="h-12 w-12 object-cover" />
          ) : (
            <div className="grid h-12 w-12 place-items-center text-lg">♪</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="truncate text-sm font-semibold">{track.sourceName}</div>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] ${statusTone}`}>
              {track.status.replace("_", " ")}
            </span>
          </div>
          <div className="mt-1 text-xs text-zinc-400">
            {track.playlistName}
            {track.sourceArtists.length > 0 ? ` • ${track.sourceArtists.join(", ")}` : ""}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">Spotify match</div>
              <div className="mt-1 truncate text-sm text-zinc-200">
                {track.targetName || "No target track locked in yet"}
              </div>
              <div className="truncate text-xs text-zinc-400">
                {track.targetArtists && track.targetArtists.length > 0 ? track.targetArtists.join(", ") : track.matchNotes || "No diagnostics yet"}
              </div>
              {track.searchQuery ? (
                <div className="mt-1 truncate text-[11px] text-zinc-500">query: {track.searchQuery}</div>
              ) : null}
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-zinc-500">
                <span>Confidence</span>
                <span>{confidence === null ? "n/a" : `${confidence}%`}</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-white/10">
                <div
                  className={`h-2 rounded-full ${confidence !== null && confidence >= LOW_CONFIDENCE_THRESHOLD ? "bg-emerald-400" : "bg-amber-400"}`}
                  style={{ width: barWidth }}
                />
              </div>
              <div className="mt-2 text-xs text-zinc-300/80">{formatConfidenceLabel(confidence)}</div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-400">
            {track.sourceUrl ? (
              <a href={track.sourceUrl} target="_blank" rel="noreferrer" className="hover:text-[var(--accent)]">
                Open source
              </a>
            ) : null}
            {track.targetUrl ? (
              <a href={track.targetUrl} target="_blank" rel="noreferrer" className="hover:text-[var(--accent)]">
                Open Spotify
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function MigrationInsightsPanel({
  mode,
  insights,
  loading,
  filter,
  searchValue,
  onFilterChange,
  onSearchChange,
  onRefresh,
  onExport,
  onSelectActionable,
}: MigrationInsightsPanelProps) {
  const filteredTracks = useMemo(() => {
    if (!insights) {
      return [];
    }

    const normalizedQuery = searchValue.trim().toLowerCase();

    return insights.tracks.filter((track) => {
      const matchesFilter =
        filter === "all"
          ? true
          : filter === "actionable"
            ? isActionableStatus(track.status)
            : filter === "completed"
              ? track.status === "completed"
              : filter === "not-found"
                ? track.status === "not_found" || track.status === "failed"
                : isLowConfidenceTrack(track.matchConfidence);

      if (!matchesFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const haystack = [
        track.sourceName,
        track.playlistName,
        track.sourceArtists.join(" "),
        track.targetName || "",
        track.targetArtists?.join(" ") || "",
        track.searchQuery || "",
      ].join(" ").toLowerCase();

      return haystack.includes(normalizedQuery);
    });
  }, [filter, insights, searchValue]);

  const filterCounts = useMemo(() => {
    if (!insights) {
      return {
        all: 0,
        actionable: 0,
        completed: 0,
        lowConfidence: 0,
        notFound: 0,
      };
    }

    return {
      all: insights.tracks.length,
      actionable: insights.summary.actionableTracks,
      completed: insights.summary.completedTracks,
      lowConfidence: insights.summary.lowConfidenceTracks,
      notFound: insights.summary.notFoundTracks + insights.summary.failedTracks,
    };
  }, [insights]);

  const hotspots = useMemo(() => (insights?.playlists || []).slice(0, 4), [insights]);

  return (
    <section className="rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(29,185,84,0.18),transparent_32%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.18),transparent_28%),rgba(6,6,6,0.86)] p-5 shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-zinc-300">
            Migration Command Center
          </div>
          <h2 className="mt-3 text-2xl font-black tracking-tight text-white">
            {mode === "yt-to-spotify" ? "Match confidence, misses, and playlist health" : "Playlist progress and retry hotspots"}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-zinc-300/85">
            See what landed cleanly, which tracks still need attention, and where the weakest matches are before you trust the migration.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSelectActionable}
            className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium hover:border-[var(--accent)]"
          >
            Select unresolved
          </button>
          <button
            type="button"
            onClick={onExport}
            className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium hover:border-[var(--accent)]"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-black hover:brightness-95"
          >
            {loading ? "Refreshing..." : "Refresh report"}
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Tracks" value={insights?.summary.totalTracks || 0} tone="neutral" subtitle={`${insights?.summary.totalPlaylists || 0} playlists`} />
        <MetricCard label="Completed" value={insights?.summary.completedTracks || 0} tone="good" subtitle="Landed on target" />
        <MetricCard label="Needs attention" value={insights?.summary.actionableTracks || 0} tone={(insights?.summary.actionableTracks || 0) > 0 ? "warn" : "good"} subtitle="Pending, failed, or not found" />
        <MetricCard label="Low confidence" value={insights?.summary.lowConfidenceTracks || 0} tone={(insights?.summary.lowConfidenceTracks || 0) > 0 ? "warn" : "neutral"} subtitle={mode === "yt-to-spotify" ? `Below ${LOW_CONFIDENCE_THRESHOLD}%` : "Not used in this mode"} />
        <MetricCard label="Avg confidence" value={insights?.summary.averageConfidence == null ? "--" : `${insights.summary.averageConfidence}%`} tone="neutral" subtitle={insights ? `Generated ${new Date(insights.generatedAt).toLocaleTimeString()}` : "No report yet"} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500">Playlist hotspots</div>
            <div className="mt-3 space-y-3">
              {hotspots.length === 0 ? (
                <div className="text-sm text-zinc-400">Fetch playlists or run a migration to generate a report.</div>
              ) : (
                hotspots.map((playlist) => (
                  <div key={playlist.id} className="rounded-xl border border-white/8 bg-white/5 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{playlist.name}</div>
                        <div className="mt-1 text-xs text-zinc-400">
                          {playlist.completedTracks}/{playlist.totalTracks} completed
                          {playlist.lowConfidenceTracks > 0 ? ` • ${playlist.lowConfidenceTracks} low confidence` : ""}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-black text-[var(--accent)]">{playlist.completionRate}%</div>
                        <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">done</div>
                      </div>
                    </div>
                    <div className="mt-3 h-2 rounded-full bg-white/10">
                      <div className="h-2 rounded-full bg-[var(--accent)]" style={{ width: `${playlist.completionRate}%` }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="text-xs uppercase tracking-[0.2em] text-zinc-500">Filters</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <FilterPill active={filter === "all"} onClick={() => onFilterChange("all")} label={`All (${filterCounts.all})`} />
              <FilterPill active={filter === "actionable"} onClick={() => onFilterChange("actionable")} label={`Actionable (${filterCounts.actionable})`} />
              <FilterPill active={filter === "not-found"} onClick={() => onFilterChange("not-found")} label={`Misses (${filterCounts.notFound})`} />
              <FilterPill active={filter === "low-confidence"} onClick={() => onFilterChange("low-confidence")} label={`Low confidence (${filterCounts.lowConfidence})`} />
              <FilterPill active={filter === "completed"} onClick={() => onFilterChange("completed")} label={`Completed (${filterCounts.completed})`} />
            </div>
            <label className="mt-4 block">
              <span className="mb-2 block text-xs uppercase tracking-[0.2em] text-zinc-500">Search</span>
              <input
                value={searchValue}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Track, playlist, artist, query..."
                className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]"
              />
            </label>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-[0.2em] text-zinc-500">Track radar</div>
              <div className="mt-1 text-sm text-zinc-300">
                {filteredTracks.length} tracks in view
              </div>
            </div>
            {loading ? <div className="text-xs text-zinc-500">Refreshing report...</div> : null}
          </div>

          <div className="mt-4 max-h-[38rem] space-y-3 overflow-y-auto pr-1 scrollbar-thin-dark">
            {filteredTracks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/5 p-8 text-center text-sm text-zinc-400">
                Nothing matches this filter yet.
              </div>
            ) : (
              filteredTracks.map((track) => <TrackSpotlight key={`${track.playlistId}-${track.id}`} track={track} />)
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs uppercase tracking-[0.14em] transition ${
        active
          ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
          : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/20"
      }`}
    >
      {label}
    </button>
  );
}
