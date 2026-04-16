import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongoose";
import { UserDetail } from "@/models/UserDetail";
import { buildPasswordResetUrl, createPasswordResetToken } from "@/lib/passwordReset";

interface ForgotPasswordBody {
  email: string;
}

export async function POST(request: NextRequest) {
  try {
    const body: ForgotPasswordBody = await request.json();
    const email = body.email?.trim().toLowerCase();

    if (!email) {
      return NextResponse.json({ error: "email is required" }, { status: 400 });
    }

    await connectToDatabase();

    const user = await UserDetail.findOne({ email });
    if (!user) {
      return NextResponse.json(
        {
          message:
            "If an account exists for that email, a password reset link has been prepared."
        },
        { status: 200 }
      );
    }

    const { token, tokenHash, expiresAt } = createPasswordResetToken();

    user.resetPasswordTokenHash = tokenHash;
    user.resetPasswordExpiresAt = expiresAt;
    await user.save();

    const responseBody: {
      message: string;
      resetUrl?: string;
    } = {
      message:
        "If an account exists for that email, a password reset link has been prepared."
    };

    // Until an email provider is wired in, expose the generated link during development.
    if (process.env.NODE_ENV !== "production") {
      responseBody.resetUrl = buildPasswordResetUrl(token);
    }

    return NextResponse.json(responseBody, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Failed to start password reset" }, { status: 500 });
  }
}
