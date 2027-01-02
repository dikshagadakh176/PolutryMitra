import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, apiRequest, setAccessToken } from '../lib/api';
import type {
  AuthMembership,
  AuthSessionPayload,
  AuthSessionSummary,
  AuthUser,
  InvitationPreview,
  OnboardingStatus,
  StaffInvitationSummary,
} from '../types/auth';
import type { Language, RoleType } from '../types/poultry';
import type { Permission } from '../types/tenant';

export type AuthStatus = 'loading' | 'unauthenticated' | 'onboarding' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  memberships: AuthMembership[];
  activeTenantId: string | null;
  activeRole: RoleType | null;
  permissions: Permission[];
  hasPermission: (permission: Permission) => boolean;
  switchTenant: (tenantId: string) => Promise<void>;
  onboarding: OnboardingStatus | null;
  authLanguage: Language;
  setAuthLanguage: (lang: Language) => void;
  register: (payload: {
    fullName: string;
    email?: string;
    phone?: string;
    password: string;
    acceptTerms: true;
    preferredLanguage: Language;
  }) => Promise<AuthSessionPayload>;
  login: (payload: { identifier: string; password: string }) => Promise<AuthSessionPayload>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshMe: () => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  resendVerification: (email?: string) => Promise<string>;
  forgotPassword: (email: string) => Promise<string>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  acceptTerms: () => Promise<void>;
  saveOnboardingFarm: (payload: {
    farmName: string;
    location: string;
    timezone: string;
    initialShed?: { name: string; capacity: number };
  }) => Promise<void>;
  addOnboardingShed: (payload: { name: string; capacity: number }) => Promise<void>;
  listSessions: () => Promise<AuthSessionSummary[]>;
  revokeSession: (sessionId: string) => Promise<void>;
  listInvitations: () => Promise<StaffInvitationSummary[]>;
  createInvitation: (payload: {
    email: string;
    role: Exclude<RoleType, 'Owner'>;
    advisorExpiresAt?: string;
  }) => Promise<{ invitation: StaffInvitationSummary; inviteToken?: string; inviteUrl?: string }>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  previewInvitation: (token: string) => Promise<InvitationPreview>;
  acceptInvitation: (payload: {
    token: string;
    fullName?: string;
    phone?: string;
    password?: string;
    acceptTerms?: boolean;
    preferredLanguage?: Language;
  }) => Promise<AuthSessionPayload>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function deriveStatus(user: AuthUser | null, onboarding: OnboardingStatus | null): AuthStatus {
  if (!user) return 'unauthenticated';
  if (onboarding && !onboarding.completed) return 'onboarding';
  return 'authenticated';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<AuthMembership[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<RoleType | null>(null);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [onboarding, setOnboarding] = useState<OnboardingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [authLanguage, setAuthLanguage] = useState<Language>('en');

  const loadPermissions = useCallback(async () => {
    try {
      const res = await apiRequest<{ permissions: Permission[] }>('/tenants/current/permissions');
      setPermissions(res.permissions);
    } catch {
      setPermissions([]);
    }
  }, []);

  const applySession = useCallback((session: AuthSessionPayload) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    setMemberships(session.memberships);
    setActiveTenantId(session.activeTenantId);
    setActiveRole(session.activeRole);
    setOnboarding(session.onboarding);
    setAuthLanguage(session.user.preferredLanguage);
    void loadPermissions();
  }, [loadPermissions]);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setMemberships([]);
    setActiveTenantId(null);
    setActiveRole(null);
    setPermissions([]);
    setOnboarding(null);
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const session = await apiRequest<AuthSessionPayload>('/auth/refresh', {
          method: 'POST',
          body: {},
          skipAuthRefresh: true,
        });
        if (active) {
          applySession(session);
        }
      } catch {
        if (active) {
          clearSession();
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [applySession, clearSession]);

  const register: AuthContextValue['register'] = async (payload) => {
    const session = await apiRequest<AuthSessionPayload>('/auth/register', {
      method: 'POST',
      body: payload,
      skipAuthRefresh: true,
    });
    applySession(session);
    return session;
  };

  const login: AuthContextValue['login'] = async (payload) => {
    const session = await apiRequest<AuthSessionPayload>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuthRefresh: true,
    });
    applySession(session);
    return session;
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: {}, skipAuthRefresh: true });
    } catch {
      // Clear local session even if backend session was already invalidated
    } finally {
      clearSession();
    }
  };

  const logoutAll = async () => {
    try {
      await apiRequest('/auth/logout-all', { method: 'POST' });
    } finally {
      clearSession();
    }
  };

  const refreshMe = async () => {
    try {
      const data = await apiRequest<{
        user: AuthUser;
        memberships: AuthMembership[];
        activeTenantId: string | null;
        activeRole: RoleType | null;
        onboarding: OnboardingStatus;
      }>('/auth/me');
      setUser(data.user);
      setMemberships(data.memberships);
      setActiveTenantId(data.activeTenantId);
      setActiveRole(data.activeRole);
      setOnboarding(data.onboarding);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession();
      }
      throw error;
    }
  };

  const verifyEmail = async (token: string) => {
    await apiRequest('/auth/verify-email', {
      method: 'POST',
      body: { token },
      skipAuthRefresh: true,
    });
    if (user) {
      await refreshMe();
    }
  };

  const resendVerification = async (email?: string) => {
    const res = await apiRequest<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: email ? { email } : {},
    });
    return res.message;
  };

  const forgotPassword = async (email: string) => {
    const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email },
      skipAuthRefresh: true,
    });
    return res.message;
  };

  const resetPassword = async (token: string, newPassword: string) => {
    await apiRequest('/auth/reset-password', {
      method: 'POST',
      body: { token, newPassword },
      skipAuthRefresh: true,
    });
    clearSession();
  };

  const acceptTerms = async () => {
    const data = await apiRequest<{ user: AuthUser; onboarding: OnboardingStatus }>('/auth/terms/accept', {
      method: 'POST',
      body: { acceptTerms: true },
    });
    setUser(data.user);
    setOnboarding(data.onboarding);
  };

  const saveOnboardingFarm: AuthContextValue['saveOnboardingFarm'] = async (payload) => {
    const data = await apiRequest<{
      accessToken: string;
      memberships: AuthMembership[];
      activeTenantId: string;
      activeRole: RoleType;
      onboarding: OnboardingStatus;
    }>('/auth/onboarding/farm', {
      method: 'POST',
      body: payload,
    });
    setAccessToken(data.accessToken);
    setMemberships(data.memberships);
    setActiveTenantId(data.activeTenantId);
    setActiveRole(data.activeRole);
    setOnboarding(data.onboarding);
  };

  const addOnboardingShed: AuthContextValue['addOnboardingShed'] = async (payload) => {
    const data = await apiRequest<{
      memberships: AuthMembership[];
      onboarding: OnboardingStatus;
    }>('/auth/onboarding/sheds', {
      method: 'POST',
      body: payload,
    });
    setMemberships(data.memberships);
    setOnboarding(data.onboarding);
  };

  const listSessions = useCallback(async () => {
    const res = await apiRequest<{ sessions: AuthSessionSummary[] }>('/auth/sessions');
    return res.sessions;
  }, []);

  const revokeSession = useCallback(async (sessionId: string) => {
    await apiRequest(`/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  }, []);

  const listInvitations = useCallback(async () => {
    const res = await apiRequest<{ invitations: StaffInvitationSummary[] }>('/auth/invitations');
    return res.invitations;
  }, []);

  const createInvitation: AuthContextValue['createInvitation'] = useCallback(async (payload) => {
    return apiRequest('/auth/invitations', {
      method: 'POST',
      body: payload,
    });
  }, []);

  const revokeInvitation = useCallback(async (invitationId: string) => {
    await apiRequest(`/auth/invitations/${encodeURIComponent(invitationId)}`, { method: 'DELETE' });
  }, []);

  const previewInvitation = useCallback(async (token: string) => {
    const res = await apiRequest<{ invitation: InvitationPreview }>(
      `/auth/invitations/${encodeURIComponent(token)}/preview`,
      { skipAuthRefresh: true },
    );
    return res.invitation;
  }, []);

  const acceptInvitation: AuthContextValue['acceptInvitation'] = async (payload) => {
    const session = await apiRequest<AuthSessionPayload>('/auth/invitations/accept', {
      method: 'POST',
      body: payload,
      skipAuthRefresh: true,
    });
    applySession(session);
    return session;
  };

  const switchTenant = useCallback(async (tenantId: string) => {
    const res = await apiRequest<{
      accessToken: string;
      activeTenantId: string;
      activeRole: RoleType;
      permissions: Permission[];
    }>('/tenants/switch', {
      method: 'POST',
      body: { tenantId },
    });
    setAccessToken(res.accessToken);
    setActiveTenantId(res.activeTenantId);
    setActiveRole(res.activeRole);
    setPermissions(res.permissions);
    await refreshMe();
  }, []);

  const hasPermission = useCallback(
    (permission: Permission) => permissions.includes(permission),
    [permissions],
  );

  const status: AuthStatus = loading ? 'loading' : deriveStatus(user, onboarding);

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        memberships,
        activeTenantId,
        activeRole,
        permissions,
        hasPermission,
        switchTenant,
        onboarding,
        authLanguage,
        setAuthLanguage,
        register,
        login,
        logout,
        logoutAll,
        refreshMe,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        acceptTerms,
        saveOnboardingFarm,
        addOnboardingShed,
        listSessions,
        revokeSession,
        listInvitations,
        createInvitation,
        revokeInvitation,
        previewInvitation,
        acceptInvitation,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
