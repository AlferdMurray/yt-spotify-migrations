
import axios from 'axios';
import qs from 'qs';
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';
import { bulkInsertMigrationData } from '@/lib/bulkMigrationInsert';
import { getExistingMigrationData } from '@/lib/getMigrationData';

// Type definitions
interface SpotifyPlaylist {
  id: string;
  name: string;
  tracks: {
    total: number;
  };
  images: {
    url: string;
  }[];
  tracksData?: PlaylistTrack[];
}

interface SpotifyPlaylistsResponse {
  items: SpotifyPlaylist[];
  next: string | null;
}

interface SpotifyTracksResponse {
  total: number;
}

interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  thumbnail: string;
  tracks: PlaylistTrack[];
}

interface RequestBody {
  code: string;
  userId: string;
}

interface SpotifyPlaylistTracksResponse {
  items: {
    track: {
      id: string;
      name: string;
      uri: string;
      duration_ms: number;
      artists: { name: string }[];
      album: { name: string; images?: { url: string }[] };
      external_urls: { spotify: string };
      status: 'pending' | 'completed' | 'not_found';
    } | null;
  }[];
  next: string | null;
}

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;  
  status: 'pending' | 'completed' | 'not_found';
  artists?: string[];
}

// Next.js API route handler
export async function POST(request: NextRequest) {
  try {
    const body: RequestBody = await request.json();
    // Fetch source credentials for this user from app_details
    if (!body.userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }
    await connectToDatabase();

    // First, check if we already have migration data for this user
    const existingData = await getExistingMigrationData(body.userId);
    if (existingData.hasData && existingData.playlists.length > 0) {
      console.log(`Returning existing migration data for user: ${body.userId}`);
      return NextResponse.json(existingData.playlists, { status: 200 });
    }

    console.log(`No existing data found for user: ${body.userId}, fetching from Spotify...`);
    
    // Fetch source credentials for this user from app_details
    const sourceApp = await AppDetail.findOne({ userId: body.userId, type: 'source-spotify' })
      .sort({ createdAt: -1 })
      .lean();
    if (!sourceApp) {
      return NextResponse.json({ error: 'Source app details not found' }, { status: 404 });
    }

    if (!body.code) {
      return NextResponse.json(
        { error: 'sourceRefreshToken is required' },
        { status: 400 }
      );
    }

    const token = await generateToken(body.code, sourceApp.clientId, sourceApp.clientSecret);

    let config = {
      method: "GET" as const,
      url: 'https://api.spotify.com/v1/me/playlists',
      headers: {
        Authorization: "Bearer " + token
      }
    };

    const playlists: SpotifyPlaylist[] = [];

    // Fetch all playlists with pagination
    while (true) {
      const result = await axios(config);
      const data: SpotifyPlaylistsResponse = result.data;

      playlists.push(...data.items);

      if (!data.next) {
        break;
      } else {
        config.url = data.next;
      }
    }

    // For each playlist, fetch all tracks and attach to the playlist
    for (const pl of playlists) {
      const tracks: PlaylistTrack[] = [];
      let nextUrl: string | null = `https://api.spotify.com/v1/playlists/${pl.id}/tracks?limit=100`;
      while (nextUrl) {
        const tracksConfig = {
          method: "GET" as const,
          url: nextUrl,
          headers: { Authorization: "Bearer " + token }
        };
        const tracksResp = await axios(tracksConfig);
        const tracksData: SpotifyPlaylistTracksResponse = tracksResp.data;
        for (const item of tracksData.items) {
          if (!item.track) continue;
          const t = item.track;
          tracks.push({
            id: t.id,
            name: t.name,
            uri: t.uri,
            trackUrl: t.external_urls.spotify,
            thumbnail: t.album?.images?.[0]?.url ?? '',
            status: 'pending',
            artists: t.artists?.map((artist) => artist.name) || []
          });
        }
        nextUrl = tracksData.next;
      }
      pl.tracksData = tracks;
    }



    // Map playlists to summary format with deduplication
    const playlistSummaries: PlaylistSummary[] = playlists.map((playlist) => {
      const tracks = playlist.tracksData || [];
      
      // Remove duplicates based on track ID
      const uniqueTracks = tracks.filter((track, index, array) => {
        // Skip tracks with invalid IDs
        if (!track.id || track.id.trim() === '') {
          return false;
        }
        // Keep only the first occurrence of each track ID
        return array.findIndex(t => t.id === track.id) === index;
      });

      console.log(`Playlist ${playlist.id} (${playlist.name}): ${tracks.length} tracks → ${uniqueTracks.length} unique tracks (${tracks.length - uniqueTracks.length} duplicates removed)`);

      return {
        id: playlist.id,
        name: playlist.name,
        trackCount: uniqueTracks.length, // Use deduplicated count
        tracks: uniqueTracks,
        thumbnail: playlist.images.length > 0 ? playlist.images[0].url : ''
      };
    });

    // Get liked songs count
    const songs: PlaylistTrack[] = [];
    config.url = 'https://api.spotify.com/v1/me/tracks?limit=50';
    while (true) {
      const songsResponse = await axios(config);
      const songsData: SpotifyPlaylistTracksResponse = songsResponse.data;
      songs.push(...songsData.items.map((item) => ({
        id: item.track?.id ?? '',
        name: item.track?.name ?? '',
        uri: item.track?.uri ?? '',
        trackUrl: item.track?.external_urls.spotify ?? '',
        thumbnail: item.track?.album?.images?.[0]?.url ?? '',
        status: item.track?.status ?? 'pending',
        artists: item.track?.artists?.map((artist) => artist.name) || []
      })));
      if (!songsData.next) {
        break;
      } else {
        config.url = songsData.next;
      }
    }


    // Remove duplicates from liked songs as well
    const uniqueLikedSongs = songs.filter((song, index, array) => {
      // Skip songs with invalid IDs
      if (!song.id || song.id.trim() === '') {
        return false;
      }
      // Keep only the first occurrence of each song ID
      return array.findIndex(s => s.id === song.id) === index;
    });

    console.log(`Liked Songs: ${songs.length} songs → ${uniqueLikedSongs.length} unique songs (${songs.length - uniqueLikedSongs.length} duplicates removed)`);

    playlistSummaries.push({
      id: 'liked',
      name: 'Liked Songs',
      trackCount: uniqueLikedSongs.length, // Use deduplicated count
      thumbnail: '',
      tracks: uniqueLikedSongs
    });

    // Log summary of deduplication
    const totalOriginalTracks = playlistSummaries.reduce((sum, playlist) => {
      // We need to calculate this differently since we already deduplicated
      return sum + playlist.trackCount;
    }, 0);
    
    console.log(`\n=== Deduplication Summary ===`);
    console.log(`Total playlists processed: ${playlistSummaries.length}`);
    console.log(`Total unique tracks after deduplication: ${totalOriginalTracks}`);

    // Bulk insert migration data into MongoDB
    try {
      const insertionResult = await bulkInsertMigrationData(body.userId, playlistSummaries);
      
      console.log('Migration data insertion completed:', insertionResult);
      
      // Log any issues found during insertion
      if (insertionResult.tracksSkipped > 0 || insertionResult.invalidTracks > 0) {
        console.warn(`Data quality issues detected:`, {
          tracksSkippedDueToDuplicates: insertionResult.tracksSkipped,
          tracksSkippedDueToInvalidIds: insertionResult.invalidTracks,
          totalTracksProcessed: insertionResult.tracksInserted + insertionResult.tracksDuplicated + insertionResult.tracksSkipped + insertionResult.invalidTracks
        });
      }
      
      return NextResponse.json(playlistSummaries);
    } catch (insertError) {
      console.error('Error inserting migration data:', insertError);
      // Return playlists data even if insertion fails, but with warning
      return NextResponse.json({
        playlists: playlistSummaries,
        warning: 'Playlists fetched successfully but failed to save migration data',
        migrationData: null
      }, { status: 200 });
    }

  } catch (error) {
    console.error('Error fetching Spotify playlists:', error);
    return NextResponse.json(
      { error: 'Failed to fetch playlists' },
      { status: 400 }
    );
  }
}

async function generateToken(code: string, clientId: string, clientSecret: string): Promise<string> {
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
        refresh_token: code,
      })
    };

    const response = await axios(config);
    return response.data.access_token;
  } catch (error) {
    console.error('Error generating token:', error);
    throw error;
  }
}
