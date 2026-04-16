import { NextRequest } from 'next/server';

// Store active SSE connections
const connections = new Map<string, ReadableStreamDefaultController>();

interface MigrationEvent {
  type: 'connected' | 'start' | 'playlist_start' | 'playlist_complete' | 'playlist_error' | 'track_complete' | 'complete' | 'error';
  userId: string;
  playlistId?: string;
  playlistName?: string;
  trackId?: string;
  trackName?: string;
  status?: 'pending' | 'completed' | 'not_found';
  sourceArtistName?: string;
  searchQuery?: string;
  matchConfidence?: number | null;
  targetTrackName?: string;
  targetTrackUrl?: string;
  targetTrackArtists?: string[];
  targetTrackAlbum?: string;
  targetTrackThumbnail?: string;
  progress?: {
    currentPlaylist: number;
    totalPlaylists: number;
    currentTrack: number;
    totalTracks: number;
    completedTracks: number;
  };
  message?: string;
  error?: string;
}

// Function to broadcast events to specific user
export function broadcastMigrationEvent(event: MigrationEvent) {
  console.log(`Attempting to broadcast ${event.type} event to user ${event.userId}`);
  console.log(`Active connections: ${connections.size}, User has connection: ${connections.has(event.userId)}`);
  
  const controller = connections.get(event.userId);
  if (controller) {
    try {
      const data = JSON.stringify(event);
      console.log(`Broadcasting event data:`, data);
      controller.enqueue(`data: ${data}\n\n`);
      console.log(`✅ Successfully broadcast ${event.type} event`);
    } catch (error) {
      console.error('Error broadcasting migration event:', error);
      // Remove dead connection
      connections.delete(event.userId);
    }
  } else {
    console.error(`❌ No SSE connection found for user ${event.userId}`);
    console.log(`Available connections:`, Array.from(connections.keys()));
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');
  
  if (!userId) {
    return new Response('Missing userId parameter', { status: 400 });
  }

  // Create a ReadableStream for Server-Sent Events
  const stream = new ReadableStream({
    start(controller) {
      // Store the controller for this user
      connections.set(userId, controller);
      
      // Send initial connection message
      controller.enqueue(`data: ${JSON.stringify({ 
        type: 'connected', 
        userId, 
        message: 'Migration event stream connected' 
      })}\n\n`);
      
      console.log(`SSE connection established for user: ${userId}`);
    },
    cancel() {
      // Clean up when connection is closed
      connections.delete(userId);
      console.log(`SSE connection closed for user: ${userId}`);
    }
  });

  // Return SSE response
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': 'Cache-Control',
      'X-Accel-Buffering': 'no', // Disable buffering for better streaming
    },
  });
}

// Export the broadcast function for use in other modules
export { type MigrationEvent };
