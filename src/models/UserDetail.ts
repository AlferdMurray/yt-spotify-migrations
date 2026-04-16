import mongoose, { Schema, Model, Document } from 'mongoose';

export interface UserDetailDocument extends Document {
  username: string;
  email: string;
  password: string;
  resetPasswordTokenHash?: string;
  resetPasswordExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserDetailSchema = new Schema<UserDetailDocument>(
  {
    username: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true, unique: true },
    password: { type: String, required: true },
    resetPasswordTokenHash: { type: String, default: null },
    resetPasswordExpiresAt: { type: Date, default: null }
  },
  { collection: 'user_details', timestamps: true }
);

export const UserDetail: Model<UserDetailDocument> =
  (mongoose.models.UserDetail as Model<UserDetailDocument>) ||
  mongoose.model<UserDetailDocument>('UserDetail', UserDetailSchema, 'user_details');


