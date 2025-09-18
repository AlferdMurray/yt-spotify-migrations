import { UserYtPlaylistMigrationMapping } from '@/models/UserYtPlaylistMigrationMapping';
import { UserYtTrackMigrationMapping } from '@/models/UserYtTrackMigrationMapping';
import { connectToDatabase } from '@/lib/mongoose';

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;
  sourceYtArtistName?: string; // Artist name from YouTube channel
}

interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  thumbnail: string;
  tracks: PlaylistTrack[];
}

export async function bulkInsertYtMigrationData(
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
      ytPlaylistId: playlist.id,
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
        console.warn(`Invalid YouTube track ID found in playlist ${playlist.id}:`, track);
        continue;
      }

      // Check for duplicates within the same playlist
      if (trackIds.has(track.id)) {
        duplicatesInPlaylist++;
        console.warn(`Duplicate YouTube track found in playlist ${playlist.id}: ${track.id} - ${track.name}`);
        // Skip this duplicate track
        continue;
      }
      
      trackIds.add(track.id);
      
      // Log artist information for debugging
      if (track.sourceYtArtistName && track.sourceYtArtistName !== 'Unknown Artist') {
        console.log(`Track: "${track.name}" | Artist: "${track.sourceYtArtistName}"`);
      } else {
        console.warn(`No artist info for track: "${track.name}"`);
      }
      
      trackDocuments.push({
        userId,
        ytPlaylistId: playlist.id,
        sourceYtTrackId: track.id,
        sourceYtTrackName: track.name,
        sourceYtTrackUri: track.uri,
        sourceYtTrackUrl: track.trackUrl,
        sourceYtTrackThumbnail: track.thumbnail,
        sourceYtArtistName: track.sourceYtArtistName || '',
        migrationStatus: 'pending' as const,
        migrationAttempts: 0
      });
    }

    // Log summary for this playlist
    if (duplicatesInPlaylist > 0 || invalidTracks > 0) {
      console.log(`YouTube Playlist ${playlist.id} (${playlist.name}):`, {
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
      const playlistResult = await UserYtPlaylistMigrationMapping.bulkWrite(
        playlistDocuments.map(doc => ({
          updateOne: {
            filter: { 
              userId: doc.userId, 
              ytPlaylistId: doc.ytPlaylistId 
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
      console.error('Error in YouTube playlist bulk insert:', error);
      throw new Error('Failed to insert YouTube playlists');
    }
  }

  // Bulk insert tracks with duplicate handling
  if (trackDocuments.length > 0) {
    try {
      const trackResult = await UserYtTrackMigrationMapping.bulkWrite(
        trackDocuments.map(doc => ({
          updateOne: {
            filter: { 
              userId: doc.userId, 
              ytPlaylistId: doc.ytPlaylistId,
              sourceYtTrackId: doc.sourceYtTrackId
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
      console.error('Error in YouTube tracks bulk insert:', error);
      throw new Error('Failed to insert YouTube tracks');
    }
  }

  // Calculate artist statistics
  const tracksWithArtists = trackDocuments.filter(doc => 
    doc.sourceYtArtistName && 
    doc.sourceYtArtistName !== '' && 
    doc.sourceYtArtistName !== 'Unknown Artist'
  ).length;
  const artistExtractionRate = trackDocuments.length > 0 ? 
    Math.round((tracksWithArtists / trackDocuments.length) * 100) : 0;

  // Log final summary
  console.log('YouTube bulk insert summary:', {
    playlistsInserted,
    tracksInserted,
    playlistsDuplicated,
    tracksDuplicated,
    tracksSkippedDueToDuplicates: totalTracksSkipped,
    tracksSkippedDueToInvalidIds: totalInvalidTracks,
    totalTrackDocumentsProcessed: trackDocuments.length,
    tracksWithValidArtists: tracksWithArtists,
    artistExtractionRate: `${artistExtractionRate}%`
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

// Diagnostic function to analyze YouTube playlist data
export async function analyzeYtPlaylistData(
  userId: string, 
  ytPlaylistId: string
): Promise<{
  totalTracksInDb: number;
  trackIds: string[];
  duplicateTrackIds: string[];
  missingTrackCount: number;
}> {
  await connectToDatabase();
  
  // Get all tracks for this playlist from database
  const tracks = await UserYtTrackMigrationMapping.find({
    userId,
    ytPlaylistId
  }).lean();

  const trackIds = tracks.map(track => track.sourceYtTrackId);
  const uniqueTrackIds = [...new Set(trackIds)];
  const duplicateTrackIds = trackIds.filter((id, index) => trackIds.indexOf(id) !== index);

  console.log(`Analysis for YouTube playlist ${ytPlaylistId}:`, {
    totalTracksInDb: tracks.length,
    uniqueTrackIds: uniqueTrackIds.length,
    duplicateTrackIds: duplicateTrackIds.length > 0 ? duplicateTrackIds : 'None',
    trackSample: tracks.slice(0, 5).map(t => ({ 
      id: t.sourceYtTrackId, 
      name: t.sourceYtTrackName,
      migrationStatus: t.migrationStatus,
      targetSpotifyTrackId: t.targetSpotifyTrackId
    }))
  });

  return {
    totalTracksInDb: tracks.length,
    trackIds: uniqueTrackIds,
    duplicateTrackIds: [...new Set(duplicateTrackIds)],
    missingTrackCount: 0 // This would need the expected count to calculate
  };
}
