import axios from 'axios';
import qs from 'qs';
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';
import { UserSpotifyPlaylistMigrationMapping } from '@/models/UserSpotifyPlaylistMigrationMapping';
import { UserSpotifyTrackMigrationMapping } from '@/models/UserSpotifyTrackMigrationMapping';
import { broadcastMigrationEvent, type MigrationEvent } from '@/app/api/migration-events/route';

// Type definitions
interface RequestBody {
  userId: string;
  selectedPlaylistIds: string[]; // Array of playlist IDs to migrate
  sourceCode?: string; // Source refresh token (optional, will get from localStorage)
  targetCode?: string; // Target refresh token (optional, will get from localStorage)
}

interface SpotifyProfile {
  id: string;
  display_name: string;
}

interface MigrationResult {
  playlistId: string;
  playlistName: string;
  status: 'success' | 'failed' | 'skipped';
  tracksProcessed: number;
  error?: string;
  newPlaylistId?: string;
}

interface PlaylistTrack {
  spotifyTrackId: string;
  trackName: string;
  trackUri: string;
  trackUrl: string;
  thumbnail: string;
}

// Generate Spotify access token from refresh token
async function generateToken(refreshToken: string, clientId: string, clientSecret: string): Promise<string> {
  try {
    const config = {
      method: "POST" as const,
      url: "https://accounts.spotify.com/api/token",
            headers: {
        Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      data: qs.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      })
    };

    const response = await axios(config);
    return response.data.access_token;
  } catch (error) {
    console.error('Error generating token:', error);
    throw new Error('Failed to generate access token');
  }
}

// Get Spotify user profile
async function getSpotifyProfile(accessToken: string): Promise<SpotifyProfile> {
  const config = {
    method: 'GET' as const,
    url: 'https://api.spotify.com/v1/me',
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  };

  const response = await axios(config);
  return response.data;
}

// Create a new playlist on target account
async function createPlaylist(accessToken: string, playlistName: string, isPublic: boolean = true): Promise<{ id: string; name: string }> {
  const config = {
    method: 'POST' as const,
                url: 'https://api.spotify.com/v1/me/playlists',
                headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
                },
                data: {
      name: playlistName,
      public: isPublic,
      description: 'Migrated playlist'
    }
  };

  const response = await axios(config);
  return {
    id: response.data.id,
    name: response.data.name
  };
}

// Add tracks to playlist in batches
async function addTracksToPlaylist(accessToken: string, playlistId: string, trackUris: string[]): Promise<void> {
  const batchSize = 100;
  
  for (let i = 0; i < trackUris.length; i += batchSize) {
    const batch = trackUris.slice(i, i + batchSize);
    
    const config = {
      method: 'POST' as const,
      url: `https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
                },
                data: {
        uris: batch
      }
    };

    await axios(config);
  }
}

// Add tracks to playlist with progress updates
async function addTracksToPlaylistWithProgress(
  accessToken: string, 
  newPlaylistId: string, 
  trackUris: string[], 
  tracks: any[], 
  userId: string, 
  playlistName: string,
  progressInfo?: { currentPlaylist: number; totalPlaylists: number; currentTrack: number; totalTracks: number; completedTracks: number },
  originalPlaylistId?: string
): Promise<void> {
  const batchSize = 100;
  let processedCount = 0;
  
  for (let i = 0; i < trackUris.length; i += batchSize) {
    const batch = trackUris.slice(i, i + batchSize);
    const trackBatch = tracks.slice(i, i + batchSize);
    
    const config = {
      method: 'POST' as const,
      url: `https://api.spotify.com/v1/playlists/${newPlaylistId}/tracks`,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      data: {
        uris: batch
      }
    };

    try {
      await axios(config);
      processedCount += batch.length;
      
      // Update individual track statuses in database as completed (use original playlist ID)
      const trackIds = trackBatch.map(track => track.spotifyTrackId);
      const dbPlaylistId = originalPlaylistId || newPlaylistId;
      
      await UserSpotifyTrackMigrationMapping.updateMany(
        { 
          userId, 
          spotifyPlaylistId: dbPlaylistId, 
          spotifyTrackId: { $in: trackIds }
        },
        { migrationStatus: 'completed' }
      );
      
      // Broadcast individual track completions (use original playlist ID for frontend)
      for (const track of trackBatch) {
        const frontendPlaylistId = originalPlaylistId || newPlaylistId;
        
        console.log('Broadcasting track completion:', {
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          playlistId: frontendPlaylistId,
          playlistName,
          originalPlaylistId,
          newPlaylistId
        });
        
        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: frontendPlaylistId,
          playlistName,
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          status: 'completed',
          targetTrackName: track.trackName,
          targetTrackUrl: track.trackUrl,
          targetTrackThumbnail: track.thumbnail,
          progress: progressInfo ? {
            ...progressInfo,
            currentTrack: processedCount,
            completedTracks: (progressInfo.completedTracks || 0) + processedCount
          } : undefined,
          message: `Completed: ${track.trackName}`
        });
      }
    } catch (error) {
      console.error(`Error adding tracks to playlist ${newPlaylistId}:`, error);
      
      // Mark failed tracks as not_found (use original playlist ID)
      const trackIds = trackBatch.map(track => track.spotifyTrackId);
      const dbPlaylistId = originalPlaylistId || newPlaylistId;
      
      await UserSpotifyTrackMigrationMapping.updateMany(
        { 
          userId, 
          spotifyPlaylistId: dbPlaylistId, 
          spotifyTrackId: { $in: trackIds }
        },
        { migrationStatus: 'failed' }
      );
      
      // Broadcast individual track failures (use original playlist ID for frontend)
      for (const track of trackBatch) {
        const frontendPlaylistId = originalPlaylistId || newPlaylistId;
        
        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: frontendPlaylistId,
          playlistName,
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          status: 'not_found',
          progress: progressInfo ? {
            ...progressInfo,
            currentTrack: processedCount,
            completedTracks: (progressInfo.completedTracks || 0) + processedCount
          } : undefined,
          message: `Failed: ${track.trackName}`
        });
      }
      
      // Continue processing despite errors
      processedCount += batch.length;
    }
  }
}

