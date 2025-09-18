import mongoose, { Schema, Model, Document } from 'mongoose';

export interface UserSpotifyPlaylistMigrationMappingDocument extends Document {
  userId: string;
  spotifyPlaylistId: string;
  playlistName: string;
  trackCount: number;
  thumbnail: string;
  migrationStatus: 'pending' | 'in_progress' | 'completed' | 'failed';
  createdAt: Date;
  updatedAt: Date;
}

const UserSpotifyPlaylistMigrationMappingSchema = new Schema<UserSpotifyPlaylistMigrationMappingDocument>(
  {
    userId: { type: String, required: true, index: true },
    spotifyPlaylistId: { type: String, required: true },
    playlistName: { type: String, required: true },
    trackCount: { type: Number, required: true, default: 0 },
    thumbnail: { type: String, default: '' },
    migrationStatus: { 
      type: String, 
      enum: ['pending', 'in_progress', 'completed', 'failed'], 
      default: 'pending' 
    }
  },
  { 
    collection: 'user_spotify_playlist_migration_mappings', 
    timestamps: true 
  }
);

// Create compound index for duplicate prevention
UserSpotifyPlaylistMigrationMappingSchema.index(
  { userId: 1, spotifyPlaylistId: 1 }, 
  { unique: true }
);

export const UserSpotifyPlaylistMigrationMapping: Model<UserSpotifyPlaylistMigrationMappingDocument> =
  (mongoose.models.UserSpotifyPlaylistMigrationMapping as Model<UserSpotifyPlaylistMigrationMappingDocument>) ||
  mongoose.model<UserSpotifyPlaylistMigrationMappingDocument>(
    'UserSpotifyPlaylistMigrationMapping', 
    UserSpotifyPlaylistMigrationMappingSchema, 
    'user_spotify_playlist_migration_mappings'
  );
