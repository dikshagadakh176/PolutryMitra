import React from 'react';
import { Bell, Languages, Shield, Sprout } from 'lucide-react';
import { NavTab, RoleType } from '../types/poultry';
import { useFarm } from '../context/FarmContext';
import { InitialsAvatar } from './Avatars';

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const ROLES: RoleType[] = ['Owner', 'Manager', 'Worker', 'Advisor'];

export const TopBar: React.FC<TopBarProps> = ({ activeTab, onSelectTab }) => {
  const {
    language,
    setLanguage,
    activeRole,
    setActiveRole,
    alerts,
    teamMembers,
    t,
  } = useFarm();

  const openAlertsCount = alerts.filter((a) => a.status === 'open').length;
  const activeMember = teamMembers.find((m) => m.role === activeRole) || teamMembers[0];

  const tabTitles: Record<NavTab, string> = {
    dashboard: t('dashboard'),
    analytics: t('analytics'),
    biosecurity: t('biosecurity'),
    inventory: t('inventory'),
    settings: t('settings'),
  };

  return (
    <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-outline-variant/70 h-16">
      <div className="flex items-center justify-between gap-4 px-4 md:px-8 h-full max-w-7xl mx-auto">
        {/* Zone 1: Brand + Context */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="md:hidden w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
            <Sprout className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-extrabold text-primary whitespace-nowrap shrink-0">
            {t('appTitle')}
          </span>
          <span className="hidden sm:inline text-outline-variant">/</span>
          <span className="hidden sm:inline text-sm font-medium text-on-surface-variant truncate">
            {tabTitles[activeTab]}
          </span>
        </div>

        {/* Zone 2 & 3: Interactive Controls (Role Switcher, Alerts Shortcut, EN/मराठी, Profile) */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Interactive Role Switcher for PRD RBAC validation */}
          <div className="hidden lg:flex items-center gap-1.5 bg-surface-container-low px-2.5 py-1.5 rounded-lg border border-outline-variant/80">
            <Shield className="w-3.5 h-3.5 text-primary shrink-0" />
            <label htmlFor="role-switcher" className="sr-only">
              Active User Role
            </label>
            <select
              id="role-switcher"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value as RoleType)}
              className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer pr-1"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  Role: {r}
                </option>
              ))}
            </select>
          </div>

          {/* Alerts Counter Button */}
          <button
            type="button"
            onClick={() => onSelectTab('biosecurity')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/80 text-xs font-semibold text-on-surface hover:bg-surface-variant/60 transition-colors whitespace-nowrap shrink-0"
            title="View active rule-based alerts"
          >
            <Bell className={`w-3.5 h-3.5 ${openAlertsCount > 0 ? 'text-error' : 'text-primary'}`} />
            <span className="tabular-nums">
              {openAlertsCount > 0 ? `${openAlertsCount} Alert${openAlertsCount > 1 ? 's' : ''}` : 'No Open Alerts'}
            </span>
          </button>

          {/* Language Toggle (EN / मराठी) */}
          <button
            type="button"
            onClick={() => setLanguage(language === 'en' ? 'mr' : 'en')}
            className="flex items-center gap-1.5 bg-surface-container-low px-3 py-1.5 rounded-lg border border-outline-variant/80 text-xs font-semibold text-on-surface hover:bg-surface-variant/60 transition-colors whitespace-nowrap shrink-0"
          >
            <Languages className="w-3.5 h-3.5 text-primary" />
            <span>{language === 'en' ? 'EN / मराठी' : 'मराठी / EN'}</span>
          </button>

          <InitialsAvatar initials={activeMember.initials} />
        </div>
      </div>
    </header>
  );
};
