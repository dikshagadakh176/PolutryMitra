import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Building2,
  Edit3,
  History,
  Languages,
  Lock,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useFarm } from '../../context/FarmContext';
import { RoleType, TeamMember } from '../../types/poultry';
import { InitialsAvatar } from '../Avatars';

export const SettingsView: React.FC = () => {
  const {
    t,
    can,
    activeRole,
    language,
    setLanguage,
    farmProfile,
    updateFarmProfile,
    teamMembers,
    inviteMember,
    updateMemberRole,
    notifications,
    updateNotifications,
    auditEvents,
    pushToast,
  } = useFarm();

  // Farm profile draft fields
  const [nameInput, setNameInput] = useState(farmProfile.name);
  const [locationInput, setLocationInput] = useState(farmProfile.location);
  const [timezoneInput, setTimezoneInput] = useState(farmProfile.timezone);
  const [capacityInput, setCapacityInput] = useState(farmProfile.totalCapacity);
  const [rateInput, setRateInput] = useState(String(farmProfile.marketRatePerKg));

  // Audit search
  const [auditQuery, setAuditQuery] = useState('');

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<RoleType>('Worker');
  const [invModule, setInvModule] = useState('Bio-Security & Feeding Logs');
  const [invExpiry, setInvExpiry] = useState('2027-02-28');

  // Edit member modal
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editRole, setEditRole] = useState<RoleType>('Worker');
  const [editModule, setEditModule] = useState('');
  const [editStatus, setEditStatus] = useState<'Active' | 'Deactivated'>('Active');
  const [editExpiry, setEditExpiry] = useState('');

  // Terms modal
  const [termsOpen, setTermsOpen] = useState(false);

  useEffect(() => {
    setNameInput(farmProfile.name);
    setLocationInput(farmProfile.location);
    setTimezoneInput(farmProfile.timezone);
    setCapacityInput(farmProfile.totalCapacity);
    setRateInput(String(farmProfile.marketRatePerKg));
  }, [farmProfile]);

  const handleSaveProfile = () => {
    if (!can('settings_edit')) {
      pushToast('Only Owner can modify farm profile settings.', 'error');
      return;
    }
    updateFarmProfile({
      name: nameInput.trim() || farmProfile.name,
      location: locationInput.trim() || farmProfile.location,
      timezone: timezoneInput,
      totalCapacity: capacityInput.trim() || farmProfile.totalCapacity,
      marketRatePerKg: Number(rateInput) > 0 ? Number(rateInput) : farmProfile.marketRatePerKg,
    });
  };

  const handleDiscard = () => {
    setNameInput(farmProfile.name);
    setLocationInput(farmProfile.location);
    setTimezoneInput(farmProfile.timezone);
    setCapacityInput(farmProfile.totalCapacity);
    setRateInput(String(farmProfile.marketRatePerKg));
    pushToast('Unsaved profile edits discarded.', 'info');
  };

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim() || !invEmail.trim()) return;
    inviteMember({
      name: invName.trim(),
      email: invEmail.trim(),
      role: invRole,
      assignedModule: invModule.trim(),
      advisorExpiry: invRole === 'Advisor' ? invExpiry : undefined,
    });
    setInvName('');
    setInvEmail('');
    setInviteOpen(false);
  };

  const openEditMember = (m: TeamMember) => {
    setEditingMember(m);
    setEditRole(m.role);
    setEditModule(m.assignedModule);
    setEditStatus(m.status);
    setEditExpiry(m.advisorExpiry || '2027-02-28');
  };

  const handleSaveMemberEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    updateMemberRole(
      editingMember.id,
      editRole,
      editModule,
      editStatus,
      editRole === 'Advisor' ? editExpiry : undefined
    );
    setEditingMember(null);
  };

  const filteredAudit = auditEvents.filter(
    (evt) =>
      evt.action.toLowerCase().includes(auditQuery.toLowerCase()) ||
      evt.actor.toLowerCase().includes(auditQuery.toLowerCase()) ||
      (evt.reason || '').toLowerCase().includes(auditQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('settingsTitle')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{t('settingsSubtitle')}</p>
        </div>
        {can('settings_edit') ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleDiscard}
              className="px-4 py-2 bg-surface-variant text-on-surface rounded-lg text-sm font-medium hover:bg-surface-container-high transition-colors"
            >
              {t('discardChanges')}
            </button>
            <button
              type="button"
              onClick={handleSaveProfile}
              className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
            >
              {t('saveChanges')}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs font-semibold text-secondary bg-secondary-container/70 px-3 py-2 rounded-lg">
            <Lock className="w-3.5 h-3.5" />
            <span>Read-only for {activeRole}</span>
          </div>
        )}
      </div>

      {/* Bento Row 1: Farm Profile + Language Preference */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Farm Profile Setup Card */}
        <div className="lg:col-span-2 bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/60">
            <Building2 className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">Farm Profile Setup</h2>
              <p className="text-xs text-on-surface-variant">
                Manage core operational details for {farmProfile.name} (ID: {farmProfile.farmIdCode})
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Farm Name
              </label>
              <input
                type="text"
                value={nameInput}
                disabled={!can('settings_edit')}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Primary Location (Village / Taluka / District)
              </label>
              <input
                type="text"
                value={locationInput}
                disabled={!can('settings_edit')}
                onChange={(e) => setLocationInput(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Timezone
              </label>
              <select
                value={timezoneInput}
                disabled={!can('settings_edit')}
                onChange={(e) => setTimezoneInput(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
              >
                <option value="(GMT+05:30) India Standard Time (IST)">
                  (GMT+05:30) India Standard Time (IST)
                </option>
                <option value="(GMT+00:00) Coordinated Universal Time (UTC)">
                  (GMT+00:00) Coordinated Universal Time (UTC)
                </option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Total Capacity
                </label>
                <input
                  type="text"
                  value={capacityInput}
                  disabled={!can('settings_edit')}
                  onChange={(e) => setCapacityInput(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Live Rate (₹/kg)
                </label>
                <input
                  type="number"
                  min={1}
                  value={rateInput}
                  disabled={!can('settings_edit')}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 font-mono text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Language Preference Toggle Card */}
        <div className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/60">
              <Languages className="w-5 h-5 text-primary" />
              <div>
                <h2 className="font-display text-lg font-bold text-on-surface">
                  Language Preference
                </h2>
                <p className="text-xs text-on-surface-variant">Select interface display language</p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <label
                className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-colors ${
                  language === 'en'
                    ? 'border-primary bg-surface-container-low'
                    : 'border-outline-variant hover:bg-surface-container-low/60'
                }`}
              >
                <span className="text-sm font-bold text-on-surface">English (India)</span>
                <input
                  type="radio"
                  name="lang"
                  checked={language === 'en'}
                  onChange={() => setLanguage('en')}
                  className="text-primary focus:ring-primary"
                />
              </label>

              <label
                className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-colors ${
                  language === 'mr'
                    ? 'border-primary bg-surface-container-low'
                    : 'border-outline-variant hover:bg-surface-container-low/60'
                }`}
              >
                <span className="text-sm font-bold text-on-surface">मराठी (Marathi)</span>
                <input
                  type="radio"
                  name="lang"
                  checked={language === 'mr'}
                  onChange={() => setLanguage('mr')}
                  className="text-primary focus:ring-primary"
                />
              </label>
            </div>
          </div>

          <p className="text-xs text-on-surface-variant mt-4 pt-3 border-t border-outline-variant/60">
            Instant bilingual translation active across navigation, metrics, and alert advisories.
          </p>
        </div>
      </div>

      {/* User Roles & Permissions Management Card */}
      <div className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-outline-variant/60 gap-4">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">
                User Roles & Permissions Management
              </h2>
              <p className="text-xs text-on-surface-variant">
                Least-privilege access hierarchy across your farm workspace (PRD FR-RBAC-01..04)
              </p>
            </div>
          </div>
          {can('team_manage') && (
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-semibold hover:bg-primary/90 flex items-center gap-2 self-start sm:self-auto"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite Member</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant text-xs font-semibold">
                <th className="py-3 px-3">User Name</th>
                <th className="py-3 px-3">Role / Access Level</th>
                <th className="py-3 px-3">Assigned Module & Scope</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/50">
              {teamMembers.map((member) => (
                <tr key={member.id} className="hover:bg-surface-container-low/50">
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-3">
                      <InitialsAvatar
                        initials={member.initials}
                        tone={member.role === 'Advisor' ? 'teal' : member.role === 'Owner' ? 'emerald' : 'slate'}
                        className="w-8 h-8"
                      />
                      <div>
                        <p className="font-bold text-on-surface text-sm">{member.name}</p>
                        <p className="text-xs text-on-surface-variant">{member.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                        member.role === 'Owner'
                          ? 'bg-primary text-on-primary'
                          : member.role === 'Advisor'
                          ? 'bg-tertiary text-on-tertiary'
                          : member.role === 'Manager'
                          ? 'bg-secondary text-on-secondary'
                          : 'bg-surface-variant text-on-surface-variant'
                      }`}
                    >
                      {member.role}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-xs text-on-surface">
                    <div>{member.assignedModule}</div>
                    {member.advisorExpiry && (
                      <div className="text-[11px] text-tertiary font-mono mt-0.5">
                        Consent expires: {member.advisorExpiry}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                        member.status === 'Active'
                          ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {member.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {can('team_manage') ? (
                      <button
                        type="button"
                        onClick={() => openEditMember(member)}
                        className="p-1.5 hover:bg-surface-variant rounded-lg text-on-surface-variant hover:text-on-surface"
                        aria-label={`Edit ${member.name}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="text-xs text-on-surface-variant">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Notifications + Audit Logs + Terms & Privacy */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Notification Preferences */}
        <div className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/60">
            <BellRing className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-display text-base font-bold text-on-surface">
                Notification Preferences
              </h2>
              <p className="text-xs text-on-surface-variant">Configure alert channels</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-xs text-on-surface">
                  Critical Bio-Security Alerts
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Mandatory safety notice (cannot be disabled)
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.criticalBioSecurity}
                disabled
                className="w-4 h-4 text-primary rounded opacity-70"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-xs text-on-surface">
                  Feed & Water Thresholds
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Daily automated inventory & missing-entry reminders
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.feedWaterThresholds}
                onChange={(e) => updateNotifications({ feedWaterThresholds: e.target.checked })}
                className="w-4 h-4 text-primary rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-xs text-on-surface">
                  ML Risk Scoring (Phase 3 Gated)
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Disabled until validated farm training data & expert sign-off
                </p>
              </div>
              <input
                type="checkbox"
                checked={notifications.aiHealthPredictions}
                disabled
                className="w-4 h-4 text-primary rounded opacity-50"
              />
            </div>
          </div>
        </div>

        {/* Append-Only Audit Logs Card */}
        <div className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-outline-variant/60">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 text-primary" />
              <div>
                <h2 className="font-display text-base font-bold text-on-surface">Audit Logs</h2>
                <p className="text-xs text-on-surface-variant">Append-only compliance trail</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-surface-container-low border border-outline-variant rounded-lg px-3 py-1.5">
            <Search className="w-3.5 h-3.5 text-on-surface-variant" />
            <input
              type="text"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Search audit events..."
              className="w-full bg-transparent text-xs focus:outline-none"
            />
          </div>

          <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            {filteredAudit.map((evt) => (
              <div
                key={evt.id}
                className="p-3 bg-surface-container-low rounded-lg border border-outline-variant/60 text-xs"
              >
                <div className="flex justify-between items-start gap-2">
                  <p className="font-semibold text-on-surface">{evt.action}</p>
                  <span className="text-[11px] font-mono text-on-surface-variant whitespace-nowrap">
                    {evt.timestamp}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  By {evt.actor} ({evt.actorRole})
                  {evt.oldValue || evt.newValue
                    ? ` · ${evt.oldValue ? `${evt.oldValue} → ` : ''}${evt.newValue || ''}`
                    : ''}
                </p>
                {evt.reason && (
                  <p className="text-[11px] text-primary mt-0.5">Reason: {evt.reason}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Terms & Privacy Review Status Card */}
        <div className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/60">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <div>
                <h2 className="font-display text-base font-bold text-on-surface">
                  Terms & Privacy Review
                </h2>
                <p className="text-xs text-on-surface-variant">Compliance & data governance</p>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 bg-surface-container-low rounded-lg border border-outline-variant/60">
                <span className="font-semibold text-on-surface">{farmProfile.acceptedTermsVersion}</span>
                <span className="font-bold text-primary bg-primary-fixed/40 px-2 py-0.5 rounded">
                  Accepted
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-surface-container-low rounded-lg border border-outline-variant/60">
                <span className="font-semibold text-on-surface">AI Telemetry Privacy Agreement</span>
                <span className="font-bold text-primary bg-primary-fixed/40 px-2 py-0.5 rounded">
                  Accepted
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-outline-variant/60 flex items-center justify-between text-xs text-on-surface-variant">
            <span>Recorded: {farmProfile.acceptedTermsAt}</span>
            <button
              type="button"
              onClick={() => setTermsOpen(true)}
              className="text-primary font-bold hover:underline"
            >
              View Document
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Invite Team Member */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Invite Farm Team Member</h3>
              <button type="button" onClick={() => setInviteOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleInviteSubmit} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name</label>
                <input
                  type="text"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email or Phone</label>
                <input
                  type="text"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  placeholder="name@greenvalley.ag"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role (Least Privilege)</label>
                <select
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as RoleType)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  <option value="Manager">Manager</option>
                  <option value="Worker">Worker (Assigned Forms Only)</option>
                  <option value="Advisor">Advisor (Scoped Read-Only + Expiry)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Assigned Module Scope</label>
                <input
                  type="text"
                  value={invModule}
                  onChange={(e) => setInvModule(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              {invRole === 'Advisor' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Consent Expiry Date (PRD FR-RBAC-04)
                  </label>
                  <input
                    type="date"
                    value={invExpiry}
                    onChange={(e) => setInvExpiry(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Send Scoped Invite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Team Member Role / Revoke */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">
                Edit Access: {editingMember.name}
              </h3>
              <button type="button" onClick={() => setEditingMember(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMemberEdit} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as RoleType)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  <option value="Owner">Owner</option>
                  <option value="Manager">Manager</option>
                  <option value="Worker">Worker</option>
                  <option value="Advisor">Advisor</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Assigned Scope</label>
                <input
                  type="text"
                  value={editModule}
                  onChange={(e) => setEditModule(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Membership Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as 'Active' | 'Deactivated')}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  <option value="Active">Active</option>
                  <option value="Deactivated">Deactivated / Revoked</option>
                </select>
              </div>
              {editRole === 'Advisor' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Advisor Expiry Date</label>
                  <input
                    type="date"
                    value={editExpiry}
                    onChange={(e) => setEditExpiry(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Save & Audit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Terms & Data Governance Document */}
      {termsOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-lg w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">
                Data Governance & Veterinary Disclaimer
              </h3>
              <button type="button" onClick={() => setTermsOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs text-on-surface-variant leading-relaxed">
              <p className="text-on-surface font-semibold">
                {farmProfile.acceptedTermsVersion} · Accepted {farmProfile.acceptedTermsAt}
              </p>
              <p>
                1. <strong>Tenant Data Ownership:</strong> All farm, shed, batch, operational, and financial records belong exclusively to the farm tenant ({farmProfile.name}).
              </p>
              <p>
                2. <strong>Non-Diagnostic Boundaries:</strong> PoultryMitra AI provides transparent rule-based operational insights and never performs veterinary diagnosis, drug prescription, or dosage calculation.
              </p>
              <p>
                3. <strong>Consent-Based Advisor Access:</strong> External advisors receive time-bounded, read-only access to explicitly shared batches and may be revoked at any time by the Farm Owner.
              </p>
            </div>
            <div className="px-6 py-4 border-t border-outline-variant flex justify-end">
              <button
                type="button"
                onClick={() => setTermsOpen(false)}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
