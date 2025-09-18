import mongoose, { Schema, Model, Document } from 'mongoose';

export interface UserYtPlaylistMigrationMappingDocument extends Document {
  userId: string;
  ytPlaylistId: string;
  playlistName: string;
  trackCount: number;
  thumbnail: string;
  migrationStatus: 'pending' | 'in_progress' | 'completed' | 'failed';
  targetSpotifyPlaylistId?: string;
  targetSpotifyPlaylistName?: string;
  targetSpotifyPlaylistUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserYtPlaylistMigrationMappingSchema = new Schema<UserYtPlaylistMigrationMappingDocument>(
  {
    userId: { type: String, required: true, index: true },
    ytPlaylistId: { type: String, required: true },
    playlistName: { type: String, required: true },
    trackCount: { type: Number, required: true, default: 0 },
    thumbnail: { type: String, default: '' },
    migrationStatus: { 
      type: String, 
      enum: ['pending', 'in_progress', 'completed', 'failed'], 
      default: 'pending' 
    },
    targetSpotifyPlaylistId: { type: String, default: null },
    targetSpotifyPlaylistName: { type: String, default: null },
    targetSpotifyPlaylistUrl: { type: String, default: null }
  },
  { 
    collection: 'user_yt_playlist_migration_mappings', 
    timestamps: true 
  }
);

// Create compound index for duplicate prevention
UserYtPlaylistMigrationMappingSchema.index(
  { userId: 1, ytPlaylistId: 1 }, 
  { unique: true }
);

export const UserYtPlaylistMigrationMapping: Model<UserYtPlaylistMigrationMappingDocument> =
  (mongoose.models.UserYtPlaylistMigrationMapping as Model<UserYtPlaylistMigrationMappingDocument>) ||
  mongoose.model<UserYtPlaylistMigrationMappingDocument>(
    'UserYtPlaylistMigrationMapping', 
    UserYtPlaylistMigrationMappingSchema, 
    'user_yt_playlist_migration_mappings'
  );
