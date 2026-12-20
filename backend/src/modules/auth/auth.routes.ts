import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import * as ctrl from './auth.controller';
import { changePasswordBody, forgotPasswordBody, loginBody, registerBody, resetPasswordBody, vendorRegisterBody, verifyEmailBody } from './auth.validators';
import { requestPasswordReset, resetPassword, sendVerificationEmail, verifyEmail } from './auth.service';
import { sendSuccess } from '../../utils/response';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.relaxedLimits ? 1000 : 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' } },
});

export const authRouter = Router();

authRouter.post('/register', authLimiter, validate({ body: registerBody }), ctrl.register);
authRouter.post('/vendor-register', authLimiter, validate({ body: vendorRegisterBody }), ctrl.registerVendor);
authRouter.post('/login', authLimiter, validate({ body: loginBody }), ctrl.login);
authRouter.post('/refresh', ctrl.refresh);
authRouter.post('/logout', ctrl.logout);
authRouter.get('/me', authenticate, ctrl.me);
authRouter.post('/change-password', authenticate, authLimiter, validate({ body: changePasswordBody }), ctrl.changePassword);

authRouter.post('/forgot-password', authLimiter, validate({ body: forgotPasswordBody }), async (req, res) => {
  await requestPasswordReset(req.valid.body.email);
  sendSuccess(res, { message: 'If an account exists for this email, a reset link has been sent.' });
});
authRouter.post('/reset-password', authLimiter, validate({ body: resetPasswordBody }), async (req, res) => {
  await resetPassword(req.valid.body.token, req.valid.body.password);
  sendSuccess(res, { reset: true });
});

/** Public: the link from the email works even when the user is signed out or on another device. */
authRouter.post('/verify-email', authLimiter, validate({ body: verifyEmailBody }), async (req, res) => {
  sendSuccess(res, { verified: true, ...(await verifyEmail(req.valid.body.token)) });
});
authRouter.post('/resend-verification', authenticate, authLimiter, async (req, res) => {
  await sendVerificationEmail(req.user!.id);
  sendSuccess(res, { sent: true });
});
