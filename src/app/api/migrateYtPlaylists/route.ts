import axios from 'axios';
import qs from 'qs';
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';
import { UserYtPlaylistMigrationMapping } from '@/models/UserYtPlaylistMigrationMapping';
import { UserYtTrackMigrationMapping } from '@/models/UserYtTrackMigrationMapping';
import { broadcastMigrationEvent } from '@/lib/migrationEvents';
import { searchSpotifyTrack } from '@/lib/ytSpotifyMatcher';

// Type definitions
interface RequestBody {
    userId: string;
  selectedPlaylistIds: string[]; // Array of YouTube playlist IDs to migrate
  sourceCode?: string; // YouTube refresh token (optional, will get from localStorage)
  targetCode?: string; // Spotify refresh token (optional, will get from localStorage)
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
  tracksFound: number;
  tracksNotFound: number;
  error?: string;
  newPlaylistId?: string;
}

interface YouTubeTrack {
  sourceYtTrackId: string;
  sourceYtTrackName: string;
  sourceYtTrackUri: string;
  sourceYtTrackUrl: string;
  sourceYtTrackThumbnail: string;
  sourceYtArtistName?: string;
}

// Generate Spotify access token from refresh token
async function generateSpotifyToken(refreshToken: string, clientId: string, clientSecret: string): Promise<string> {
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
    console.error('Error generating Spotify token:', error);
    throw new Error('Failed to generate Spotify access token');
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

// Create a new playlist on Spotify
async function createSpotifyPlaylist(accessToken: string, playlistName: string, isPublic: boolean = true): Promise<{ id: string; name: string }> {
  const config = {
    method: 'POST' as const,
    url: 'https://api.spotify.com/v1/me/playlists',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    data: {
      name: `${playlistName} (from YouTube)`,
      public: isPublic,
      description: 'Migrated from YouTube Music playlist'
    }
  };

  const response = await axios(config);
  return {
    id: response.data.id,
    name: response.data.name
  };
}

// Add tracks to Spotify playlist in batches
async function addTracksToSpotifyPlaylist(accessToken: string, playlistId: string, trackUris: string[]): Promise<void> {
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

// Add tracks to Spotify liked songs
async function addTracksToSpotifyLiked(accessToken: string, trackIds: string[]): Promise<void> {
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

// Update migration status in database
async function updateYtMigrationStatus(
  userId: string,
  ytPlaylistId: string,
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'not_found',
  ytTrackId?: string,
  spotifyTrackData?: any
): Promise<void> {
  if (ytTrackId) {
    // Update specific track status
    const updateData: any = {
      migrationStatus: status,
      lastMigrationAttempt: new Date(),
      $inc: { migrationAttempts: 1 }
    };

    if (spotifyTrackData) {
      // Store Spotify track data if it's a successful match
      if (spotifyTrackData.id) {
        updateData.targetSpotifyTrackId = spotifyTrackData.id;
        updateData.targetSpotifyTrackName = spotifyTrackData.name;
        updateData.targetSpotifyTrackUri = spotifyTrackData.uri;
        updateData.targetSpotifyTrackUrl = spotifyTrackData.external_urls?.spotify;
        updateData.targetSpotifyTrackThumbnail = spotifyTrackData.album?.images?.[0]?.url || null;
        updateData.targetSpotifyArtists = JSON.stringify(spotifyTrackData.artists?.map((a: any) => a.name) || []);
        updateData.targetSpotifyAlbum = spotifyTrackData.album?.name;
        updateData.targetSpotifyDuration = spotifyTrackData.duration_ms;
      }

      // Always store search metadata
      updateData.searchQuery = spotifyTrackData.searchQuery;
      updateData.matchConfidence = spotifyTrackData.matchConfidence || (spotifyTrackData.id ? 100 : 0);
      updateData.matchStrategy = spotifyTrackData.matchStrategy || null;
      updateData.matchNotes = spotifyTrackData.matchNotes || null;
      updateData.migrationErrorMessage = spotifyTrackData.migrationErrorMessage || null;
    }

    await UserYtTrackMigrationMapping.updateOne(
      { userId, ytPlaylistId, sourceYtTrackId: ytTrackId },
      updateData
    );
  } else {
    // Update playlist status
    const updateData: any = { migrationStatus: status };

    if (status === 'completed' && spotifyTrackData) {
      updateData.targetSpotifyPlaylistId = spotifyTrackData.playlistId;
      updateData.targetSpotifyPlaylistName = spotifyTrackData.playlistName;
      updateData.targetSpotifyPlaylistUrl = spotifyTrackData.playlistUrl;
    }

    await UserYtPlaylistMigrationMapping.updateOne(
      { userId, ytPlaylistId },
      updateData
    );
  }
}

async function updateMatchedTracksAfterTransfer(
  userId: string,
  ytPlaylistId: string,
  matchedTracks: Array<{
    ytTrack: YouTubeTrack;
    spotifyTrack: {
      id: string;
      name: string;
      uri: string;
      external_urls: { spotify: string };
      artists: { name: string }[];
      album: { name: string; images?: { url: string }[] };
      duration_ms: number;
    };
    confidence: number;
    searchQuery: string;
    matchStrategy: string;
    matchNotes: string;
  }>,
  status: 'completed' | 'failed',
  playlistName: string,
  errorMessage?: string
): Promise<void> {
  for (const matchedTrack of matchedTracks) {
    await updateYtMigrationStatus(userId, ytPlaylistId, status, matchedTrack.ytTrack.sourceYtTrackId, {
      ...matchedTrack.spotifyTrack,
      searchQuery: matchedTrack.searchQuery,
      matchConfidence: matchedTrack.confidence,
      matchStrategy: matchedTrack.matchStrategy,
      matchNotes: matchedTrack.matchNotes,
      migrationErrorMessage: errorMessage || null
    });

    broadcastMigrationEvent({
      type: 'track_complete',
      userId,
      playlistId: ytPlaylistId,
      playlistName,
      trackId: matchedTrack.ytTrack.sourceYtTrackId,
      trackName: matchedTrack.ytTrack.sourceYtTrackName,
      trackStatus: status,
      message: status === 'completed'
        ? `Added to Spotify: ${matchedTrack.spotifyTrack.name}`
        : `Failed to add: ${matchedTrack.ytTrack.sourceYtTrackName}`
    });
  }
}

// Main migration function for a single playlist
async function migrateYtPlaylist(
  userId: string,
  ytPlaylistId: string,
  spotifyToken: string,
  progressInfo?: { currentPlaylist: number; totalPlaylists: number; currentTrack: number; totalTracks: number; completedTracks: number }
): Promise<MigrationResult> {
  try {
    // Get playlist data from database
    const playlistData = await UserYtPlaylistMigrationMapping.findOne({
      userId,
      ytPlaylistId
    }).lean();

    if (!playlistData) {
      throw new Error(`YouTube playlist ${ytPlaylistId} not found in database`);
    }

    // Broadcast playlist start event
    broadcastMigrationEvent({
      type: 'playlist_start',
      userId,
      playlistId: ytPlaylistId,
      playlistName: playlistData.playlistName,
      progress: progressInfo,
      message: `Starting migration of "${playlistData.playlistName}"`
    });

    // Get tracks for this playlist from database
    const ytTracks = await UserYtTrackMigrationMapping.find({
      userId,
      ytPlaylistId
    }).lean();

    if (ytTracks.length === 0) {
      broadcastMigrationEvent({
        type: 'playlist_error',
        userId,
        playlistId: ytPlaylistId,
        playlistName: playlistData.playlistName,
        error: 'No tracks found for playlist'
      });

      return {
        playlistId: ytPlaylistId,
        playlistName: playlistData.playlistName,
        status: 'skipped',
        tracksProcessed: 0,
        tracksFound: 0,
        tracksNotFound: 0,
        error: 'No tracks found for playlist'
      };
    }

    // Update playlist status to in_progress
    await updateYtMigrationStatus(userId, ytPlaylistId, 'in_progress');

    let newPlaylistId: string | undefined;
    const foundTracks: Array<{
      ytTrack: YouTubeTrack;
      spotifyTrack: {
        id: string;
        name: string;
        uri: string;
        external_urls: { spotify: string };
        artists: { name: string }[];
        album: { name: string; images?: { url: string }[] };
        duration_ms: number;
      };
      confidence: number;
      searchQuery: string;
      matchStrategy: string;
      matchNotes: string;
    }> = [];
    let tracksFound = 0;
    let tracksNotFound = 0;

    // Search for each YouTube track on Spotify
    for (let i = 0; i < ytTracks.length; i++) {
      const ytTrack = ytTracks[i];

      try {
        console.log(`Searching for: "${ytTrack.sourceYtTrackName}"`);

        // Log stored artist information
        if (ytTrack.sourceYtArtistName) {
          console.log(`  - Stored YouTube Artist: "${ytTrack.sourceYtArtistName}"`);
        }

        const searchResult = await searchSpotifyTrack(
          spotifyToken,
          ytTrack.sourceYtTrackName,
          ytTrack.sourceYtArtistName
        );

        if (searchResult.track) {
          foundTracks.push({
            ytTrack,
            spotifyTrack: searchResult.track,
            confidence: searchResult.confidence,
            searchQuery: searchResult.searchQuery,
            matchStrategy: searchResult.matchStrategy,
            matchNotes: searchResult.matchNotes
          });
          tracksFound++;

          // Track has a confident candidate, but is only completed once it lands on Spotify.
          await updateYtMigrationStatus(userId, ytPlaylistId, 'in_progress', ytTrack.sourceYtTrackId, {
            ...searchResult.track,
            searchQuery: searchResult.searchQuery,
            matchConfidence: searchResult.confidence,
            matchStrategy: searchResult.matchStrategy,
            matchNotes: searchResult.matchNotes
          });

          console.log(`✓ Found: "${searchResult.track.name}" by ${searchResult.track.artists.map(a => a.name).join(', ')} (${searchResult.confidence}% confidence)`);
        } else {
          tracksNotFound++;

          // Update track status to not_found with search details
          await updateYtMigrationStatus(userId, ytPlaylistId, 'not_found', ytTrack.sourceYtTrackId, {
            searchQuery: searchResult.searchQuery,
            matchConfidence: searchResult.confidence,
            matchStrategy: searchResult.matchStrategy,
            matchNotes: searchResult.matchNotes
          });

          console.log(`✗ Not found: "${ytTrack.sourceYtTrackName}" (best match: ${searchResult.confidence}%)`);
        }

        // Broadcast track completion
        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: ytPlaylistId,
          playlistName: playlistData.playlistName,
          trackId: ytTrack.sourceYtTrackId,
          trackName: ytTrack.sourceYtTrackName,
          trackStatus: searchResult.track ? 'in_progress' : 'not_found',
          progress: progressInfo ? {
            ...progressInfo,
            currentTrack: i + 1,
            completedTracks: (progressInfo.completedTracks || 0) + i + 1
          } : undefined,
          message: searchResult.track ?
            `Matched candidate: ${searchResult.track.name}` :
            `Not found: ${ytTrack.sourceYtTrackName}`
        });

      } catch (error) {
        tracksNotFound++;
        console.error(`Error processing track "${ytTrack.sourceYtTrackName}":`, error);

        // Update track status to failed
        await updateYtMigrationStatus(userId, ytPlaylistId, 'failed', ytTrack.sourceYtTrackId, {
          migrationErrorMessage: error instanceof Error ? error.message : 'Unknown search error'
        });

        broadcastMigrationEvent({
          type: 'track_complete',
          userId,
          playlistId: ytPlaylistId,
          playlistName: playlistData.playlistName,
          trackId: ytTrack.sourceYtTrackId,
          trackName: ytTrack.sourceYtTrackName,
          trackStatus: 'failed',
          message: `Failed to process: ${ytTrack.sourceYtTrackName}`
        });
      }
    }

    // Create Spotify playlist and add found tracks
    if (foundTracks.length > 0) {
      if (ytPlaylistId === 'liked') {
        try {
          const trackIds = foundTracks.map(ft => ft.spotifyTrack.id);
          await addTracksToSpotifyLiked(spotifyToken, trackIds);
          await updateMatchedTracksAfterTransfer(
            userId,
            ytPlaylistId,
            foundTracks,
            'completed',
            playlistData.playlistName
          );
          console.log(`Added ${trackIds.length} tracks to Spotify liked songs`);

          const avgConfidence = foundTracks.reduce((sum, ft) => sum + ft.confidence, 0) / foundTracks.length;
          console.log(`Average match confidence for liked tracks: ${avgConfidence.toFixed(1)}%`);
        } catch (error) {
          await updateMatchedTracksAfterTransfer(
            userId,
            ytPlaylistId,
            foundTracks,
            'failed',
            playlistData.playlistName,
            error instanceof Error ? error.message : 'Failed to add liked songs on Spotify'
          );
          throw error;
        }
      } else {
        try {
          const newPlaylist = await createSpotifyPlaylist(spotifyToken, playlistData.playlistName);
          newPlaylistId = newPlaylist.id;

          const trackUris = foundTracks.map(ft => ft.spotifyTrack.uri);
          await addTracksToSpotifyPlaylist(spotifyToken, newPlaylistId, trackUris);
          await updateMatchedTracksAfterTransfer(
            userId,
            ytPlaylistId,
            foundTracks,
            'completed',
            playlistData.playlistName
          );

          const avgConfidence = foundTracks.reduce((sum, ft) => sum + ft.confidence, 0) / foundTracks.length;
          const lowConfidenceTracks = foundTracks.filter(ft => ft.confidence < 70).length;

          console.log(`Created Spotify playlist "${newPlaylist.name}" with ${trackUris.length} tracks`);
          console.log(`Average match confidence: ${avgConfidence.toFixed(1)}% (${lowConfidenceTracks} tracks below 70% confidence)`);

          await updateYtMigrationStatus(userId, ytPlaylistId, 'completed', undefined, {
            playlistId: newPlaylistId,
            playlistName: newPlaylist.name,
            playlistUrl: `https://open.spotify.com/playlist/${newPlaylistId}`
          });
        } catch (error) {
          await updateMatchedTracksAfterTransfer(
            userId,
            ytPlaylistId,
            foundTracks,
            'failed',
            playlistData.playlistName,
            error instanceof Error ? error.message : 'Failed to create or populate Spotify playlist'
          );
          throw error;
        }
      }
    }

    // Update playlist status to completed
    if (ytPlaylistId === 'liked' || !newPlaylistId) {
      await updateYtMigrationStatus(userId, ytPlaylistId, 'completed');
    }

    return {
      playlistId: ytPlaylistId,
      playlistName: playlistData.playlistName,
      status: 'success',
      tracksProcessed: ytTracks.length,
      tracksFound,
      tracksNotFound,
      newPlaylistId
    };

  } catch (error) {
    console.error(`Error migrating YouTube playlist ${ytPlaylistId}:`, error);

    // Update status to failed
    await updateYtMigrationStatus(userId, ytPlaylistId, 'failed');

    return {
      playlistId: ytPlaylistId,
      playlistName: 'Unknown',
      status: 'failed',
      tracksProcessed: 0,
      tracksFound: 0,
      tracksNotFound: 0,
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

    // Get target Spotify app details from database
    const targetApp = await AppDetail.findOne({
      userId: body.userId,
      type: 'target-spotify'
    })
      .sort({ createdAt: -1 })
      .lean();

    if (!targetApp) {
      return NextResponse.json(
        { error: 'Target Spotify app details not found' },
        { status: 404 }
      );
    }

    // Generate Spotify token
    const targetRefreshToken = body.targetCode || targetApp.clientSecret;
    const spotifyToken = await generateSpotifyToken(
      targetRefreshToken,
      targetApp.clientId,
      targetApp.clientSecret
    );

    // Get Spotify user profile
    const spotifyProfile = await getSpotifyProfile(spotifyToken);

    console.log(`Starting YouTube to Spotify migration for user ${body.userId}...`);
    console.log(`Target Spotify account: ${spotifyProfile.display_name} (${spotifyProfile.id})`);
    console.log(`Migrating ${body.selectedPlaylistIds.length} YouTube playlists`);

    // Calculate total tracks for progress tracking
    const totalTracksCount = await UserYtTrackMigrationMapping.countDocuments({
      userId: body.userId,
      ytPlaylistId: { $in: body.selectedPlaylistIds }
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
      message: `Starting YouTube to Spotify migration of ${body.selectedPlaylistIds.length} playlists with ${totalTracksCount} tracks`
    });

    // Migrate each selected playlist
    const results: MigrationResult[] = [];
    let completedTracks = 0;

    for (let i = 0; i < body.selectedPlaylistIds.length; i++) {
      const playlistId = body.selectedPlaylistIds[i];
      console.log(`\nMigrating YouTube playlist: ${playlistId}`);

      const progressInfo = {
        currentPlaylist: i + 1,
        totalPlaylists: body.selectedPlaylistIds.length,
        currentTrack: 0,
        totalTracks: totalTracksCount,
        completedTracks
      };

      const result = await migrateYtPlaylist(
        body.userId,
        playlistId,
        spotifyToken,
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
          message: `Completed "${result.playlistName}" - ${result.tracksFound}/${result.tracksProcessed} tracks found and migrated`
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

      console.log(`YouTube playlist ${playlistId} migration: ${result.status}`);
    }

    // Summary
    const successful = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'failed').length;
    const skipped = results.filter(r => r.status === 'skipped').length;
    const totalTracksFound = results.reduce((sum, r) => sum + r.tracksFound, 0);
    const totalTracksNotFound = results.reduce((sum, r) => sum + r.tracksNotFound, 0);

    console.log(`\n=== YouTube to Spotify Migration Summary ===`);
    console.log(`Total playlists: ${results.length}`);
    console.log(`Successful: ${successful}`);
    console.log(`Failed: ${failed}`);
    console.log(`Skipped: ${skipped}`);
    console.log(`Total tracks processed: ${completedTracks}`);
    console.log(`Total tracks found on Spotify: ${totalTracksFound}`);
    console.log(`Total tracks not found: ${totalTracksNotFound}`);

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
      message: `YouTube to Spotify migration completed: ${successful} successful, ${failed} failed, ${skipped} skipped. Found ${totalTracksFound}/${completedTracks} tracks on Spotify`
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
        totalTracks: completedTracks,
        tracksFound: totalTracksFound,
        tracksNotFound: totalTracksNotFound
      }
    });

  } catch (error) {
    console.error('Error in YouTube migration API:', error);

    // Broadcast error event
    broadcastMigrationEvent({
      type: 'error',
      userId: body.userId,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'YouTube to Spotify migration failed due to an unexpected error'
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
