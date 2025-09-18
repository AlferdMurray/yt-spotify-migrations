import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { AppDetail } from '@/models/AppDetail';

interface RequestBody {
    userId: string;
}

export async function POST(request: NextRequest) {
    try {
        const body: RequestBody = await request.json();
        const { userId } = body;

        if (!userId) {
            return NextResponse.json({ error: 'userId is required' }, { status: 400 });
        }

        await connectToDatabase();

        // Fetch latest source entry
        const sourceDoc = await AppDetail.findOne({ userId, type: { $in: ['source-spotify', 'source-youtube'] } })
            .sort({ createdAt: -1 })
            .lean();

        // Fetch latest target entry
        const targetDoc = await AppDetail.findOne({ userId, type: 'target-spotify' })
            .sort({ createdAt: -1 })
            .lean();

        const sourceDocYt = await AppDetail.findOne({ userId, type: 'source-youtube' })
            .sort({ createdAt: -1 })
            .lean();

        const sourceCreds = sourceDoc
            ? {
                clientId: sourceDoc.clientId,
                clientSecret: sourceDoc.clientSecret,
                email: sourceDoc.email,
            }
            : { clientId: '', clientSecret: '', email: '' };

        const targetCreds = targetDoc
            ? {
                clientId: targetDoc.clientId,
                clientSecret: targetDoc.clientSecret,
                email: targetDoc.email,
            }
            : { clientId: '', clientSecret: '', email: '' };

        const sourceCredsYt = sourceDocYt
            ? {
                clientId: sourceDocYt.clientId,
                clientSecret: sourceDocYt.clientSecret,
                email: sourceDocYt.email,
            }
            : { clientId: '', clientSecret: '', email: '' };

        return NextResponse.json({ sourceCreds, targetCreds, sourceCredsYt }, { status: 200 });
    } catch (err) {
        return NextResponse.json({ error: 'Failed to get app details' }, { status: 500 });
    }
}


