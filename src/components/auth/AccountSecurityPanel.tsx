import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  MailWarning,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';
import type { AuthSessionSummary, StaffInvitationSummary } from '../../types/auth';
import type { RoleType } from '../../types/poultry';

export const AccountSecurityPanel: React.FC = () => {
  const {
    user,
    activeRole,
    logout,
    logoutAll,
    resendVerification,
    listSessions,
    revokeSession,
    listInvitations,
    createInvitation,
    revokeInvitation,
  } = useAuth();

  const [sessions, setSessions] = useState<AuthSessionSummary[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<Exclude<RoleType, 'Owner'>>('Worker');
  const [invAdvisorExpiry, setInvAdvisorExpiry] = useState('');
  const [invSubmitting, setInvSubmitting] = useState(false);

  const isOwner = activeRole === 'Owner';

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const [sessionRows, inviteRows] = await Promise.all([
        listSessions(),
        isOwner ? listInvitations() : Promise.resolve([]),
      ]);
      setSessions(sessionRows);
      setInvitations(inviteRows);
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof ApiError ? error.message : 'Unable to load session data.',
      });
    } finally {
      setLoading(false);
    }
  }, [isOwner, listInvitations, listSessions]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await revokeSession(sessionId);
      setFeedback({ tone: 'success', text: 'Session revoked.' });
      await refreshData();
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof ApiError ? error.message : 'Failed to revoke session.' });
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setInvSubmitting(true);
    try {
      const res = await createInvitation({
        email: invEmail.trim(),
        role: invRole,
        advisorExpiresAt: invRole === 'Advisor' && invAdvisorExpiry ? new Date(invAdvisorExpiry).toISOString() : undefined,
      });
      setInvEmail('');
      setInvAdvisorExpiry('');
      setFeedback({
        tone: 'success',
        text: res.inviteUrl
          ? `Invitation created! Dev link: ${res.inviteUrl}`
          : 'Invitation created and queued for delivery.',
      });
      await refreshData();
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof ApiError ? error.message : 'Failed to create invitation.' });
    } finally {
      setInvSubmitting(false);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    try {
      await revokeInvitation(invitationId);
      setFeedback({ tone: 'success', text: 'Invitation revoked.' });
      await refreshData();
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof ApiError ? error.message : 'Failed to revoke invitation.' });
    }
  };

  const handleResend = async () => {
    try {
      const msg = await resendVerification();
      setFeedback({ tone: 'info', text: msg });
    } catch (error) {
      setFeedback({ tone: 'error', text: error instanceof ApiError ? error.message : 'Failed to resend link.' });
    }
  };

  if (!user) return null;

  return (
    <section className="bg-surface-container-lowest border border-outline-variant/70 rounded-2xl p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-primary" />
            <h2 className="font-display text-lg font-bold text-on-surface">Account Security & Sessions</h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Authenticated as <strong className="text-on-surface">{user.fullName}</strong> ({user.email ?? user.phone}) · Role: <strong className="text-primary">{activeRole ?? 'None'}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.email && !user.isEmailVerified ? (
            <button
              type="button"
              onClick={() => void handleResend()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant text-xs font-semibold text-primary hover:bg-surface-variant/60"
            >
              <MailWarning className="w-3.5 h-3.5" />
              <span>Resend Verification</span>
            </button>
          ) : (
            <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-fixed/40 text-on-primary-fixed-variant text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verified</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-container-low"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
          <button
            type="button"
            onClick={() => void logoutAll()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-error/40 text-xs font-semibold text-error hover:bg-error-container/50"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Sign Out All Devices</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium break-all ${
            feedback.tone === 'error'
              ? 'bg-error-container/60 border-error/30 text-on-error-container'
              : 'bg-primary-fixed/30 border-primary/30 text-on-primary-fixed-variant'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Active Sessions */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">
          Active Sessions ({sessions.length})
        </h3>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-on-surface-variant py-3">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading sessions...
          </div>
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-on-surface truncate">
                    {session.userAgent || 'Web Browser'}{' '}
                    {session.isCurrent && (
                      <span className="ml-1.5 px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-on-surface-variant font-mono text-[11px]">
                    IP: {session.ipAddress || 'unknown'} · Expires:{' '}
                    {session.expiresAt ? new Date(session.expiresAt).toLocaleDateString() : '—'}
                  </p>
                </div>
                {!session.isCurrent && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeSession(session.id)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-error hover:bg-error-container/60 font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Revoke</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Owner Staff Invitations (FR-AUTH-06) */}
      {isOwner && (
        <div className="pt-4 border-t border-outline-variant/60 space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-primary" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Invite Staff / Advisors (Authenticated API)
            </h3>
          </div>

          <form onSubmit={handleCreateInvitation} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="email"
              required
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="manager@farm.in"
              className="sm:col-span-5 px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs"
            />
            <select
              value={invRole}
              onChange={(e) => setInvRole(e.target.value as Exclude<RoleType, 'Owner'>)}
              className="sm:col-span-3 px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs"
            >
              <option value="Manager">Manager</option>
              <option value="Worker">Worker</option>
              <option value="Advisor">Advisor (Scoped)</option>
            </select>
            {invRole === 'Advisor' && (
              <input
                type="datetime-local"
                value={invAdvisorExpiry}
                onChange={(e) => setInvAdvisorExpiry(e.target.value)}
                className="sm:col-span-4 px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs"
              />
            )}
            <button
              type="submit"
              disabled={invSubmitting}
              className="sm:col-span-4 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {invSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Send Invite</span>
            </button>
          </form>

          {invitations.length > 0 && (
            <div className="space-y-2">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/50 text-xs"
                >
                  <div>
                    <span className="font-semibold text-on-surface">{inv.email}</span>
                    <span className="ml-2 text-primary font-semibold">{inv.role}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-surface border border-outline-variant text-[10px] font-semibold uppercase">
                      {inv.status}
                    </span>
                  </div>
                  {inv.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeInvite(inv.id)}
                      className="text-error font-semibold hover:underline"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
