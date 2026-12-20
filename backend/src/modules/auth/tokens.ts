import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env';
import type { Role } from '../users/user.models';

export const ACCESS_COOKIE = 're_access';
export const REFRESH_COOKIE = 're_refresh';

export interface AccessPayload {
  sub: string;
  role: Role;
}

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
    issuer: 'rentease',
    audience: 'rentease-web',
  });
}

export function verifyAccessToken(token: string): AccessPayload & { iat: number } {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'rentease', audience: 'rentease-web' }) as AccessPayload & { iat: number };
}

/** Opaque random refresh token; only its SHA-256 hash is stored. */
export function newRefreshToken(): string {
  return crypto.randomBytes(48).toString('base64url');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function baseCookie(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    domain: env.COOKIE_DOMAIN || undefined,
  };
}

/**
 * Role hint for the Next.js proxy's optimistic page redirects only. It grants
 * nothing: every API call is still authorised from the signed access token.
 */
export const ROLE_HINT_COOKIE = 're_role';

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string, role?: Role) {
  const refreshMaxAge = env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000;
  res.cookie(ACCESS_COOKIE, accessToken, { ...baseCookie(), path: '/', maxAge: 15 * 60 * 1000 });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...baseCookie(), path: '/api/v1/auth', maxAge: refreshMaxAge });
  if (role) res.cookie(ROLE_HINT_COOKIE, role, { ...baseCookie(), path: '/', maxAge: refreshMaxAge });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookie(), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie(), path: '/api/v1/auth' });
  res.clearCookie(ROLE_HINT_COOKIE, { ...baseCookie(), path: '/' });
}
