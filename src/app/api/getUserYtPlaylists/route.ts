import axios from 'axios';
import qs from 'qs';
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';
import { bulkInsertYtMigrationData } from '@/lib/bulkYtMigrationInsert';
import { getExistingYtMigrationData } from '@/lib/getYtMigrationData';

// Type definitions for YouTube API
interface YouTubePlaylist {
  id: string;
  snippet: {
    title: string;
    thumbnails: {
      default?: { url: string };
      medium?: { url: string };
      high?: { url: string };
    };
  };
  contentDetails: {
    itemCount: number;
  };
  tracksData?: PlaylistTrack[];
}

interface YouTubePlaylistsResponse {
  items: YouTubePlaylist[];
  nextPageToken?: string;
}

interface YouTubePlaylistItemsResponse {
  items: {
    snippet: {
      resourceId: {
        videoId: string;
      };
      title: string;
      thumbnails: {
        default?: { url: string };
        medium?: { url: string };
        high?: { url: string };
      };
      categoryId: string;
      videoOwnerChannelTitle?: string;
      channelTitle?: string;
    };
  }[];
  nextPageToken?: string;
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

interface PlaylistTrack {
  id: string;
  name: string;
  uri: string;
  trackUrl: string;
  thumbnail: string;  
  status: 'pending' | 'completed' | 'not_found';
  sourceYtArtistName: string;
  artists?: string[];
}

interface YouTubeVideoDetails {
  id: string;
  snippet: {
    categoryId: string;
    title: string;
  };
}

interface YouTubeVideosResponse {
  items: YouTubeVideoDetails[];
}

// Helper function to check if videos are music (category ID 10 is Music)
async function checkIfVideosAreMusic(videoIds: string[], token: string): Promise<Set<string>> {
  const musicVideoIds = new Set<string>();
  
  // Process videos in batches of 50 (YouTube API limit)
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    
    const params = new URLSearchParams({
      part: 'snippet',
      id: batch.join(',')
    });

    const config = {
      method: "GET" as const,
      url: `https://www.googleapis.com/youtube/v3/videos?${params.toString()}`,
      headers: { Authorization: "Bearer " + token }
    };

    try {
      const response = await axios(config);
      const data: YouTubeVideosResponse = response.data;
      
      data.items.forEach(video => {
        // Category ID 10 is Music & Audio
        if (video.snippet.categoryId === '10') {
          musicVideoIds.add(video.id);
        }
      });
    } catch (error) {
      console.error(`Error checking video categories for batch starting at ${i}:`, error);
      // Continue with other batches even if one fails
    }
  }
  
  return musicVideoIds;
}

// Helper function to determine if a playlist has any music
function hasAnyMusic(tracks: PlaylistTrack[], musicVideoIds: Set<string>): boolean {
  if (tracks.length === 0) return false;
  
  const musicTrackCount = tracks.filter(track => musicVideoIds.has(track.id)).length;
  
  // Keep playlist if it has any music tracks at all
  return musicTrackCount > 0;
}

// Helper function to filter tracks to keep only music tracks
function filterMusicTracks(tracks: PlaylistTrack[], musicVideoIds: Set<string>): PlaylistTrack[] {
  return tracks.filter(track => musicVideoIds.has(track.id));
}

