export type MigrationMode = "spotify-to-spotify" | "yt-to-spotify";

export type MigrationTrackStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "failed"
  | "not_found";

export const LOW_CONFIDENCE_THRESHOLD = 70;

export interface MigrationInsightsSummary {
  totalPlaylists: number;
  totalTracks: number;
  completedTracks: number;
  pendingTracks: number;
  inProgressTracks: number;
  failedTracks: number;
  notFoundTracks: number;
  actionableTracks: number;
  lowConfidenceTracks: number;
  averageConfidence: number | null;
}

export interface MigrationInsightTrack {
  id: string;
  playlistId: string;
  playlistName: string;
  sourceName: string;
  sourceArtists: string[];
  sourceUrl: string;
  sourceThumbnail: string;
  status: MigrationTrackStatus;
  targetName?: string | null;
  targetArtists?: string[];
  targetUrl?: string | null;
  targetThumbnail?: string | null;
  searchQuery?: string | null;
  matchConfidence?: number | null;
  matchStrategy?: string | null;
  matchNotes?: string | null;
  migrationAttempts?: number;
  lastMigrationAttempt?: string | null;
}

export interface MigrationInsightPlaylist {
  id: string;
  name: string;
  thumbnail: string;
  targetUrl?: string | null;
  totalTracks: number;
  completedTracks: number;
  pendingTracks: number;
  inProgressTracks: number;
  failedTracks: number;
  notFoundTracks: number;
  actionableTracks: number;
  lowConfidenceTracks: number;
  completionRate: number;
  averageConfidence: number | null;
}

export interface MigrationInsightsResponse {
  mode: MigrationMode;
  summary: MigrationInsightsSummary;
  playlists: MigrationInsightPlaylist[];
  tracks: MigrationInsightTrack[];
  generatedAt: string;
}

export function isActionableStatus(status: MigrationTrackStatus): boolean {
  return status === "pending" || status === "in_progress" || status === "failed" || status === "not_found";
}

export function isLowConfidenceTrack(confidence?: number | null): boolean {
  return typeof confidence === "number" && confidence > 0 && confidence < LOW_CONFIDENCE_THRESHOLD;
}

export function safeAverage(values: Array<number | null | undefined>): number | null {
  const numericValues = values.filter((value): value is number => typeof value === "number");
  if (numericValues.length === 0) {
    return null;
  }

  const total = numericValues.reduce((sum, value) => sum + value, 0);
  return Math.round(total / numericValues.length);
}

export function formatConfidenceLabel(confidence?: number | null): string {
  if (typeof confidence !== "number") {
    return "No score";
  }

  if (confidence >= 90) {
    return "Excellent";
  }

  if (confidence >= LOW_CONFIDENCE_THRESHOLD) {
    return "Strong";
  }

  if (confidence >= 45) {
    return "Needs review";
  }

  return "Weak";
}
