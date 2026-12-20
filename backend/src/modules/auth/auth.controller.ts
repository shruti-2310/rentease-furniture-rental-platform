import type { Request, Response } from 'express';
import { sendCreated, sendSuccess } from '../../utils/response';
import { ApiError } from '../../utils/ApiError';
import { User, toPublicUser } from '../users/user.models';
import { Vendor } from '../vendors/vendor.models';
import { REFRESH_COOKIE, clearAuthCookies, setAuthCookies } from './tokens';
import * as authService from './auth.service';

const client = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

export async function register(req: Request, res: Response) {
  const { user, tokens } = await authService.registerCustomer(req.valid.body, client(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken, tokens.role);
  sendCreated(res, { user });
}

export async function registerVendor(req: Request, res: Response) {
  const { user, tokens } = await authService.registerVendor(req.valid.body, client(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken, tokens.role);
  sendCreated(res, { user, vendorStatus: 'pending' });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.valid.body;
  const { user, tokens } = await authService.login(email, password, client(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken, tokens.role);
  sendSuccess(res, { user });
}

export async function refresh(req: Request, res: Response) {
  try {
    const tokens = await authService.refresh(req.cookies?.[REFRESH_COOKIE], client(req));
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken, tokens.role);
    sendSuccess(res, { refreshed: true });
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE]);
  clearAuthCookies(res);
  sendSuccess(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  const user = await User.findById(req.user!.id).lean();
  if (!user) throw ApiError.unauthorized();
  let vendor = null;
  if (user.role === 'vendor') {
    const v = await Vendor.findOne({ user: user._id }, { businessName: 1, slug: 1, status: 1, rejectionReason: 1 }).lean();
    vendor = v && { id: String(v._id), businessName: v.businessName, slug: v.slug, status: v.status, rejectionReason: v.rejectionReason ?? null };
  }
  sendSuccess(res, { user: toPublicUser(user), vendor });
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.valid.body;
  const tokens = await authService.changePassword(req.user!.id, currentPassword, newPassword, client(req));
  setAuthCookies(res, tokens.accessToken, tokens.refreshToken, tokens.role);
  sendSuccess(res, { changed: true });
}
