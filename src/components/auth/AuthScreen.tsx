import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Loader2,
  MailCheck,
  ShieldCheck,
  Sprout,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';
import type { InvitationPreview } from '../../types/auth';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify' | 'invite';

function readQueryParam(name: string): string {
  try {
    return new URLSearchParams(window.location.search).get(name)?.trim() ?? '';
  } catch {
    return '';
  }
}

export const AuthScreen: React.FC = () => {
  const {
    authLanguage,
    setAuthLanguage,
    login,
    register,
    forgotPassword,
    resetPassword,
    verifyEmail,
    resendVerification,
    previewInvitation,
    acceptInvitation,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);

  // Forgot / Reset / Verify fields
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifyToken, setVerifyToken] = useState('');

  // Invite acceptance fields
  const [inviteToken, setInviteToken] = useState('');
  const [invitePreview, setInvitePreview] = useState<InvitationPreview | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteFullName, setInviteFullName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [inviteAcceptTerms, setInviteAcceptTerms] = useState(false);

  const mr = authLanguage === 'mr';

  useEffect(() => {
    const qReset = readQueryParam('resetToken');
    const qVerify = readQueryParam('verifyToken');
    const qInvite = readQueryParam('inviteToken');

    if (qInvite) {
      setInviteToken(qInvite);
      setMode('invite');
      void loadInvitePreview(qInvite);
    } else if (qReset) {
      setResetToken(qReset);
      setMode('reset');
    } else if (qVerify) {
      setVerifyToken(qVerify);
      setMode('verify');
    }
  }, []);

  const clearFeedback = () => {
    setBanner(null);
    setFieldErrors({});
  };

  const switchMode = (next: AuthMode) => {
    clearFeedback();
    setMode(next);
  };

  const handleApiError = (error: unknown) => {
    if (error instanceof ApiError) {
      setFieldErrors(error.fields);
      setBanner({ tone: 'error', text: error.message });
    } else {
      setBanner({ tone: 'error', text: 'Unexpected error occurred. Please try again.' });
    }
  };

  const loadInvitePreview = async (token: string) => {
    if (!token.trim()) return;
    setInviteLoading(true);
    clearFeedback();
    try {
      const preview = await previewInvitation(token.trim());
      setInvitePreview(preview);
    } catch (error) {
      setInvitePreview(null);
      handleApiError(error);
    } finally {
      setInviteLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      await login({ identifier, password });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!acceptTerms) {
      setFieldErrors({ acceptTerms: mr ? 'अटी व गोपनीयता धोरण स्वीकारणे आवश्यक आहे.' : 'Please accept the Terms of Service and Privacy Notice.' });
      return;
    }
    setSubmitting(true);
    try {
      await register({
        fullName,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        password: regPassword,
        acceptTerms: true,
        preferredLanguage: authLanguage,
      });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      const message = await forgotPassword(recoveryEmail);
      setBanner({ tone: 'success', text: message });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      await resetPassword(resetToken, newPassword);
      setResetToken('');
      setNewPassword('');
      setMode('login');
      setBanner({
        tone: 'success',
        text: mr
          ? 'पासवर्ड यशस्वीरित्या बदलला आहे. कृपया नवीन पासवर्डने साइन इन करा.'
          : 'Password updated successfully. Please sign in with your new password.',
      });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      await verifyEmail(verifyToken);
      setVerifyToken('');
      setBanner({
        tone: 'success',
        text: mr ? 'ईमेल यशस्वीरित्या सत्यापित झाला आहे. आता साइन इन करा.' : 'Email verified successfully. You can sign in now.',
      });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!inviteAcceptTerms) {
      setFieldErrors({ acceptTerms: 'You must accept the Terms of Service and Privacy Notice.' });
      return;
    }
    setSubmitting(true);
    try {
      await acceptInvitation({
        token: inviteToken.trim(),
        fullName: inviteFullName,
        phone: invitePhone.trim() || undefined,
        password: invitePassword,
        acceptTerms: true,
        preferredLanguage: authLanguage,
      });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendPublic = async () => {
    clearFeedback();
    if (!recoveryEmail.trim()) {
      setBanner({ tone: 'info', text: 'Enter your email address below to resend the verification link.' });
      return;
    }
    setSubmitting(true);
    try {
      const message = await resendVerification(recoveryEmail.trim());
      setBanner({ tone: 'success', text: message });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shadow-xs">
            <Sprout className="w-5 h-5" />
          </div>
          <div>
            <span className="font-display font-extrabold text-lg text-primary block leading-tight">
              {mr ? 'पोल्ट्री-मित्र AI' : 'PoultryMitra AI'}
            </span>
            <span className="text-[11px] text-on-surface-variant font-medium">
              {mr ? 'स्मार्ट पोल्ट्री फार्म व्यवस्थापन' : 'Smart Poultry Farm Management'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAuthLanguage(mr ? 'en' : 'mr')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/80 text-xs font-semibold text-on-surface hover:bg-surface-variant/60 transition-colors"
        >
          <Languages className="w-3.5 h-3.5 text-primary" />
          <span>{mr ? 'मराठी / EN' : 'EN / मराठी'}</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant/70 rounded-2xl shadow-sm p-6 sm:p-8">
          <div className="mb-6">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/40 text-on-primary-fixed-variant text-[11px] font-semibold mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{mr ? 'सुरक्षित मल्टी-फार्म प्रवेश' : 'Secure Multi-Farm Access'}</span>
            </div>
            <h1 className="font-display text-2xl font-extrabold text-on-surface">
              {mode === 'login' && (mr ? 'साइन इन करा' : 'Sign in to your farm')}
              {mode === 'register' && (mr ? 'नवीन खाते तयार करा' : 'Create your owner account')}
              {mode === 'forgot' && (mr ? 'पासवर्ड विसरलात?' : 'Reset your password')}
              {mode === 'reset' && (mr ? 'नवीन पासवर्ड सेट करा' : 'Set a new password')}
              {mode === 'verify' && (mr ? 'ईमेल सत्यापन' : 'Verify your email')}
              {mode === 'invite' && (mr ? 'टीम आमंत्रण स्वीकारा' : 'Accept farm invitation')}
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              {mode === 'login' &&
                (mr
                  ? 'तुमच्या बॅच नोंदी, अलर्ट आणि अहवाल पाहण्यासाठी लॉगिन करा.'
                  : 'Access daily flock records, explainable alerts, and batch economics.')}
              {mode === 'register' &&
                (mr
                  ? 'तुमच्या पोल्ट्री फार्मसाठी सुरक्षित कार्यक्षेत्र सुरू करा.'
                  : 'Set up a secure workspace for your poultry farm operations.')}
              {mode === 'forgot' &&
                (mr
                  ? 'आम्ही तुम्हाला एकदाच वापरता येणारी सुरक्षित रीसेट लिंक पाठवू.'
                  : 'Enter your registered email to receive a single-use reset link.')}
              {mode === 'reset' && (mr ? 'तुमचा रीसेट टोकन आणि नवीन पासवर्ड प्रविष्ट करा.' : 'Enter your reset token and choose a strong password.')}
              {mode === 'verify' && (mr ? 'ईमेल सत्यापित करण्यासाठी टोकन पेस्ट करा.' : 'Paste the verification token sent to your email address.')}
              {mode === 'invite' && (mr ? 'फार्म कार्यक्षेत्रात सामील होण्यासाठी तुमचा तपशील भरा.' : 'Join an invited farm workspace using your invitation token.')}
            </p>
          </div>

          {banner && (
            <div
              role="alert"
              className={`mb-5 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border text-xs font-medium ${
                banner.tone === 'error'
                  ? 'bg-error-container/70 text-on-error-container border-error/30'
                  : banner.tone === 'success'
                  ? 'bg-primary-fixed/40 text-on-primary-fixed-variant border-primary/30'
                  : 'bg-surface-container-low text-on-surface border-outline-variant'
              }`}
            >
              {banner.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{banner.text}</span>
            </div>
          )}

          {/* Mode Tabs for Login / Register */}
          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-surface-container-low border border-outline-variant/60">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                  mode === 'login'
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {mr ? 'साइन इन' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                  mode === 'register'
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {mr ? 'नोंदणी करा' : 'Register'}
              </button>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-identifier" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'ईमेल किंवा मोबाईल क्रमांक' : 'Email or phone number'}
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="owner@farm.in or +919876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.identifier && (
                  <p className="text-xs text-error mt-1">{fieldErrors.identifier}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="text-xs font-semibold text-on-surface">
                    {mr ? 'पासवर्ड' : 'Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {mr ? 'पासवर्ड विसरलात?' : 'Forgot password?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="text-xs text-error mt-1">{fieldErrors.password}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mr ? 'साइन इन करा' : 'Sign In'}</span>
              </button>

              <div className="pt-3 border-t border-outline-variant/60 flex items-center justify-between text-xs text-on-surface-variant">
                <button type="button" onClick={() => switchMode('verify')} className="hover:text-primary hover:underline flex items-center gap-1">
                  <MailCheck className="w-3.5 h-3.5" />
                  <span>{mr ? 'ईमेल सत्यापित करा' : 'Verify email'}</span>
                </button>
                <button type="button" onClick={() => switchMode('invite')} className="hover:text-primary hover:underline flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{mr ? 'आमंत्रण आहे?' : 'Have an invite?'}</span>
                </button>
              </div>
            </form>
          )}

          {/* REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4" noValidate>
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'पूर्ण नाव' : 'Full name'}
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rajesh Patil"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.fullName && <p className="text-xs text-error mt-1">{fieldErrors.fullName}</p>}
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'ईमेल पत्ता' : 'Email address'}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@farm.in"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.email && <p className="text-xs text-error mt-1">{fieldErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'मोबाईल क्रमांक (ऐच्छिक)' : 'Phone number (optional)'}
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.phone && <p className="text-xs text-error mt-1">{fieldErrors.phone}</p>}
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'पासवर्ड (किमान ८ अक्षरे व १ अंक)' : 'Password (min 8 chars, letter & number)'}
                </label>
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.password && <p className="text-xs text-error mt-1">{fieldErrors.password}</p>}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => setAcceptTerms(e.target.checked)}
                  className="mt-0.5 rounded border-outline-variant text-primary focus:ring-primary"
                />
                <span>
                  {mr
                    ? 'मी पोल्ट्री-मित्र AI च्या सेवा अटी (v1.0) आणि गोपनीयता धोरण (v1.0) स्वीकारतो.'
                    : 'I agree to the PoultryMitra AI Terms of Service (v1.0) and Privacy Notice (v1.0).'}
                </span>
              </label>
              {fieldErrors.acceptTerms && <p className="text-xs text-error -mt-2">{fieldErrors.acceptTerms}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mr ? 'खाते तयार करा' : 'Create Account'}</span>
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'नोंदणीकृत ईमेल' : 'Registered email'}
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="owner@farm.in"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.email && <p className="text-xs text-error mt-1">{fieldErrors.email}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mr ? 'रीसेट लिंक पाठवा' : 'Send Reset Link'}</span>
              </button>

              <div className="flex items-center justify-between text-xs pt-2">
                <button type="button" onClick={() => switchMode('login')} className="text-primary font-semibold hover:underline">
                  {mr ? 'साइन इनकडे परत जा' : 'Back to Sign In'}
                </button>
                <button type="button" onClick={() => switchMode('reset')} className="text-on-surface-variant hover:text-primary hover:underline flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{mr ? 'रीसेट टोकन आहे?' : 'Have a token?'}</span>
                </button>
              </div>
            </form>
          )}

          {/* RESET PASSWORD */}
          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4" noValidate>
              <div>
                <label htmlFor="reset-token" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'रीसेट टोकन' : 'Reset token'}
                </label>
                <input
                  id="reset-token"
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.token && <p className="text-xs text-error mt-1">{fieldErrors.token}</p>}
              </div>

              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'नवीन पासवर्ड' : 'New password'}
                </label>
                <input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.newPassword && <p className="text-xs text-error mt-1">{fieldErrors.newPassword}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mr ? 'पासवर्ड अद्यतनित करा' : 'Update Password'}</span>
              </button>

              <button type="button" onClick={() => switchMode('login')} className="text-xs text-primary font-semibold hover:underline">
                {mr ? 'साइन इनकडे परत जा' : 'Back to Sign In'}
              </button>
            </form>
          )}

          {/* VERIFY EMAIL */}
          {mode === 'verify' && (
            <form onSubmit={handleVerifyEmail} className="space-y-4" noValidate>
              <div>
                <label htmlFor="verify-token" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'सत्यापन टोकन' : 'Verification token'}
                </label>
                <input
                  id="verify-token"
                  type="text"
                  required
                  value={verifyToken}
                  onChange={(e) => setVerifyToken(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {fieldErrors.token && <p className="text-xs text-error mt-1">{fieldErrors.token}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mr ? 'ईमेल सत्यापित करा' : 'Verify Email'}</span>
              </button>

              <div className="pt-3 border-t border-outline-variant/60 space-y-2">
                <input
                  type="email"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="Email to resend verification link"
                  className="w-full px-3 py-2 rounded-lg border border-outline-variant bg-surface text-xs"
                />
                <div className="flex items-center justify-between text-xs">
                  <button type="button" onClick={handleResendPublic} className="text-primary font-semibold hover:underline">
                    {mr ? 'लिंक पुन्हा पाठवा' : 'Resend link'}
                  </button>
                  <button type="button" onClick={() => switchMode('login')} className="text-on-surface-variant hover:text-primary hover:underline">
                    {mr ? 'साइन इनकडे परत जा' : 'Back to Sign In'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ACCEPT INVITATION */}
          {mode === 'invite' && (
            <form onSubmit={handleAcceptInvite} className="space-y-4" noValidate>
              <div>
                <label htmlFor="invite-token" className="block text-xs font-semibold text-on-surface mb-1">
                  {mr ? 'आमंत्रण टोकन' : 'Invitation token'}
                </label>
                <div className="flex gap-2">
                  <input
                    id="invite-token"
                    type="text"
                    required
                    value={inviteToken}
                    onChange={(e) => setInviteToken(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-outline-variant bg-surface text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void loadInvitePreview(inviteToken)}
                    disabled={inviteLoading || !inviteToken.trim()}
                    className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-variant/60 disabled:opacity-50"
                  >
                    {inviteLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Check'}
                  </button>
                </div>
              </div>

              {invitePreview && (
                <>
                  <div className="p-3 rounded-xl bg-primary-fixed/30 border border-primary/25 text-xs space-y-0.5">
                    <p className="font-bold text-on-surface">{invitePreview.farmName}</p>
                    <p className="text-on-surface-variant">
                      Role: <span className="font-semibold text-primary">{invitePreview.role}</span> · {invitePreview.email}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="inv-name" className="block text-xs font-semibold text-on-surface mb-1">Full name</label>
                    <input
                      id="inv-name"
                      type="text"
                      required
                      value={inviteFullName}
                      onChange={(e) => setInviteFullName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                    />
                    {fieldErrors.fullName && <p className="text-xs text-error mt-1">{fieldErrors.fullName}</p>}
                  </div>

                  <div>
                    <label htmlFor="inv-phone" className="block text-xs font-semibold text-on-surface mb-1">Phone (optional)</label>
                    <input
                      id="inv-phone"
                      type="tel"
                      value={invitePhone}
                      onChange={(e) => setInvitePhone(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="inv-password" className="block text-xs font-semibold text-on-surface mb-1">Create password</label>
                    <input
                      id="inv-password"
                      type="password"
                      required
                      value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                    />
                    {fieldErrors.password && <p className="text-xs text-error mt-1">{fieldErrors.password}</p>}
                  </div>

                  <label className="flex items-start gap-2 text-xs text-on-surface-variant cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inviteAcceptTerms}
                      onChange={(e) => setInviteAcceptTerms(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>I agree to the Terms of Service and Privacy Notice.</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Accept & Join Farm</span>
                  </button>
                </>
              )}

              <button type="button" onClick={() => switchMode('login')} className="text-xs text-primary font-semibold hover:underline">
                {mr ? 'साइन इनकडे परत जा' : 'Back to Sign In'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