// Next.js API route handler
export async function POST(request: NextRequest) {
  try {
    const body: RequestBody = await request.json();
    
    if (!body.userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }
    
    await connectToDatabase();

    // First, check if we already have migration data for this user
    const existingData = await getExistingYtMigrationData(body.userId);
    if (existingData.hasData && existingData.playlists.length > 0) {
      console.log(`Returning existing migration data for user: ${body.userId}`);
      return NextResponse.json(existingData.playlists, { status: 200 });
    }

    console.log(`No existing data found for user: ${body.userId}, fetching from YouTube...`);
    
    // Fetch YouTube app details for this user from app_details
    const sourceApp = await AppDetail.findOne({ userId: body.userId, type: 'source-youtube' })
      .sort({ createdAt: -1 })
      .lean();
    if (!sourceApp) {
      return NextResponse.json({ error: 'YouTube app details not found' }, { status: 404 });
    }

    if (!body.code) {
      return NextResponse.json(
        { error: 'Authorization code is required' },
        { status: 400 }
      );
    }

    const token = await generateYouTubeToken(body.code, sourceApp.clientId, sourceApp.clientSecret);

    // Fetch all playlists with pagination
    const playlists: YouTubePlaylist[] = [];
    let nextPageToken: string | undefined = undefined;

    while (true) {
      const params = new URLSearchParams({
        part: 'snippet,contentDetails',
        mine: 'true',
        maxResults: '50'
      });
      
      if (nextPageToken) {
        params.append('pageToken', nextPageToken);
      }

      const config = {
        method: "GET" as const,
        url: `https://www.googleapis.com/youtube/v3/playlists?${params.toString()}`,
        headers: {
          Authorization: "Bearer " + token
        }
      };

      const result = await axios(config);
      const data: YouTubePlaylistsResponse = result.data;

      playlists.push(...data.items);

      if (!data.nextPageToken) {
        break;
      } else {
        nextPageToken = data.nextPageToken;
      }
    }

    // For each playlist, fetch all tracks
    for (const pl of playlists) {
      const tracks: PlaylistTrack[] = [];
      let playlistNextPageToken: string | undefined = undefined;

      while (true) {
        const params = new URLSearchParams({
          part: 'snippet,contentDetails',
          playlistId: pl.id,
          maxResults: '50'
        });
        
        if (playlistNextPageToken) {
          params.append('pageToken', playlistNextPageToken);
        }

        const tracksConfig = {
          method: "GET" as const,
          url: `https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`,
          headers: { Authorization: "Bearer " + token }
        };

        const tracksResp = await axios(tracksConfig);
        const tracksData: YouTubePlaylistItemsResponse = tracksResp.data;

        for (const item of tracksData.items) {
          const videoId = item.snippet.resourceId.videoId;
          
          // Try to get artist name from available fields
          const artistName = item.snippet.videoOwnerChannelTitle || '';
          
          // Debug log to see what's available
          if (!item.snippet.videoOwnerChannelTitle && !item.snippet.channelTitle) {
            console.warn(`No artist info available for video: ${item.snippet.title}`, {
              availableFields: Object.keys(item.snippet)
            });
          }
          
          tracks.push({
            id: videoId,
            name: item.snippet.title,
            uri: `https://www.youtube.com/watch?v=${videoId}`,
            trackUrl: `https://www.youtube.com/watch?v=${videoId}`,
            thumbnail: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url || '',
            status: 'pending',
            sourceYtArtistName: artistName,
            artists: artistName ? [artistName] : []
          });
        }

        if (!tracksData.nextPageToken) {
          break;
        } else {
          playlistNextPageToken = tracksData.nextPageToken;
        }
      }
      pl.tracksData = tracks;
    }

    // Collect all unique video IDs from all playlists for batch music checking
    const allVideoIds = new Set<string>();
    playlists.forEach(pl => {
      pl.tracksData?.forEach(track => {
        if (track.id) allVideoIds.add(track.id);
      });
    });

    console.log(`Checking ${allVideoIds.size} unique videos for music category...`);
    
    // Check which videos are music
    const musicVideoIds = await checkIfVideosAreMusic(Array.from(allVideoIds), token);
    console.log(`Found ${musicVideoIds.size} music videos out of ${allVideoIds.size} total videos`);

    // Filter playlists to keep only those that have any music, and filter tracks to keep only music
    const playlistsWithMusic: YouTubePlaylist[] = [];
    const filteredOutPlaylists: { name: string; totalTracks: number }[] = [];

    for (const pl of playlists) {
      const tracks = pl.tracksData || [];
      
      if (hasAnyMusic(tracks, musicVideoIds)) {
        // Filter the tracks to keep only music tracks
        const musicTracks = filterMusicTracks(tracks, musicVideoIds);
        pl.tracksData = musicTracks; // Update playlist with only music tracks
        
        playlistsWithMusic.push(pl);
        console.log(`✓ Keeping playlist "${pl.snippet.title}" (${musicTracks.length} music tracks out of ${tracks.length} total tracks)`);
      } else {
        filteredOutPlaylists.push({ 
          name: pl.snippet.title, 
          totalTracks: tracks.length 
        });
        console.log(`✗ Filtering out playlist "${pl.snippet.title}" (0 music tracks out of ${tracks.length} total tracks)`);
      }
    }

    console.log(`\n=== Music Filtering Summary ===`);
    console.log(`Original playlists: ${playlists.length}`);
    console.log(`Playlists with music kept: ${playlistsWithMusic.length}`);
    console.log(`Playlists with no music filtered out: ${filteredOutPlaylists.length}`);
    if (filteredOutPlaylists.length > 0) {
      console.log('Filtered out playlists:', filteredOutPlaylists);
    }

    // Map playlists with music to summary format with deduplication
    const playlistSummaries: PlaylistSummary[] = playlistsWithMusic.map((playlist) => {
      const tracks = playlist.tracksData || [];
      
      // Remove duplicates based on video ID
      const uniqueTracks = tracks.filter((track, index, array) => {
        // Skip tracks with invalid IDs
        if (!track.id || track.id.trim() === '') {
          return false;
        }
        // Keep only the first occurrence of each track ID
        return array.findIndex(t => t.id === track.id) === index;
      });

      console.log(`Playlist ${playlist.id} (${playlist.snippet.title}): ${tracks.length} tracks → ${uniqueTracks.length} unique tracks (${tracks.length - uniqueTracks.length} duplicates removed)`);

      return {
        id: playlist.id,
        name: playlist.snippet.title,
        trackCount: uniqueTracks.length,
        tracks: uniqueTracks,
        thumbnail: playlist.snippet.thumbnails.medium?.url || playlist.snippet.thumbnails.default?.url || ''
      };
    });

    // Get liked videos (YouTube equivalent of Spotify's liked songs)
    const likedMusic: PlaylistTrack[] = [];
    let likedNextPageToken: string | undefined = undefined;

    while (true) {
      const params = new URLSearchParams({
        part: 'snippet,contentDetails',
        playlistId: 'LM',
        maxResults: '50'
      });
      
      if (likedNextPageToken) {
        params.append('pageToken', likedNextPageToken);
      }

      const config = {
        method: "GET" as const,
        url: `https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`,
        headers: {
          Authorization: "Bearer " + token
        }
      };

      const likedResponse = await axios(config);
      const likedData = likedResponse.data;

      likedMusic.push(...likedData.items.map((item: any) => ({
        id: item.snippet.resourceId.videoId,
        name: item.snippet.title,
        uri: `https://www.youtube.com/watch?v=${item.snippet.resourceId.videoId}`,
        trackUrl: `https://www.youtube.com/watch?v=${item.snippet.resourceId.videoId}`,
        thumbnail: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url || '',
        status: 'pending' as const,
        sourceYtArtistName: item.snippet.videoOwnerChannelTitle || '',
        artists: item.snippet.videoOwnerChannelTitle ? [item.snippet.videoOwnerChannelTitle] : []
      })));

      if (!likedData.nextPageToken) {
        break;
      } else {
        likedNextPageToken = likedData.nextPageToken;
      }
    }

    // Remove duplicates from liked music and filter to keep only music tracks
    const uniqueLikedVideos = likedMusic.filter((video, index, array) => {
      // Skip videos with invalid IDs
      if (!video.id || video.id.trim() === '') {
        return false;
      }
      // Keep only the first occurrence of each video ID
      return array.findIndex(v => v.id === video.id) === index;
    });

    // Filter liked videos to keep only music tracks
    const musicLikedVideos = uniqueLikedVideos;

    console.log(`Liked Music: ${likedMusic.length} videos → ${uniqueLikedVideos.length} unique videos → ${musicLikedVideos.length} music videos`);
    console.log(`Filtered out ${uniqueLikedVideos.length - musicLikedVideos.length} non-music videos from liked music`);

    if (musicLikedVideos.length > 0) {
      playlistSummaries.push({
        id: 'liked',
        name: 'Liked Music',
        trackCount: musicLikedVideos.length,
        thumbnail: '',
        tracks: musicLikedVideos
      });
    }

    // Log summary of deduplication
    const totalOriginalTracks = playlistSummaries.reduce((sum, playlist) => {
      return sum + playlist.trackCount;
    }, 0);
    
    console.log(`\n=== YouTube Deduplication Summary ===`);
    console.log(`Total playlists processed: ${playlistSummaries.length}`);
    console.log(`Total unique tracks after deduplication: ${totalOriginalTracks}`);

    // Bulk insert migration data into MongoDB
    try {
      const insertionResult = await bulkInsertYtMigrationData(body.userId, playlistSummaries);
      
      console.log('YouTube migration data insertion completed:', insertionResult);
      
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
      console.error('Error inserting YouTube migration data:', insertError);
      // Return playlists data even if insertion fails, but with warning
      return NextResponse.json({
        playlists: playlistSummaries,
        warning: 'Playlists fetched successfully but failed to save migration data',
        migrationData: null
      }, { status: 200 });
    }

  } catch (error) {
    console.error('Error fetching YouTube playlists:', error);
    return NextResponse.json(
      { error: 'Failed to fetch YouTube playlists' },
      { status: 400 }
    );
  }
}

async function generateYouTubeToken(code: string, clientId: string, clientSecret: string): Promise<string> {
  try {
    const config = {
      method: "POST" as const,
      url: "https://oauth2.googleapis.com/token",
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      data: qs.stringify({
        grant_type: 'refresh_token',
        refresh_token: code,
        client_id: clientId,
        client_secret: clientSecret
      })
    };

    const response = await axios(config);
    return response.data.access_token;
  } catch (error) {
    console.error('Error generating YouTube token:', error);
    throw error;
  }
}
