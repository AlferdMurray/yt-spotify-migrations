import { UserSpotifyPlaylistMigrationMapping } from '@/models/UserSpotifyPlaylistMigrationMapping';
import { UserSpotifyTrackMigrationMapping } from '@/models/UserSpotifyTrackMigrationMapping';

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;
  status: 'pending' | 'completed' | 'not_found';
}

interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  thumbnail: string;
  tracks: PlaylistTrack[];
}

// Helper function to map database migration status to frontend status
function mapMigrationStatus(migrationStatus: string): 'pending' | 'completed' | 'not_found' {
  switch (migrationStatus) {
    case 'completed':
      return 'completed';
    case 'failed':
      return 'not_found';
    case 'pending':
    case 'in_progress':
    default:
      return 'pending';
  }
}

export async function getExistingMigrationData(userId: string): Promise<{
  hasData: boolean;
  playlists: PlaylistSummary[];
}> {
  try {
    // Check if user has any playlist migration data
    const existingPlaylists = await UserSpotifyPlaylistMigrationMapping.find(
      { userId },
      { 
        spotifyPlaylistId: 1, 
        playlistName: 1, 
        trackCount: 1, 
        thumbnail: 1 
      }
    ).lean();

    if (existingPlaylists.length === 0) {
      return { hasData: false, playlists: [] };
    }

    // Get all tracks for these playlists
    const playlistIds = existingPlaylists.map(p => p.spotifyPlaylistId);
    const existingTracks = await UserSpotifyTrackMigrationMapping.find(
      { userId, spotifyPlaylistId: { $in: playlistIds } },
      {
        spotifyPlaylistId: 1,
        spotifyTrackId: 1,
        trackName: 1,
        trackUri: 1,
        trackUrl: 1,
        thumbnail: 1,
        migrationStatus: 1
      }
    ).lean();

    // Group tracks by playlist
    const tracksByPlaylist: Record<string, PlaylistTrack[]> = {};
    existingTracks.forEach(track => {
      if (!tracksByPlaylist[track.spotifyPlaylistId]) {
        tracksByPlaylist[track.spotifyPlaylistId] = [];
      }
      tracksByPlaylist[track.spotifyPlaylistId].push({
        id: track.spotifyTrackId,
        name: track.trackName,
        uri: track.trackUri,
        trackUrl: track.trackUrl,
        thumbnail: track.thumbnail,
        status: mapMigrationStatus(track.migrationStatus)
      });
    });

    // Format data to match the expected PlaylistSummary structure
    const playlists: PlaylistSummary[] = existingPlaylists.map(playlist => ({
      id: playlist.spotifyPlaylistId,
      name: playlist.playlistName,
      trackCount: playlist.trackCount,
      thumbnail: playlist.thumbnail,
      tracks: tracksByPlaylist[playlist.spotifyPlaylistId] || []
    }));

    return { hasData: true, playlists };

  } catch (error) {
    console.error('Error fetching existing migration data:', error);
    return { hasData: false, playlists: [] };
  }
}
