import type { Logger } from '../../common/logger.js';
import type { RoleType } from './auth.types.js';

export interface VerificationEmailMessage {
  email: string;
  fullName: string;
  token: string;
  verifyUrl: string;
  expiresAt: Date;
}

export interface PasswordResetEmailMessage {
  email: string;
  fullName: string;
  token: string;
  resetUrl: string;
  expiresAt: Date;
}

export interface StaffInvitationEmailMessage {
  email: string;
  farmName: string;
  role: Exclude<RoleType, 'Owner'>;
  token: string;
  inviteUrl: string;
  expiresAt: Date;
}

export interface AuthNotificationSender {
  sendVerificationEmail(message: VerificationEmailMessage): Promise<void>;
  sendPasswordResetEmail(message: PasswordResetEmailMessage): Promise<void>;
  sendStaffInvitationEmail(message: StaffInvitationEmailMessage): Promise<void>;
}

/**
 * Default adapter until an external email/SMS provider is chosen (PRD Open Question #10).
 * Never logs raw tokens in production; in non-production, logs delivery metadata so devs can verify flows.
 */
export class LoggingAuthNotificationSender implements AuthNotificationSender {
  constructor(
    private readonly logger: Logger,
    private readonly isProduction: boolean,
  ) {}

  async sendVerificationEmail(message: VerificationEmailMessage): Promise<void> {
    this.logger.info('Verification email queued (no external provider configured)', {
      event: 'auth.email_verification.queued',
      expiresAt: message.expiresAt.toISOString(),
      ...(this.isProduction ? {} : { verifyUrl: message.verifyUrl }),
    });
  }

  async sendPasswordResetEmail(message: PasswordResetEmailMessage): Promise<void> {
    this.logger.info('Password reset email queued (no external provider configured)', {
      event: 'auth.password_reset.queued',
      expiresAt: message.expiresAt.toISOString(),
      ...(this.isProduction ? {} : { resetUrl: message.resetUrl }),
    });
  }

  async sendStaffInvitationEmail(message: StaffInvitationEmailMessage): Promise<void> {
    this.logger.info('Staff invitation email queued (no external provider configured)', {
      event: 'auth.staff_invitation.queued',
      farmName: message.farmName,
      role: message.role,
      expiresAt: message.expiresAt.toISOString(),
      ...(this.isProduction ? {} : { inviteUrl: message.inviteUrl }),
    });
  }
}
