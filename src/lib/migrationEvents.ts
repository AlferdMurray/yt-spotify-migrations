import type { MigrationTrackStatus } from '@/lib/migrationInsightsShared';

// Store active SSE connections
const connections = new Map<string, ReadableStreamDefaultController>();

export interface MigrationEvent {
  type: 'start' | 'playlist_start' | 'playlist_complete' | 'playlist_error' | 'track_complete' | 'complete' | 'error';
  userId: string;
  playlistId?: string;
  playlistName?: string;
  trackId?: string;
  trackName?: string;
  trackStatus?: MigrationTrackStatus;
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

export function registerMigrationConnection(userId: string, controller: ReadableStreamDefaultController) {
  connections.set(userId, controller);
}

export function unregisterMigrationConnection(userId: string) {
  connections.delete(userId);
}

export function broadcastMigrationEvent(event: MigrationEvent) {
  console.log(`Attempting to broadcast ${event.type} event to user ${event.userId}`);
  console.log(`Active connections: ${connections.size}, User has connection: ${connections.has(event.userId)}`);

  const controller = connections.get(event.userId);
  if (controller) {
    try {
      const data = JSON.stringify(event);
      console.log(`Broadcasting event data:`, data);
      controller.enqueue(`data: ${data}\n\n`);
      console.log(`Successfully broadcast ${event.type} event`);
    } catch (error) {
      console.error('Error broadcasting migration event:', error);
      connections.delete(event.userId);
    }
  } else {
    console.error(`No SSE connection found for user ${event.userId}`);
    console.log(`Available connections:`, Array.from(connections.keys()));
  }
}
