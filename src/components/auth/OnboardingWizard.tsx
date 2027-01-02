import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  LogOut,
  MailWarning,
  ShieldCheck,
  Sprout,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../lib/api';

const TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
];

export const OnboardingWizard: React.FC = () => {
  const {
    user,
    onboarding,
    acceptTerms,
    saveOnboardingFarm,
    addOnboardingShed,
    resendVerification,
    logout,
  } = useAuth();

  const [farmName, setFarmName] = useState(onboarding?.tenant?.name ?? '');
  const [location, setLocation] = useState(onboarding?.tenant?.location ?? '');
  const [timezone, setTimezone] = useState(onboarding?.tenant?.timezone ?? 'Asia/Kolkata');

  const [shedName, setShedName] = useState('');
  const [shedCapacity, setShedCapacity] = useState('5000');

  const [termsChecked, setTermsChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!onboarding || !user) return null;

  const currentStep = onboarding.needsTerms ? 1 : onboarding.needsFarm ? 2 : 3;

  const handleApiError = (error: unknown) => {
    if (error instanceof ApiError) {
      setFieldErrors(error.fields);
      setBanner({ tone: 'error', text: error.message });
    } else {
      setBanner({ tone: 'error', text: 'Failed to save onboarding step. Please retry.' });
    }
  };

  const handleTermsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setFieldErrors({});
    if (!termsChecked) {
      setFieldErrors({ acceptTerms: 'Please acknowledge the Terms and Privacy Notice.' });
      return;
    }
    setSubmitting(true);
    try {
      await acceptTerms();
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFarmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await saveOnboardingFarm({
        farmName,
        location,
        timezone,
      });
      setBanner({ tone: 'success', text: 'Farm profile saved! Now add your first shed to complete setup.' });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleShedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setFieldErrors({});
    setSubmitting(true);
    try {
      await addOnboardingShed({
        name: shedName,
        capacity: Number(shedCapacity),
      });
    } catch (error) {
      handleApiError(error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setBanner(null);
    try {
      const msg = await resendVerification();
      setBanner({ tone: 'info', text: msg });
    } catch (error) {
      handleApiError(error);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center">
            <Sprout className="w-5 h-5" />
          </div>
          <div>
            <span className="font-display font-extrabold text-lg text-primary block leading-tight">PoultryMitra AI</span>
            <span className="text-[11px] text-on-surface-variant">Farm Onboarding Setup</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface-variant hover:text-error hover:border-error/40"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-xl space-y-4">
          {user.email && !user.isEmailVerified && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-surface-container-low border border-outline-variant text-xs">
              <div className="flex items-center gap-2 text-on-surface">
                <MailWarning className="w-4 h-4 text-primary shrink-0" />
                <span>Verify your email ({user.email}) to secure account recovery.</span>
              </div>
              <button
                type="button"
                onClick={() => void handleResend()}
                className="font-bold text-primary hover:underline whitespace-nowrap"
              >
                Resend Verification
              </button>
            </div>
          )}

          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-2xl shadow-sm p-6 sm:p-8">
            {/* Step Progress */}
            <div className="grid grid-cols-3 gap-2 mb-6">
              {[
                { num: 1, label: 'Terms' },
                { num: 2, label: 'Farm Profile' },
                { num: 3, label: 'First Shed' },
              ].map((step) => {
                const done = currentStep > step.num;
                const active = currentStep === step.num;
                return (
                  <div
                    key={step.num}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${
                      active
                        ? 'bg-primary-fixed/40 border-primary/40 text-on-primary-fixed-variant'
                        : done
                        ? 'bg-surface-container-low border-primary/20 text-primary'
                        : 'bg-surface border-outline-variant/60 text-on-surface-variant'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full flex items-center justify-center bg-surface-container-lowest border border-current text-[10px]">
                      {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : step.num}
                    </span>
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>

            {banner && (
              <div
                role="alert"
                className={`mb-5 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border text-xs font-medium ${
                  banner.tone === 'error'
                    ? 'bg-error-container/70 text-on-error-container border-error/30'
                    : 'bg-primary-fixed/40 text-on-primary-fixed-variant border-primary/30'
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

            {/* Step 1: Terms */}
            {currentStep === 1 && (
              <form onSubmit={handleTermsSubmit} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-primary" />
                  <h1 className="font-display text-xl font-bold text-on-surface">Terms & Privacy Acknowledgement</h1>
                </div>
                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface-variant space-y-2 leading-relaxed">
                  <p>
                    Welcome, <strong className="text-on-surface">{user.fullName}</strong>. Before creating your farm
                    workspace, please acknowledge Terms of Service <span className="font-mono">v{onboarding.currentTermsVersion}</span>{' '}
                    and Privacy Notice <span className="font-mono">v{onboarding.currentPrivacyVersion}</span>.
                  </p>
                  <p>
                    PoultryMitra AI provides operational recordkeeping and explainable, advisory alerts only. It does
                    not provide veterinary diagnoses or prescribe medications.
                  </p>
                </div>
                <label className="flex items-start gap-2.5 text-xs text-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsChecked}
                    onChange={(e) => setTermsChecked(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I have read and accept the Terms of Service and Privacy Notice.</span>
                </label>
                {fieldErrors.acceptTerms && <p className="text-xs text-error">{fieldErrors.acceptTerms}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Accept & Continue</span>
                </button>
              </form>
            )}

            {/* Step 2: Farm Profile */}
            {currentStep === 2 && (
              <form onSubmit={handleFarmSubmit} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-5 h-5 text-primary" />
                  <h1 className="font-display text-xl font-bold text-on-surface">Create Your Farm Profile</h1>
                </div>
                <p className="text-xs text-on-surface-variant">
                  Your progress is saved automatically. You can resume adding sheds anytime if you leave this step.
                </p>

                <div>
                  <label htmlFor="onb-farm-name" className="block text-xs font-semibold text-on-surface mb-1">
                    Farm name
                  </label>
                  <input
                    id="onb-farm-name"
                    type="text"
                    required
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    placeholder="Sahyadri Broiler Farms"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                  {fieldErrors.farmName && <p className="text-xs text-error mt-1">{fieldErrors.farmName}</p>}
                </div>

                <div>
                  <label htmlFor="onb-location" className="block text-xs font-semibold text-on-surface mb-1">
                    Location (Village / Taluka / District)
                  </label>
                  <input
                    id="onb-location"
                    type="text"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Sangamner, Ahmednagar, Maharashtra"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                  {fieldErrors.location && <p className="text-xs text-error mt-1">{fieldErrors.location}</p>}
                </div>

                <div>
                  <label htmlFor="onb-timezone" className="block text-xs font-semibold text-on-surface mb-1">
                    Timezone
                  </label>
                  <select
                    id="onb-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm"
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save Farm & Continue</span>
                </button>
              </form>
            )}

            {/* Step 3: First Shed */}
            {currentStep === 3 && (
              <form onSubmit={handleShedSubmit} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <Warehouse className="w-5 h-5 text-primary" />
                  <h1 className="font-display text-xl font-bold text-on-surface">Add Your First Shed</h1>
                </div>
                <p className="text-xs text-on-surface-variant">
                  Farm: <strong className="text-on-surface">{onboarding.tenant?.name}</strong> ({onboarding.tenant?.location}).
                  Add at least one shed to finish setup and open your workspace.
                </p>

                <div>
                  <label htmlFor="onb-shed-name" className="block text-xs font-semibold text-on-surface mb-1">
                    Shed name / code
                  </label>
                  <input
                    id="onb-shed-name"
                    type="text"
                    required
                    value={shedName}
                    onChange={(e) => setShedName(e.target.value)}
                    placeholder="Shed A"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                  {fieldErrors.name && <p className="text-xs text-error mt-1">{fieldErrors.name}</p>}
                </div>

                <div>
                  <label htmlFor="onb-shed-cap" className="block text-xs font-semibold text-on-surface mb-1">
                    Bird capacity
                  </label>
                  <input
                    id="onb-shed-cap"
                    type="number"
                    min={1}
                    required
                    value={shedCapacity}
                    onChange={(e) => setShedCapacity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm tabular-nums"
                  />
                  {fieldErrors.capacity && <p className="text-xs text-error mt-1">{fieldErrors.capacity}</p>}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Complete Setup & Enter Dashboard</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
