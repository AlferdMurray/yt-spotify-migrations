import mongoose, { Schema, Model, Document } from 'mongoose';

export interface UserSpotifyTrackMigrationMappingDocument extends Document {
  userId: string;
  spotifyPlaylistId: string;
  spotifyTrackId: string;
  trackName: string;
  trackUri: string;
  trackUrl: string;
  thumbnail: string;
  migrationStatus: 'pending' | 'in_progress' | 'completed' | 'failed';
  youtubeVideoId?: string;
  youtubeVideoUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSpotifyTrackMigrationMappingSchema = new Schema<UserSpotifyTrackMigrationMappingDocument>(
  {
    userId: { type: String, required: true, index: true },
    spotifyPlaylistId: { type: String, required: true },
    spotifyTrackId: { type: String, required: true },
    trackName: { type: String, required: true },
    trackUri: { type: String, required: true },
    trackUrl: { type: String, required: true },
    thumbnail: { type: String, default: '' },
    migrationStatus: { 
      type: String, 
      enum: ['pending', 'in_progress', 'completed', 'failed'], 
      default: 'pending' 
    },
    youtubeVideoId: { type: String, default: null },
    youtubeVideoUrl: { type: String, default: null }
  },
  { 
    collection: 'user_spotify_tracks_migration_mappings', 
    timestamps: true 
  }
);

// Create compound index for duplicate prevention
UserSpotifyTrackMigrationMappingSchema.index(
  { userId: 1, spotifyPlaylistId: 1, spotifyTrackId: 1 }, 
  { unique: true }
);

// Additional indexes for efficient queries
UserSpotifyTrackMigrationMappingSchema.index({ userId: 1, spotifyPlaylistId: 1 });
UserSpotifyTrackMigrationMappingSchema.index({ migrationStatus: 1 });

export const UserSpotifyTrackMigrationMapping: Model<UserSpotifyTrackMigrationMappingDocument> =
  (mongoose.models.UserSpotifyTrackMigrationMapping as Model<UserSpotifyTrackMigrationMappingDocument>) ||
  mongoose.model<UserSpotifyTrackMigrationMappingDocument>(
    'UserSpotifyTrackMigrationMapping', 
    UserSpotifyTrackMigrationMappingSchema, 
    'user_spotify_tracks_migration_mappings'
  );
