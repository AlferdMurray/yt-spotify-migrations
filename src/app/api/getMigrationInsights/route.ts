import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { UserSpotifyPlaylistMigrationMapping } from '@/models/UserSpotifyPlaylistMigrationMapping';
import { UserSpotifyTrackMigrationMapping } from '@/models/UserSpotifyTrackMigrationMapping';
import { UserYtPlaylistMigrationMapping } from '@/models/UserYtPlaylistMigrationMapping';
import { UserYtTrackMigrationMapping } from '@/models/UserYtTrackMigrationMapping';
import {
  isActionableStatus,
  isLowConfidenceTrack,
  safeAverage,
  type MigrationInsightPlaylist,
  type MigrationInsightTrack,
  type MigrationInsightsResponse,
  type MigrationInsightsSummary,
  type MigrationMode,
  type MigrationTrackStatus,
} from '@/lib/migrationInsightsShared';

interface RequestBody {
  userId: string;
  mode: MigrationMode;
}

function toCompletionRate(completedTracks: number, totalTracks: number): number {
  if (totalTracks === 0) {
    return 0;
  }

  return Math.round((completedTracks / totalTracks) * 100);
}

function parseArtists(value?: string | null): string[] {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0) : [];
  } catch {
    return [value];
  }
}

function sortTracks(tracks: MigrationInsightTrack[]): MigrationInsightTrack[] {
  const statusPriority: Record<MigrationTrackStatus, number> = {
    failed: 0,
    not_found: 1,
    in_progress: 2,
    pending: 3,
    completed: 4,
  };

  return tracks.sort((left, right) => {
    const leftPriority = statusPriority[left.status];
    const rightPriority = statusPriority[right.status];

    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }

    const leftConfidence = typeof left.matchConfidence === 'number' ? left.matchConfidence : 101;
    const rightConfidence = typeof right.matchConfidence === 'number' ? right.matchConfidence : 101;

    if (leftConfidence !== rightConfidence) {
      return leftConfidence - rightConfidence;
    }

    return left.sourceName.localeCompare(right.sourceName);
  });
}

function buildSummary(playlists: MigrationInsightPlaylist[], tracks: MigrationInsightTrack[]): MigrationInsightsSummary {
  return {
    totalPlaylists: playlists.length,
    totalTracks: tracks.length,
    completedTracks: tracks.filter((track) => track.status === 'completed').length,
    pendingTracks: tracks.filter((track) => track.status === 'pending').length,
    inProgressTracks: tracks.filter((track) => track.status === 'in_progress').length,
    failedTracks: tracks.filter((track) => track.status === 'failed').length,
    notFoundTracks: tracks.filter((track) => track.status === 'not_found').length,
    actionableTracks: tracks.filter((track) => isActionableStatus(track.status)).length,
    lowConfidenceTracks: tracks.filter((track) => isLowConfidenceTrack(track.matchConfidence)).length,
    averageConfidence: safeAverage(tracks.map((track) => track.matchConfidence)),
  };
}

async function buildSpotifyInsights(userId: string): Promise<MigrationInsightsResponse> {
  const [playlists, tracks] = await Promise.all([
    UserSpotifyPlaylistMigrationMapping.find({ userId }).lean(),
    UserSpotifyTrackMigrationMapping.find({ userId }).lean(),
  ]);

  const trackRows: MigrationInsightTrack[] = tracks.map((track) => ({
    id: track.spotifyTrackId,
    playlistId: track.spotifyPlaylistId,
    playlistName: playlists.find((playlist) => playlist.spotifyPlaylistId === track.spotifyPlaylistId)?.playlistName || 'Unknown playlist',
    sourceName: track.trackName,
    sourceArtists: [],
    sourceUrl: track.trackUrl,
    sourceThumbnail: track.thumbnail,
    status: track.migrationStatus,
    migrationAttempts: 0,
    lastMigrationAttempt: null,
  }));

  const playlistRows: MigrationInsightPlaylist[] = playlists.map((playlist) => {
    const playlistTracks = trackRows.filter((track) => track.playlistId === playlist.spotifyPlaylistId);
    const completedTracks = playlistTracks.filter((track) => track.status === 'completed').length;
    const pendingTracks = playlistTracks.filter((track) => track.status === 'pending').length;
    const inProgressTracks = playlistTracks.filter((track) => track.status === 'in_progress').length;
    const failedTracks = playlistTracks.filter((track) => track.status === 'failed').length;
    const notFoundTracks = playlistTracks.filter((track) => track.status === 'not_found').length;
    const actionableTracks = playlistTracks.filter((track) => isActionableStatus(track.status)).length;

    return {
      id: playlist.spotifyPlaylistId,
      name: playlist.playlistName,
      thumbnail: playlist.thumbnail,
      totalTracks: playlistTracks.length,
      completedTracks,
      pendingTracks,
      inProgressTracks,
      failedTracks,
      notFoundTracks,
      actionableTracks,
      lowConfidenceTracks: 0,
      completionRate: toCompletionRate(completedTracks, playlistTracks.length),
      averageConfidence: null,
    };
  }).sort((left, right) => right.actionableTracks - left.actionableTracks || left.name.localeCompare(right.name));

  return {
    mode: 'spotify-to-spotify',
    summary: buildSummary(playlistRows, trackRows),
    playlists: playlistRows,
    tracks: sortTracks(trackRows),
    generatedAt: new Date().toISOString(),
  };
}

