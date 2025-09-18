import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongoose';
import { UserDetail } from '@/models/UserDetail';

interface SignUpBody {
    username: string;
    email: string;
    password: string;
}

export async function POST(request: NextRequest) {
    try {
        const body: SignUpBody = await request.json();
        const { username, email, password } = body;

        if (!username || !email || !password) {
            return NextResponse.json({ error: 'username, email and password are required' }, { status: 400 });
        }

        await connectToDatabase();

        const existing = await UserDetail.findOne({ email }).lean();
        if (existing) {
            return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
        }

        const user = await UserDetail.create({ username, email, password });

        return NextResponse.json({ id: user.id, username: user.username, email: user.email }, { status: 201 });
    } catch (err) {
        return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
    }
}

