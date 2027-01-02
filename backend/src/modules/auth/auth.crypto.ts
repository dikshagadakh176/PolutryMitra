import { hash, verify } from '@node-rs/argon2';
import { jwtVerify, SignJWT, type JWTPayload } from 'jose';
import crypto from 'node:crypto';
import type { AuthConfig } from '../../config/env.js';
import type { RoleType } from './auth.types.js';

// OWASP-aligned Argon2id parameters for production password storage
const ARGON2_OPTIONS = {
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
};

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

export function maskIdentifier(identifier: string): string {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    const [local = '', domain = ''] = trimmed.split('@');
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (trimmed.length <= 4) {
    return '***';
  }
  return `***${trimmed.slice(-4)}`;
}

export interface AccessTokenClaims extends JWTPayload {
  sub: string;
  sid: string;
  tid?: string | null;
  role?: RoleType | null;
  typ: 'access';
}

function getSecretKey(config: AuthConfig): Uint8Array {
  return new TextEncoder().encode(config.jwtAccessSecret);
}

export async function signAccessToken(
  config: AuthConfig,
  payload: {
    userId: string;
    sessionId: string;
    activeTenantId: string | null;
    activeRole: RoleType | null;
  },
): Promise<{ token: string; expiresInSeconds: number }> {
  const key = getSecretKey(config);
  const expiresInSeconds = config.jwtAccessTtlSeconds;

  const token = await new SignJWT({
    sid: payload.sessionId,
    tid: payload.activeTenantId,
    role: payload.activeRole,
    typ: 'access',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .setIssuer('poultrymitra-api')
    .setAudience('poultrymitra-web')
    .sign(key);

  return { token, expiresInSeconds };
}

export async function verifyAccessToken(config: AuthConfig, token: string): Promise<AccessTokenClaims> {
  const key = getSecretKey(config);
  const { payload } = await jwtVerify(token, key, {
    algorithms: ['HS256'],
    issuer: 'poultrymitra-api',
    audience: 'poultrymitra-web',
  });

  if (payload.typ !== 'access' || typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new Error('Invalid access token claims');
  }

  return payload as AccessTokenClaims;
}
