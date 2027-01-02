import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/response.js';
import type { AppConfig } from '../../config/env.js';
import { getAuthContext } from '../../middleware/auth.js';
import type { AuthService } from './auth.service.js';
import type { AuthenticatedContext, RequestMetadata } from './auth.types.js';

function getRequestMetadata(req: Request, res: Response): RequestMetadata {
  return {
    requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined,
    ipAddress: req.ip || req.socket.remoteAddress || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

function getRefreshTokenFromRequest(req: Request, cookieName: string): string | undefined {
  const cookieVal = (req.cookies as Record<string, unknown> | undefined)?.[cookieName];
  if (typeof cookieVal === 'string' && cookieVal.length > 0) {
    return cookieVal;
  }
  const bodyToken = (req.body as Record<string, unknown> | undefined)?.refreshToken;
  if (typeof bodyToken === 'string' && bodyToken.length > 0) {
    return bodyToken;
  }
  return undefined;
}

export class AuthController {
  constructor(
    private readonly service: AuthService,
    private readonly config: AppConfig,
  ) {}

  private setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(this.config.auth.refreshCookieName, token, {
      httpOnly: true,
      secure: this.config.auth.cookieSecure,
      sameSite: 'lax',
      path: `${this.config.apiPrefix}/auth`,
      expires: expiresAt,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(this.config.auth.refreshCookieName, {
      httpOnly: true,
      secure: this.config.auth.cookieSecure,
      sameSite: 'lax',
      path: `${this.config.apiPrefix}/auth`,
    });
  }

  private formatSessionResponse(result: Awaited<ReturnType<AuthService['login']>>) {
    return {
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
      user: result.user,
      memberships: result.memberships,
      activeTenantId: result.activeTenantId,
      activeRole: result.activeRole,
      onboarding: result.onboarding,
    };
  }

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.register(req.body, getRequestMetadata(req, res));
      this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      sendSuccess(res, this.formatSessionResponse(result), 201);
    } catch (error) {
      next(error);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.login(req.body, getRequestMetadata(req, res));
      this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      sendSuccess(res, this.formatSessionResponse(result), 200);
    } catch (error) {
      next(error);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = getRefreshTokenFromRequest(req, this.config.auth.refreshCookieName);
      const result = await this.service.refresh(token, getRequestMetadata(req, res));
      this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      sendSuccess(res, this.formatSessionResponse(result), 200);
    } catch (error) {
      this.clearRefreshCookie(res);
      next(error);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = getRefreshTokenFromRequest(req, this.config.auth.refreshCookieName);
      const auth = res.locals.auth as AuthenticatedContext | undefined;
      await this.service.logout(token, auth, getRequestMetadata(req, res));
      this.clearRefreshCookie(res);
      sendSuccess(res, { loggedOut: true }, 200);
    } catch (error) {
      next(error);
    }
  };

  logoutAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.logoutAll(getAuthContext(res.locals), getRequestMetadata(req, res));
      this.clearRefreshCookie(res);
      sendSuccess(res, { loggedOutAll: true }, 200);
    } catch (error) {
      next(error);
    }
  };

  me = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.service.getMe(getAuthContext(res.locals));
      sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  };

  listSessions = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sessions = await this.service.listSessions(getAuthContext(res.locals));
      sendSuccess(res, { sessions }, 200);
    } catch (error) {
      next(error);
    }
  };

  revokeSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sessionId = String(req.params.sessionId ?? '');
      await this.service.revokeSession(getAuthContext(res.locals), sessionId, getRequestMetadata(req, res));
      sendSuccess(res, { revoked: true }, 200);
    } catch (error) {
      next(error);
    }
  };

  verifyEmail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.verifyEmail(req.body.token, getRequestMetadata(req, res));
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  resendVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = res.locals.auth as AuthenticatedContext | undefined;
      await this.service.resendVerification(req.body?.email, auth);
      sendSuccess(res, {
        message: 'If the account exists and needs verification, a verification link has been sent.',
      }, 200);
    } catch (error) {
      next(error);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.forgotPassword(req.body.email, getRequestMetadata(req, res));
      sendSuccess(res, {
        message: 'If an account matches that email address, a password reset link has been sent.',
      }, 200);
    } catch (error) {
      next(error);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.resetPassword(req.body.token, req.body.newPassword, getRequestMetadata(req, res));
      this.clearRefreshCookie(res);
      sendSuccess(res, { reset: true }, 200);
    } catch (error) {
      next(error);
    }
  };

  acceptTerms = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.acceptTerms(getAuthContext(res.locals), req.body, getRequestMetadata(req, res));
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  onboardingStatus = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const onboarding = await this.service.getOnboardingStatus(getAuthContext(res.locals));
      sendSuccess(res, onboarding, 200);
    } catch (error) {
      next(error);
    }
  };

  onboardingFarm = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.saveOnboardingFarm(
        getAuthContext(res.locals),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  onboardingShed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.addOnboardingShed(
        getAuthContext(res.locals),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, result, 201);
    } catch (error) {
      next(error);
    }
  };

  createInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.createInvitation(
        getAuthContext(res.locals),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, result, 201);
    } catch (error) {
      next(error);
    }
  };

  listInvitations = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const invitations = await this.service.listInvitations(getAuthContext(res.locals));
      sendSuccess(res, { invitations }, 200);
    } catch (error) {
      next(error);
    }
  };

  revokeInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const invitationId = String(req.params.invitationId ?? '');
      await this.service.revokeInvitation(getAuthContext(res.locals), invitationId, getRequestMetadata(req, res));
      sendSuccess(res, { revoked: true }, 200);
    } catch (error) {
      next(error);
    }
  };

  previewInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = String(req.params.token ?? '');
      const invitation = await this.service.previewInvitation(token);
      sendSuccess(res, { invitation }, 200);
    } catch (error) {
      next(error);
    }
  };

  acceptInvitation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = res.locals.auth as AuthenticatedContext | undefined;
      const result = await this.service.acceptInvitation(req.body, auth, getRequestMetadata(req, res));
      this.setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      sendSuccess(res, this.formatSessionResponse(result), 200);
    } catch (error) {
      next(error);
    }
  };
}
