import crypto from 'crypto';

function base64url(input: Buffer | string): string {
	const base64 = (typeof input === 'string' ? Buffer.from(input) : input)
		.toString('base64')
		.replace(/=+$/, '')
		.replace(/\+/g, '-')
		.replace(/\//g, '_');
	return base64;
}

export interface JwtPayload {
	username: string;
	email: string;
	sub?: string;
	iat?: number;
	exp?: number;
}

export function signJwt(payload: JwtPayload, expiresInSeconds = 60 * 60 * 24): string {
	const secret = process.env.NEXT_PUBLIC_JWT_SECRET;
	if (!secret) {
		throw new Error('JWT_SECRET is not set');
	}

	const header = { alg: 'HS256', typ: 'JWT' };
	const issuedAt = Math.floor(Date.now() / 1000);
	const exp = issuedAt + expiresInSeconds;

	const fullPayload: JwtPayload = { ...payload, iat: issuedAt, exp };

	const encodedHeader = base64url(JSON.stringify(header));
	const encodedPayload = base64url(JSON.stringify(fullPayload));
	const data = `${encodedHeader}.${encodedPayload}`;

	const signature = crypto
		.createHmac('sha256', secret)
		.update(data)
		.digest('base64');

	const encodedSignature = signature
		.replace(/=+$/, '')
		.replace(/\+/g, '-')
		.replace(/\//g, '_');

	return `${encodedHeader}.${encodedPayload}.${encodedSignature}`;
}


