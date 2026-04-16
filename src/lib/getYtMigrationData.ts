import { UserYtPlaylistMigrationMapping } from '@/models/UserYtPlaylistMigrationMapping';
import { UserYtTrackMigrationMapping } from '@/models/UserYtTrackMigrationMapping';

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;
  status: 'pending' | 'completed' | 'not_found';
  sourceYtArtistName?: string;
  targetTrackName?: string;
  targetTrackUrl?: string;
  targetTrackArtists?: string[];
  targetTrackAlbum?: string;
  targetTrackThumbnail?: string;
  searchQuery?: string;
  matchConfidence?: number | null;
}

interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  thumbnail: string;
  tracks: PlaylistTrack[];
}

// Helper function to map database migration status to frontend status
function mapYtMigrationStatus(migrationStatus: string): 'pending' | 'completed' | 'not_found' {
  switch (migrationStatus) {
    case 'completed':
      return 'completed';
    case 'failed':
    case 'not_found':
      return 'not_found';
    case 'pending':
    case 'in_progress':
    default:
      return 'pending';
  }
}

function parseSpotifyArtists(artists?: string | null): string[] {
  if (!artists) {
    return [];
  }

  try {
    const parsed = JSON.parse(artists);
    return Array.isArray(parsed) ? parsed.filter((artist): artist is string => typeof artist === 'string') : [];
  } catch (error) {
    console.warn('Failed to parse Spotify artists for migration track:', error);
    return [];
  }
}

export async function getExistingYtMigrationData(userId: string): Promise<{
  hasData: boolean;
  playlists: PlaylistSummary[];
}> {
  try {
    // Check if user has any YouTube playlist migration data
    const existingPlaylists = await UserYtPlaylistMigrationMapping.find(
      { userId },
      { 
        ytPlaylistId: 1, 
        playlistName: 1, 
        trackCount: 1, 
        thumbnail: 1 
      }
    ).lean();

    if (existingPlaylists.length === 0) {
      return { hasData: false, playlists: [] };
    }

    // Get all tracks for these playlists
    const playlistIds = existingPlaylists.map(p => p.ytPlaylistId);
    const existingTracks = await UserYtTrackMigrationMapping.find(
      { userId, ytPlaylistId: { $in: playlistIds } },
      {
        ytPlaylistId: 1,
        sourceYtTrackId: 1,
        sourceYtTrackName: 1,
        sourceYtTrackUri: 1,
        sourceYtTrackUrl: 1,
        sourceYtTrackThumbnail: 1,
        sourceYtArtistName: 1,
        migrationStatus: 1,
        targetSpotifyTrackName: 1,
        targetSpotifyTrackUrl: 1,
        targetSpotifyTrackThumbnail: 1,
        targetSpotifyArtists: 1,
        targetSpotifyAlbum: 1,
        searchQuery: 1,
        matchConfidence: 1
      }
    ).lean();

    // Group tracks by playlist
    const tracksByPlaylist: Record<string, PlaylistTrack[]> = {};
    existingTracks.forEach(track => {
      if (!tracksByPlaylist[track.ytPlaylistId]) {
        tracksByPlaylist[track.ytPlaylistId] = [];
      }
      tracksByPlaylist[track.ytPlaylistId].push({
        id: track.sourceYtTrackId,
        name: track.sourceYtTrackName,
        uri: track.sourceYtTrackUri,
        trackUrl: track.sourceYtTrackUrl,
        thumbnail: track.sourceYtTrackThumbnail,
        status: mapYtMigrationStatus(track.migrationStatus),
        sourceYtArtistName: track.sourceYtArtistName || undefined,
        targetTrackName: track.targetSpotifyTrackName || undefined,
        targetTrackUrl: track.targetSpotifyTrackUrl || undefined,
        targetTrackArtists: parseSpotifyArtists(track.targetSpotifyArtists),
        targetTrackAlbum: track.targetSpotifyAlbum || undefined,
        targetTrackThumbnail: track.targetSpotifyTrackThumbnail || undefined,
        searchQuery: track.searchQuery || undefined,
        matchConfidence: typeof track.matchConfidence === 'number' ? track.matchConfidence : null
      });
    });

    // Format data to match the expected PlaylistSummary structure
    const playlists: PlaylistSummary[] = existingPlaylists.map(playlist => ({
      id: playlist.ytPlaylistId,
      name: playlist.playlistName,
      trackCount: playlist.trackCount,
      thumbnail: playlist.thumbnail,
      tracks: tracksByPlaylist[playlist.ytPlaylistId] || []
    }));

    console.log(`Found existing YouTube migration data for user ${userId}:`, {
      playlistCount: playlists.length,
      totalTracks: playlists.reduce((sum, p) => sum + p.tracks.length, 0)
    });

    return { hasData: true, playlists };

  } catch (error) {
    console.error('Error fetching existing YouTube migration data:', error);
    return { hasData: false, playlists: [] };
  }
}

// Additional utility function to get migration statistics
export async function getYtMigrationStats(userId: string): Promise<{
  totalPlaylists: number;
  totalTracks: number;
  completedTracks: number;
  pendingTracks: number;
  failedTracks: number;
  migrationProgress: number;
}> {
  try {
    const [playlistCount, trackStats] = await Promise.all([
      UserYtPlaylistMigrationMapping.countDocuments({ userId }),
      UserYtTrackMigrationMapping.aggregate([
        { $match: { userId } },
        {
          $group: {
            _id: '$migrationStatus',
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    const statsByStatus = trackStats.reduce((acc, stat) => {
      acc[stat._id] = stat.count;
      return acc;
    }, {} as Record<string, number>);

    const totalTracks = Object.values<number>(statsByStatus as Record<string, number>)
      .reduce((sum, count) => sum + count, 0);
    const completedTracks = statsByStatus.completed || 0;
    const pendingTracks = (statsByStatus.pending || 0) + (statsByStatus.in_progress || 0);
    const failedTracks = (statsByStatus.failed || 0) + (statsByStatus.not_found || 0);
    
    const migrationProgress = totalTracks > 0 ? Math.round((completedTracks / totalTracks) * 100) : 0 as number;

    return {
      totalPlaylists: playlistCount,
      totalTracks,
      completedTracks,
      pendingTracks,
      failedTracks,
      migrationProgress
    };
  } catch (error) {
    console.error('Error fetching YouTube migration stats:', error);
    return {
      totalPlaylists: 0,
      totalTracks: 0,
      completedTracks: 0,
      pendingTracks: 0,
      failedTracks: 0,
      migrationProgress: 0
    };
  }
}
