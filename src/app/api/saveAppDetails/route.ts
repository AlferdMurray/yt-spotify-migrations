import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';

interface Creds {
    clientId: string;
    clientSecret: string;
    email: string;
}

interface RequestBody {
    sourceCreds: Creds;
    targetCreds: Creds;
    mode: 'yt-to-spotify' | 'spotify-to-spotify';
    userId: string;
}

export async function POST(request: NextRequest) {
    try {
        const body: RequestBody = await request.json();
        const { sourceCreds, targetCreds, mode, userId } = body;

        if (!sourceCreds || !targetCreds || !mode || !userId) {
            return NextResponse.json({ error: 'sourceCreds, targetCreds, mode, userId are required' }, { status: 400 });
        }

        await connectToDatabase();

        // Determine source type and client based on mode
        const sourceType = mode === 'yt-to-spotify' ? 'source-youtube' : 'source-spotify';
        const sourceClient = mode === 'yt-to-spotify' ? 'youtube' : 'spotify';

        // Prepare source credentials document
        const sourceDoc = {
            client: sourceClient,
            clientId: sourceCreds.clientId,
            clientSecret: sourceCreds.clientSecret,
            email: sourceCreds.email,
            type: sourceType,
            userId
        };

        // Check if target-spotify credentials already exist for this user
        const existingTargetCreds = await AppDetail.findOne({ 
            userId, 
            type: 'target-spotify' 
        }).sort({ createdAt: -1 });

        const operations = [];

        // Always insert/update source credentials
        operations.push(AppDetail.create(sourceDoc));

        // Handle target credentials based on existence and if they're different
        if (existingTargetCreds) {
            // Check if the new target credentials are different from existing ones
            const credentialsChanged = 
                existingTargetCreds.clientId !== targetCreds.clientId ||
                existingTargetCreds.clientSecret !== targetCreds.clientSecret ||
                existingTargetCreds.email !== targetCreds.email;

            if (credentialsChanged) {
                // Insert new target credentials (keeping history)
                const targetDoc = {
                    client: 'spotify',
                    clientId: targetCreds.clientId,
                    clientSecret: targetCreds.clientSecret,
                    email: targetCreds.email,
                    type: 'target-spotify',
                    userId
                };
                operations.push(AppDetail.create(targetDoc));
            }
            // If credentials are the same, we don't need to insert new ones
        } else {
            // No existing target credentials, insert new ones
            const targetDoc = {
                client: 'spotify',
                clientId: targetCreds.clientId,
                clientSecret: targetCreds.clientSecret,
                email: targetCreds.email,
                type: 'target-spotify',
                userId
            };
            operations.push(AppDetail.create(targetDoc));
        }

        // Execute all operations
        await Promise.all(operations);

        const responseMessage = existingTargetCreds && 
            existingTargetCreds.clientId === targetCreds.clientId &&
            existingTargetCreds.clientSecret === targetCreds.clientSecret &&
            existingTargetCreds.email === targetCreds.email
            ? 'Source credentials saved. Target credentials already exist and are unchanged.'
            : 'App details saved successfully.';

        return NextResponse.json({ 
            success: true, 
            message: responseMessage,
            existingTargetFound: !!existingTargetCreds
        }, { status: 200 });
    } catch (err) {
        console.error('Error saving app details:', err);
        return NextResponse.json({ error: 'Failed to save app details' }, { status: 500 });
    }
}


