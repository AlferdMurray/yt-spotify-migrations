import mongoose from 'mongoose';

declare global {
  // eslint-disable-next-line no-var
  var __mongooseConn: Promise<typeof mongoose> | undefined;
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (global.__mongooseConn) {
    return global.__mongooseConn;
  }

  const mongoUri = process.env.NEXT_PUBLIC_MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI is not set');
  }

  global.__mongooseConn = mongoose.connect(mongoUri, {
    dbName: "play_portals"
  });

  return global.__mongooseConn;
}