async function buildYtInsights(userId: string): Promise<MigrationInsightsResponse> {
  const [playlists, tracks] = await Promise.all([
    UserYtPlaylistMigrationMapping.find({ userId }).lean(),
    UserYtTrackMigrationMapping.find({ userId }).lean(),
  ]);

  const trackRows: MigrationInsightTrack[] = tracks.map((track) => ({
    id: track.sourceYtTrackId,
    playlistId: track.ytPlaylistId,
    playlistName: playlists.find((playlist) => playlist.ytPlaylistId === track.ytPlaylistId)?.playlistName || 'Unknown playlist',
    sourceName: track.sourceYtTrackName,
    sourceArtists: track.sourceYtArtistName ? [track.sourceYtArtistName] : [],
    sourceUrl: track.sourceYtTrackUrl,
    sourceThumbnail: track.sourceYtTrackThumbnail,
    status: track.migrationStatus,
    targetName: track.targetSpotifyTrackName,
    targetArtists: parseArtists(track.targetSpotifyArtists),
    targetUrl: track.targetSpotifyTrackUrl,
    targetThumbnail: track.targetSpotifyTrackThumbnail,
    searchQuery: track.searchQuery,
    matchConfidence: track.matchConfidence,
    matchStrategy: track.matchStrategy,
    matchNotes: track.matchNotes,
    migrationAttempts: track.migrationAttempts,
    lastMigrationAttempt: track.lastMigrationAttempt ? new Date(track.lastMigrationAttempt).toISOString() : null,
  }));

  const playlistRows: MigrationInsightPlaylist[] = playlists.map((playlist) => {
    const playlistTracks = trackRows.filter((track) => track.playlistId === playlist.ytPlaylistId);
    const completedTracks = playlistTracks.filter((track) => track.status === 'completed').length;
    const pendingTracks = playlistTracks.filter((track) => track.status === 'pending').length;
    const inProgressTracks = playlistTracks.filter((track) => track.status === 'in_progress').length;
    const failedTracks = playlistTracks.filter((track) => track.status === 'failed').length;
    const notFoundTracks = playlistTracks.filter((track) => track.status === 'not_found').length;
    const actionableTracks = playlistTracks.filter((track) => isActionableStatus(track.status)).length;
    const lowConfidenceTracks = playlistTracks.filter((track) => isLowConfidenceTrack(track.matchConfidence)).length;

    return {
      id: playlist.ytPlaylistId,
      name: playlist.playlistName,
      thumbnail: playlist.thumbnail,
      targetUrl: playlist.targetSpotifyPlaylistUrl,
      totalTracks: playlistTracks.length,
      completedTracks,
      pendingTracks,
      inProgressTracks,
      failedTracks,
      notFoundTracks,
      actionableTracks,
      lowConfidenceTracks,
      completionRate: toCompletionRate(completedTracks, playlistTracks.length),
      averageConfidence: safeAverage(playlistTracks.map((track) => track.matchConfidence)),
    };
  }).sort((left, right) => right.actionableTracks - left.actionableTracks || right.lowConfidenceTracks - left.lowConfidenceTracks || left.name.localeCompare(right.name));

  return {
    mode: 'yt-to-spotify',
    summary: buildSummary(playlistRows, trackRows),
    playlists: playlistRows,
    tracks: sortTracks(trackRows),
    generatedAt: new Date().toISOString(),
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as RequestBody;

    if (!body.userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    if (body.mode !== 'spotify-to-spotify' && body.mode !== 'yt-to-spotify') {
      return NextResponse.json({ error: 'mode must be spotify-to-spotify or yt-to-spotify' }, { status: 400 });
    }

    await connectToDatabase();

    const insights = body.mode === 'yt-to-spotify'
      ? await buildYtInsights(body.userId)
      : await buildSpotifyInsights(body.userId);

    return NextResponse.json(insights);
  } catch (error) {
    console.error('Error building migration insights:', error);
    return NextResponse.json(
      {
        error: 'Failed to build migration insights',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
