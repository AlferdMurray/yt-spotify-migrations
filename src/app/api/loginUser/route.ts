import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongoose";
import { UserDetail } from "@/models/UserDetail";
import { signJwt } from "@/lib/jwt";

interface LoginBody {
    email: string;
    password: string;
}

export async function POST(request: NextRequest) {
    try {
        const body: LoginBody = await request.json();
        const { email, password } = body;

        if (!email || !password) {
            return NextResponse.json({ error: "email and password are required" }, { status: 400 });
        }

        await connectToDatabase();

        const user = await UserDetail.findOne({ email }).lean();
        if (!user) {
            return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
        }

        if (user.password !== password) {
            return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
        }

        const token = signJwt({ username: user.username, email: user.email, sub: String(user._id) });

        return NextResponse.json({ id: String(user._id), username: user.username, email: user.email, token }, { status: 200 });
    } catch (err) {
        return NextResponse.json({ error: "Failed to login" }, { status: 500 });
    }
}