// Add tracks to liked songs in batches
async function addTracksToLiked(accessToken: string, trackIds: string[]): Promise<void> {
  const batchSize = 50;
  
  for (let i = 0; i < trackIds.length; i += batchSize) {
    const batch = trackIds.slice(i, i + batchSize);
    
    const config = {
      method: 'PUT' as const,
      url: 'https://api.spotify.com/v1/me/tracks',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      data: {
        ids: batch
      }
    };

    await axios(config);
  }
}

// Add tracks to liked songs with progress updates
async function addTracksToLikedWithProgress(
  accessToken: string, 
  trackIds: string[], 
  tracks: any[],
  userId: string, 
  playlistName: string,
  progressInfo?: { currentPlaylist: number; totalPlaylists: number; currentTrack: number; totalTracks: number; completedTracks: number }
): Promise<void> {
  const batchSize = 50;
  let processedCount = 0;
  
  for (let i = 0; i < trackIds.length; i += batchSize) {
    const batch = trackIds.slice(i, i + batchSize);
    const trackBatch = tracks.slice(i, i + batchSize);
    
    const config = {
      method: 'PUT' as const,
      url: 'https://api.spotify.com/v1/me/tracks',
                headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      data: {
        ids: batch
      }
    };

    try {
      await axios(config);
      processedCount += batch.length;
      
      // Update individual track statuses in database as completed
      await UserSpotifyTrackMigrationMapping.updateMany(
        { 
          userId, 
          spotifyPlaylistId: 'liked', 
          spotifyTrackId: { $in: batch }
        },
        { migrationStatus: 'completed' }
      );
      
      // Broadcast individual track completions
      for (const track of trackBatch) {
        console.log('Broadcasting liked track completion:', {
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          playlistId: 'liked',
          playlistName
        });
        
        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: 'liked',
          playlistName,
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          status: 'completed',
          targetTrackName: track.trackName,
          targetTrackUrl: track.trackUrl,
          targetTrackThumbnail: track.thumbnail,
          progress: progressInfo ? {
            ...progressInfo,
            currentTrack: processedCount,
            completedTracks: (progressInfo.completedTracks || 0) + processedCount
          } : undefined,
          message: `Completed: ${track.trackName}`
        });
      }
    } catch (error) {
      console.error(`Error adding tracks to liked songs:`, error);
      
      // Mark failed tracks as failed
      await UserSpotifyTrackMigrationMapping.updateMany(
        { 
          userId, 
          spotifyPlaylistId: 'liked', 
          spotifyTrackId: { $in: batch }
        },
        { migrationStatus: 'failed' }
      );
      
      // Broadcast individual track failures
      for (const track of trackBatch) {
        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: 'liked',
          playlistName,
          trackId: track.spotifyTrackId,
          trackName: track.trackName,
          status: 'not_found',
          progress: progressInfo ? {
            ...progressInfo,
            currentTrack: processedCount,
            completedTracks: (progressInfo.completedTracks || 0) + processedCount
          } : undefined,
          message: `Failed: ${track.trackName}`
        });
      }
      
      // Continue processing despite errors
      processedCount += batch.length;
    }
  }
}

