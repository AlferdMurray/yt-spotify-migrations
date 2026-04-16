import { NextRequest } from 'next/server';
import { registerMigrationConnection, unregisterMigrationConnection } from '@/lib/migrationEvents';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');

  if (!userId) {
    return new Response('Missing userId parameter', { status: 400 });
  }

  const stream = new ReadableStream({
    start(controller) {
      registerMigrationConnection(userId, controller);

      controller.enqueue(`data: ${JSON.stringify({
        type: 'connected',
        userId,
        message: 'Migration event stream connected'
      })}\n\n`);

      console.log(`SSE connection established for user: ${userId}`);
    },
    cancel() {
      unregisterMigrationConnection(userId);
      console.log(`SSE connection closed for user: ${userId}`);
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': 'Cache-Control',
      'X-Accel-Buffering': 'no',
    },
  });
}
