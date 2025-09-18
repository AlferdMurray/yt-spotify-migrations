import { UserSpotifyPlaylistMigrationMapping } from '@/models/UserSpotifyPlaylistMigrationMapping';
import { UserSpotifyTrackMigrationMapping } from '@/models/UserSpotifyTrackMigrationMapping';
import { connectToDatabase } from '@/lib/mongoose';

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;
}

interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  thumbnail: string;
  tracks: PlaylistTrack[];
}

export async function bulkInsertMigrationData(
  userId: string, 
  playlistSummaries: PlaylistSummary[]
): Promise<{
  playlistsInserted: number;
  tracksInserted: number;
  playlistsDuplicated: number;
  tracksDuplicated: number;
  tracksSkipped: number;
  invalidTracks: number;
}> {
  const playlistDocuments = [];
  const trackDocuments = [];
  let totalTracksSkipped = 0;
  let totalInvalidTracks = 0;

  // Prepare playlist documents
  for (const playlist of playlistSummaries) {
    playlistDocuments.push({
      userId,
      spotifyPlaylistId: playlist.id,
      playlistName: playlist.name,
      trackCount: playlist.trackCount,
      thumbnail: playlist.thumbnail,
      migrationStatus: 'pending' as const
    });

    // Track duplicate detection for debugging
    const trackIds = new Set<string>();
    let duplicatesInPlaylist = 0;
    let invalidTracks = 0;

    // Prepare track documents for each playlist
    for (const track of playlist.tracks) {
      // Skip tracks with null, undefined, or empty IDs
      if (!track.id || track.id.trim() === '') {
        invalidTracks++;
        console.warn(`Invalid track ID found in playlist ${playlist.id}:`, track);
        continue;
      }

      // Check for duplicates within the same playlist
      if (trackIds.has(track.id)) {
        duplicatesInPlaylist++;
        console.warn(`Duplicate track found in playlist ${playlist.id}: ${track.id} - ${track.name}`);
        // Skip this duplicate track
        continue;
      }
      
      trackIds.add(track.id);
      
      trackDocuments.push({
        userId,
        spotifyPlaylistId: playlist.id,
        spotifyTrackId: track.id,
        trackName: track.name,
        trackUri: track.uri,
        trackUrl: track.trackUrl,
        thumbnail: track.thumbnail,
        migrationStatus: 'pending' as const
      });
    }

    // Log summary for this playlist
    if (duplicatesInPlaylist > 0 || invalidTracks > 0) {
      console.log(`Playlist ${playlist.id} (${playlist.name}):`, {
        totalTracks: playlist.tracks.length,
        validUniqueTracks: trackIds.size,
        duplicatesSkipped: duplicatesInPlaylist,
        invalidTracksSkipped: invalidTracks
      });
    }
    
    // Add to totals
    totalTracksSkipped += duplicatesInPlaylist;
    totalInvalidTracks += invalidTracks;
  }

  let playlistsInserted = 0;
  let tracksInserted = 0;
  let playlistsDuplicated = 0;
  let tracksDuplicated = 0;

  // Bulk insert playlists with duplicate handling
  if (playlistDocuments.length > 0) {
    try {
      const playlistResult = await UserSpotifyPlaylistMigrationMapping.bulkWrite(
        playlistDocuments.map(doc => ({
          updateOne: {
            filter: { 
              userId: doc.userId, 
              spotifyPlaylistId: doc.spotifyPlaylistId 
            },
            update: { $setOnInsert: doc },
            upsert: true
          }
        })),
        { ordered: false }
      );
      
      playlistsInserted = playlistResult.upsertedCount;
      playlistsDuplicated = playlistDocuments.length - playlistsInserted;
    } catch (error) {
      console.error('Error in playlist bulk insert:', error);
      throw new Error('Failed to insert playlists');
    }
  }

  // Bulk insert tracks with duplicate handling
  if (trackDocuments.length > 0) {
    try {
      const trackResult = await UserSpotifyTrackMigrationMapping.bulkWrite(
        trackDocuments.map(doc => ({
          updateOne: {
            filter: { 
              userId: doc.userId, 
              spotifyPlaylistId: doc.spotifyPlaylistId,
              spotifyTrackId: doc.spotifyTrackId
            },
            update: { $setOnInsert: doc },
            upsert: true
          }
        })),
        { ordered: false }
      );
      
      tracksInserted = trackResult.upsertedCount;
      tracksDuplicated = trackDocuments.length - tracksInserted;
    } catch (error) {
      console.error('Error in tracks bulk insert:', error);
      throw new Error('Failed to insert tracks');
    }
  }

  // Log final summary
  console.log('Bulk insert summary:', {
    playlistsInserted,
    tracksInserted,
    playlistsDuplicated,
    tracksDuplicated,
    tracksSkippedDueToDuplicates: totalTracksSkipped,
    tracksSkippedDueToInvalidIds: totalInvalidTracks,
    totalTrackDocumentsProcessed: trackDocuments.length
  });

  return {
    playlistsInserted,
    tracksInserted,
    playlistsDuplicated,
    tracksDuplicated,
    tracksSkipped: totalTracksSkipped,
    invalidTracks: totalInvalidTracks
  };
}

// Diagnostic function to analyze playlist data
export async function analyzePlaylistData(
  userId: string, 
  spotifyPlaylistId: string
): Promise<{
  totalTracksInDb: number;
  trackIds: string[];
  duplicateTrackIds: string[];
  missingTrackCount: number;
}> {
  await connectToDatabase();
  
  // Get all tracks for this playlist from database
  const tracks = await UserSpotifyTrackMigrationMapping.find({
    userId,
    spotifyPlaylistId
  }).lean();

  const trackIds = tracks.map(track => track.spotifyTrackId);
  const uniqueTrackIds = [...new Set(trackIds)];
  const duplicateTrackIds = trackIds.filter((id, index) => trackIds.indexOf(id) !== index);

  console.log(`Analysis for playlist ${spotifyPlaylistId}:`, {
    totalTracksInDb: tracks.length,
    uniqueTrackIds: uniqueTrackIds.length,
    duplicateTrackIds: duplicateTrackIds.length > 0 ? duplicateTrackIds : 'None',
    trackSample: tracks.slice(0, 5).map(t => ({ id: t.spotifyTrackId, name: t.trackName }))
  });

  return {
    totalTracksInDb: tracks.length,
    trackIds: uniqueTrackIds,
    duplicateTrackIds: [...new Set(duplicateTrackIds)],
    missingTrackCount: 0 // This would need the expected count to calculate
  };
}