// Update migration status in database
async function updateMigrationStatus(
  userId: string, 
  spotifyPlaylistId: string, 
  status: 'pending' | 'in_progress' | 'completed' | 'failed',
  spotifyTrackId?: string
): Promise<void> {
  if (spotifyTrackId) {
    // Update specific track status
    await UserSpotifyTrackMigrationMapping.updateOne(
      { userId, spotifyPlaylistId, spotifyTrackId },
      { migrationStatus: status }
    );
  } else {
    // Update playlist status
    await UserSpotifyPlaylistMigrationMapping.updateOne(
      { userId, spotifyPlaylistId },
      { migrationStatus: status }
    );
    
    // Update all tracks in playlist
    await UserSpotifyTrackMigrationMapping.updateMany(
      { userId, spotifyPlaylistId },
      { migrationStatus: status }
    );
  }
}

// Main migration function
async function migratePlaylist(
  userId: string,
  playlistId: string,
  sourceToken: string,
  targetToken: string,
  targetUserId: string,
  progressInfo?: { currentPlaylist: number; totalPlaylists: number; currentTrack: number; totalTracks: number; completedTracks: number }
): Promise<MigrationResult> {
  try {
    // Get playlist data from database
    const playlistData = await UserSpotifyPlaylistMigrationMapping.findOne({
      userId,
      spotifyPlaylistId: playlistId
    }).lean();

    if (!playlistData) {
      throw new Error(`Playlist ${playlistId} not found in database`);
    }

    // Broadcast playlist start event
    broadcastMigrationEvent({
      type: 'playlist_start',
      userId,
      playlistId,
      playlistName: playlistData.playlistName,
      progress: progressInfo,
      message: `Starting migration of "${playlistData.playlistName}"`
    });

    // Get tracks for this playlist from database
    const tracks = await UserSpotifyTrackMigrationMapping.find({
      userId,
      spotifyPlaylistId: playlistId
    }).lean();

    if (tracks.length === 0) {
      broadcastMigrationEvent({
        type: 'playlist_error',
        userId,
        playlistId,
        playlistName: playlistData.playlistName,
        error: 'No tracks found for playlist'
      });

      return {
        playlistId,
        playlistName: playlistData.playlistName,
        status: 'skipped',
        tracksProcessed: 0,
        error: 'No tracks found for playlist'
      };
    }

    // Update playlist status to in_progress
    await updateMigrationStatus(userId, playlistId, 'in_progress');

    let newPlaylistId: string | undefined;

    if (playlistId === 'liked') {
      // Handle liked songs
      const trackIds = tracks.map(track => track.spotifyTrackId);
      await addTracksToLikedWithProgress(targetToken, trackIds, tracks, userId, playlistData.playlistName, progressInfo);
      
      console.log(`Migrated ${trackIds.length} liked songs`);
    } else {
      // Handle regular playlist
      // Create new playlist on target account
      const newPlaylist = await createPlaylist(targetToken, playlistData.playlistName);
      newPlaylistId = newPlaylist.id;

      // Prepare track URIs
      const trackUris = tracks.map(track => track.trackUri);
      
      // Add tracks to new playlist with progress updates (use ORIGINAL playlist ID for frontend updates)
      await addTracksToPlaylistWithProgress(targetToken, newPlaylistId, trackUris, tracks, userId, playlistData.playlistName, progressInfo, playlistId);
      
      console.log(`Created playlist "${playlistData.playlistName}" with ${trackUris.length} tracks`);
    }

    // Update status to completed
    await updateMigrationStatus(userId, playlistId, 'completed');

    return {
      playlistId,
      playlistName: playlistData.playlistName,
      status: 'success',
      tracksProcessed: tracks.length,
      newPlaylistId
    };

  } catch (error) {
    console.error(`Error migrating playlist ${playlistId}:`, error);
    
    // Update status to failed
    await updateMigrationStatus(userId, playlistId, 'failed');

    return {
      playlistId,
      playlistName: 'Unknown',
      status: 'failed',
      tracksProcessed: 0,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Next.js API route handler
export async function POST(request: NextRequest) {
  const body: RequestBody = await request.json();
  
  try {
    
    if (!body.userId || !body.selectedPlaylistIds || body.selectedPlaylistIds.length === 0) {
      return NextResponse.json(
        { error: 'userId and selectedPlaylistIds are required' },
        { status: 400 }
      );
    }

    await connectToDatabase();

    // Get source and target app details from database
    const [sourceApp, targetApp] = await Promise.all([
      AppDetail.findOne({ userId: body.userId, type: 'source-spotify' })
        .sort({ createdAt: -1 })
        .lean(),
      AppDetail.findOne({ userId: body.userId, type: 'target-spotify' })
        .sort({ createdAt: -1 })
        .lean()
    ]);

    if (!sourceApp || !targetApp) {
      return NextResponse.json(
        { error: 'Source and target Spotify app details not found' },
        { status: 404 }
      );
    }

    // Generate tokens for both accounts
    // Use provided codes (refresh tokens) or fall back to stored ones
    const sourceRefreshToken = body.sourceCode || sourceApp.clientSecret;
    const targetRefreshToken = body.targetCode || targetApp.clientSecret;
    
    const [sourceToken, targetToken] = await Promise.all([
      generateToken(sourceRefreshToken, sourceApp.clientId, sourceApp.clientSecret),
      generateToken(targetRefreshToken, targetApp.clientId, targetApp.clientSecret)
    ]);

    // Get target user profile
    const targetProfile = await getSpotifyProfile(targetToken);

    console.log(`Starting migration for user ${body.userId}...`);
    console.log(`Target Spotify account: ${targetProfile.display_name} (${targetProfile.id})`);
    console.log(`Migrating ${body.selectedPlaylistIds.length} playlists`);

    // Calculate total tracks for progress tracking
    const totalTracksCount = await UserSpotifyTrackMigrationMapping.countDocuments({
      userId: body.userId,
      spotifyPlaylistId: { $in: body.selectedPlaylistIds }
    });

    // Test broadcast first
    console.log('Testing SSE broadcast...');
    broadcastMigrationEvent({
      type: 'start',
      userId: body.userId,
      message: 'TEST: Migration starting...'
    });

    // Broadcast migration start event
    broadcastMigrationEvent({
      type: 'start',
      userId: body.userId,
      progress: {
        currentPlaylist: 0,
        totalPlaylists: body.selectedPlaylistIds.length,
        currentTrack: 0,
        totalTracks: totalTracksCount,
        completedTracks: 0
      },
      message: `Starting migration of ${body.selectedPlaylistIds.length} playlists with ${totalTracksCount} tracks`
    });

    // Migrate each selected playlist
    const results: MigrationResult[] = [];
    let completedTracks = 0;
    
    for (let i = 0; i < body.selectedPlaylistIds.length; i++) {
      const playlistId = body.selectedPlaylistIds[i];
      console.log(`\nMigrating playlist: ${playlistId}`);
      
      const progressInfo = {
        currentPlaylist: i + 1,
        totalPlaylists: body.selectedPlaylistIds.length,
        currentTrack: 0,
        totalTracks: totalTracksCount,
        completedTracks
      };
      
      const result = await migratePlaylist(
        body.userId,
        playlistId,
        sourceToken,
        targetToken,
        targetProfile.id,
        progressInfo
      );
      
      results.push(result);
      completedTracks += result.tracksProcessed;
      
      // Broadcast playlist completion
      if (result.status === 'success') {
        broadcastMigrationEvent({
          type: 'playlist_complete',
          userId: body.userId,
          playlistId,
          playlistName: result.playlistName,
          progress: {
            ...progressInfo,
            completedTracks
          },
          message: `Completed "${result.playlistName}" - ${result.tracksProcessed} tracks migrated`
        });
      } else {
        broadcastMigrationEvent({
          type: 'playlist_error',
          userId: body.userId,
          playlistId,
          playlistName: result.playlistName,
          error: result.error || 'Unknown error',
          progress: {
            ...progressInfo,
            completedTracks
          }
        });
      }
      
      console.log(`Playlist ${playlistId} migration: ${result.status}`);
    }

    // Summary
    const successful = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'failed').length;
    const skipped = results.filter(r => r.status === 'skipped').length;
    // const totalTracks = results.reduce((sum, r) => sum + r.tracksProcessed, 0); // Not needed, using completedTracks

    console.log(`\n=== Migration Summary ===`);
    console.log(`Total playlists: ${results.length}`);
    console.log(`Successful: ${successful}`);
    console.log(`Failed: ${failed}`);
    console.log(`Skipped: ${skipped}`);
    console.log(`Total tracks migrated: ${completedTracks}`);

    // Broadcast completion event
    broadcastMigrationEvent({
      type: 'complete',
      userId: body.userId,
      progress: {
        currentPlaylist: body.selectedPlaylistIds.length,
        totalPlaylists: body.selectedPlaylistIds.length,
        currentTrack: completedTracks,
        totalTracks: totalTracksCount,
        completedTracks
      },
      message: `Migration completed: ${successful} successful, ${failed} failed, ${skipped} skipped. Total tracks: ${completedTracks}`
    });

    return NextResponse.json({
      success: true,
      message: `Migration completed: ${successful} successful, ${failed} failed, ${skipped} skipped`,
      results,
      summary: {
        totalPlaylists: results.length,
        successful,
        failed,
        skipped,
        totalTracks: completedTracks
      }
    });

    } catch (error) {
    console.error('Error in migration API:', error);
    
    // Broadcast error event
    broadcastMigrationEvent({
      type: 'error',
      userId: body.userId,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Migration failed due to an unexpected error'
    });
    
    return NextResponse.json(
      { 
        error: 'Migration failed',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
    }
}
