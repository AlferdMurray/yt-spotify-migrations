import mongoose, { Schema, Model, Document } from 'mongoose';

export interface AppDetailDocument extends Document {
  client: string;
  clientId: string;
  clientSecret: string;
  email: string;
  type: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

const AppDetailSchema = new Schema<AppDetailDocument>(
  {
    client: { type: String, required: true },
    clientId: { type: String, required: true },
    clientSecret: { type: String, required: true },
    email: { type: String, required: true },
    type: { type: String, required: true },
    userId: { type: String, required: true }
  },
  { collection: 'app_details', timestamps: true }
);

export const AppDetail: Model<AppDetailDocument> =
  (mongoose.models.AppDetail as Model<AppDetailDocument>) ||
  mongoose.model<AppDetailDocument>('AppDetail', AppDetailSchema, 'app_details');


