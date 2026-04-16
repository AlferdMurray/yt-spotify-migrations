import mongoose, { Schema, Model, Document } from 'mongoose';

export interface UserYtTrackMigrationMappingDocument extends Document {
  userId: string;
  ytPlaylistId: string;
  sourceYtTrackId: string;
  sourceYtTrackName: string;
  sourceYtTrackUri: string;
  sourceYtTrackUrl: string;
  sourceYtTrackThumbnail: string;
  sourceYtArtistName: string;
  targetSpotifyTrackId?: string;
  targetSpotifyTrackName?: string;
  targetSpotifyTrackUri?: string;
  targetSpotifyTrackUrl?: string;
  targetSpotifyTrackThumbnail?: string;
  targetSpotifyArtists?: string; // JSON string of artists array
  targetSpotifyAlbum?: string;
  targetSpotifyDuration?: number; // Duration in milliseconds
  migrationStatus: 'pending' | 'in_progress' | 'completed' | 'failed' | 'not_found';
  migrationAttempts: number;
  lastMigrationAttempt?: Date;
  migrationErrorMessage?: string;
  searchQuery?: string; // The query used to search for this track on Spotify
  matchConfidence?: number; // Confidence score of the match (0-100)
  matchStrategy?: string;
  matchNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserYtTrackMigrationMappingSchema = new Schema<UserYtTrackMigrationMappingDocument>(
  {
    userId: { type: String, required: true, index: true },
    ytPlaylistId: { type: String, required: true },
    sourceYtTrackId: { type: String, required: true },
    sourceYtTrackName: { type: String, required: true },
    sourceYtTrackUri: { type: String, required: true },
    sourceYtTrackUrl: { type: String, required: true },
    sourceYtTrackThumbnail: { type: String, default: '' },
    sourceYtArtistName: { type: String, default: null },
    targetSpotifyTrackId: { type: String, default: null },
    targetSpotifyTrackName: { type: String, default: null },
    targetSpotifyTrackUri: { type: String, default: null },
    targetSpotifyTrackUrl: { type: String, default: null },
    targetSpotifyTrackThumbnail: { type: String, default: null },
    targetSpotifyArtists: { type: String, default: null }, // JSON string
    targetSpotifyAlbum: { type: String, default: null },
    targetSpotifyDuration: { type: Number, default: null },
    migrationStatus: { 
      type: String, 
      enum: ['pending', 'in_progress', 'completed', 'failed', 'not_found'], 
      default: 'pending' 
    },
    migrationAttempts: { type: Number, default: 0 },
    lastMigrationAttempt: { type: Date, default: null },
    migrationErrorMessage: { type: String, default: null },
    searchQuery: { type: String, default: null },
    matchConfidence: { type: Number, default: null, min: 0, max: 100 },
    matchStrategy: { type: String, default: null },
    matchNotes: { type: String, default: null }
  },
  { 
    collection: 'user_yt_tracks_migration_mappings', 
    timestamps: true 
  }
);

// Create compound index for duplicate prevention
UserYtTrackMigrationMappingSchema.index(
  { userId: 1, ytPlaylistId: 1, sourceYtTrackId: 1 }, 
  { unique: true }
);

// Additional indexes for efficient queries
UserYtTrackMigrationMappingSchema.index({ userId: 1, ytPlaylistId: 1 });
UserYtTrackMigrationMappingSchema.index({ migrationStatus: 1 });
UserYtTrackMigrationMappingSchema.index({ userId: 1, migrationStatus: 1 });
UserYtTrackMigrationMappingSchema.index({ targetSpotifyTrackId: 1 });

export const UserYtTrackMigrationMapping: Model<UserYtTrackMigrationMappingDocument> =
  (mongoose.models.UserYtTrackMigrationMapping as Model<UserYtTrackMigrationMappingDocument>) ||
  mongoose.model<UserYtTrackMigrationMappingDocument>(
    'UserYtTrackMigrationMapping', 
    UserYtTrackMigrationMappingSchema, 
    'user_yt_tracks_migration_mappings'
  );
