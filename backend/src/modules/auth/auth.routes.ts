import { Router } from 'express';
import type { Logger } from '../../common/logger.js';
import type { AppConfig } from '../../config/env.js';
import type { DatabaseClient } from '../../database/client.js';
import { createAuthenticateMiddleware, requireRole } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { AuthController } from './auth.controller.js';
import { LoggingAuthNotificationSender, type AuthNotificationSender } from './auth.notifications.js';
import {
  acceptInvitationSchema,
  acceptTermsSchema,
  createInvitationSchema,
  forgotPasswordSchema,
  loginSchema,
  onboardingFarmSchema,
  onboardingShedSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.schema.js';
import { AuthService } from './auth.service.js';

export interface AuthRouterDependencies {
  config: AppConfig;
  logger: Logger;
  database: DatabaseClient;
  notifications?: AuthNotificationSender;
  disableRateLimit?: boolean;
}

export function createAuthRouter(deps: AuthRouterDependencies): Router {
  const router = Router();
  const notifications =
    deps.notifications ?? new LoggingAuthNotificationSender(deps.logger, deps.config.isProduction);
  const service = new AuthService(deps.database, deps.config, deps.logger, notifications);
  const controller = new AuthController(service, deps.config);

  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);
  const optionalAuth = createAuthenticateMiddleware(deps.config, deps.database, { optional: true });

  const strictRateLimit = deps.disableRateLimit
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        maxRequests: 20,
        message: 'Too many authentication attempts. Please wait before trying again.',
      });

  const recoveryRateLimit = deps.disableRateLimit
    ? (_req: unknown, _res: unknown, next: () => void) => next()
    : createRateLimiter({
        windowMs: 15 * 60 * 1000,
        maxRequests: 10,
        message: 'Too many verification or password reset requests. Please try again later.',
      });

  // Public authentication & recovery endpoints
  router.post('/register', strictRateLimit, validateBody(registerSchema), controller.register);
  router.post('/login', strictRateLimit, validateBody(loginSchema), controller.login);
  router.post('/refresh', strictRateLimit, validateBody(refreshSchema), controller.refresh);
  router.post('/logout', optionalAuth, controller.logout);
  router.post('/verify-email', recoveryRateLimit, validateBody(verifyEmailSchema), controller.verifyEmail);
  router.post(
    '/resend-verification',
    recoveryRateLimit,
    optionalAuth,
    validateBody(resendVerificationSchema),
    controller.resendVerification,
  );
  router.post('/forgot-password', recoveryRateLimit, validateBody(forgotPasswordSchema), controller.forgotPassword);
  router.post('/reset-password', recoveryRateLimit, validateBody(resetPasswordSchema), controller.resetPassword);

  // Public invitation preview & accept
  router.get('/invitations/:token/preview', recoveryRateLimit, controller.previewInvitation);
  router.post(
    '/invitations/accept',
    strictRateLimit,
    optionalAuth,
    validateBody(acceptInvitationSchema),
    controller.acceptInvitation,
  );

  // Authenticated identity, sessions & onboarding
  router.get('/me', authenticate, controller.me);
  router.post('/logout-all', authenticate, controller.logoutAll);
  router.get('/sessions', authenticate, controller.listSessions);
  router.delete('/sessions/:sessionId', authenticate, controller.revokeSession);
  router.post('/terms/accept', authenticate, validateBody(acceptTermsSchema), controller.acceptTerms);

  router.get('/onboarding/status', authenticate, controller.onboardingStatus);
  router.post('/onboarding/farm', authenticate, validateBody(onboardingFarmSchema), controller.onboardingFarm);
  router.post('/onboarding/sheds', authenticate, validateBody(onboardingShedSchema), controller.onboardingShed);

  // Owner-only staff invitation management (FR-AUTH-06)
  router.get('/invitations', authenticate, requireRole('Owner'), controller.listInvitations);
  router.post(
    '/invitations',
    authenticate,
    requireRole('Owner'),
    validateBody(createInvitationSchema),
    controller.createInvitation,
  );
  router.delete(
    '/invitations/:invitationId',
    authenticate,
    requireRole('Owner'),
    controller.revokeInvitation,
  );

  return router;
}
