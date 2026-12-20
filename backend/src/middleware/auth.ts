import type { RequestHandler, Request } from 'express';
import { Types } from 'mongoose';
import { ApiError } from '../utils/ApiError';
import { ACCESS_COOKIE, verifyAccessToken } from '../modules/auth/tokens';
import { User, type Role } from '../modules/users/user.models';
import { Vendor } from '../modules/vendors/vendor.models';

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
  email: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    /** Set by requireVendor(): the caller's vendor profile id. */
    vendorId?: Types.ObjectId;
  }
}

function readToken(req: Request): string | null {
  const cookie = req.cookies?.[ACCESS_COOKIE];
  if (cookie) return cookie;
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

async function resolveUser(req: Request): Promise<AuthUser | null> {
  const token = readToken(req);
  if (!token) return null;
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Session expired, please sign in again');
  }
  if (!Types.ObjectId.isValid(payload.sub)) throw ApiError.unauthorized();
  const user = await User.findById(payload.sub, { name: 1, email: 1, role: 1, status: 1, passwordChangedAt: 1 }).lean();
  if (!user) throw ApiError.unauthorized();
  if (user.status === 'suspended') throw ApiError.forbidden('Your account has been suspended. Contact support.');
  // Tokens issued before a password change are invalid.
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw ApiError.unauthorized('Session expired, please sign in again');
  }
  return { id: String(user._id), role: user.role as Role, name: user.name, email: user.email };
}

/** Requires a valid access token. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const user = await resolveUser(req);
  if (!user) throw ApiError.unauthorized();
  req.user = user;
  next();
};

/** Attaches req.user when a valid token is present; never rejects anonymous requests. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  try {
    req.user = (await resolveUser(req)) ?? undefined;
  } catch {
    req.user = undefined;
  }
  next();
};

/** Role gate. Use after authenticate. */
export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw ApiError.unauthorized();
    if (!roles.includes(req.user.role)) throw ApiError.forbidden();
    next();
  };
}

/**
 * Vendor gate: loads the caller's vendor profile into req.vendorId.
 * With approvedOnly (default), pending/rejected/suspended vendors are blocked.
 */
export function requireVendor(opts: { approvedOnly?: boolean } = {}): RequestHandler {
  const approvedOnly = opts.approvedOnly ?? true;
  return async (req, _res, next) => {
    if (!req.user) throw ApiError.unauthorized();
    if (req.user.role !== 'vendor') throw ApiError.forbidden();
    const vendor = await Vendor.findOne({ user: req.user.id }, { status: 1 }).lean();
    if (!vendor) throw ApiError.forbidden('Vendor profile not found');
    if (approvedOnly && vendor.status !== 'approved') {
      throw ApiError.forbidden(`Your vendor account is ${vendor.status}. This action needs an approved account.`);
    }
    req.vendorId = vendor._id;
    next();
  };
}

/** Throws 403 unless the resource belongs to the caller (admins pass). */
export function assertOwnership(req: Request, ownerId: unknown) {
  if (!req.user) throw ApiError.unauthorized();
  if (req.user.role === 'admin') return;
  if (String(ownerId) !== req.user.id) throw ApiError.forbidden();
}
