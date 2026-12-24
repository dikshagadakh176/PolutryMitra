import React from 'react';
import {
  Activity,
  BarChart3,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { NavTab } from '../types/poultry';
import { useFarm } from '../context/FarmContext';
import { FarmBrandEmblem } from './Avatars';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenHelp: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelectTab, onOpenHelp }) => {
  const { farmProfile, activeBatch, t, activeRole, resetDemoWorkspace } = useFarm();

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'analytics', label: t('analytics'), icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'biosecurity', label: t('biosecurity'), icon: <ShieldCheck className="w-5 h-5" /> },
    { id: 'inventory', label: t('inventory'), icon: <Package className="w-5 h-5" /> },
    { id: 'settings', label: t('settings'), icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <aside className="hidden md:flex flex-col h-screen w-64 fixed left-0 top-0 z-40 p-4 bg-surface-container-low border-r border-outline-variant/70">
      {/* Farm Workspace Identity */}
      <div className="flex items-center gap-3 mb-8 px-2 pt-1">
        <FarmBrandEmblem />
        <div className="min-w-0">
          <h2 className="font-display text-sm font-bold text-primary truncate">
            {farmProfile.name}
          </h2>
          <p className="text-xs text-on-surface-variant truncate tabular-nums">
            {activeBatch.code} · {activeBatch.status === 'active' ? 'Active' : activeBatch.status}
          </p>
        </div>
      </div>

      {/* Primary Navigation */}
      <nav className="flex flex-col gap-1 flex-1" aria-label="Main navigation">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left whitespace-nowrap ${
                isActive
                  ? 'bg-primary-container text-on-primary-container font-bold shadow-xs'
                  : 'text-on-surface-variant font-medium hover:bg-surface-variant/60 hover:text-on-surface'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Role Summary */}
      <div className="mb-3 px-3 py-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/60">
        <div className="flex items-center justify-between text-xs text-on-surface-variant">
          <span>{t('activeRoleLabel')}</span>
          <Activity className="w-3.5 h-3.5 text-primary" />
        </div>
        <p className="text-sm font-display font-semibold text-on-surface mt-0.5">{activeRole}</p>
      </div>

      {/* Footer Utilities */}
      <div className="border-t border-outline-variant/70 pt-3 flex flex-col gap-1">
        <button
          type="button"
          onClick={onOpenHelp}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-on-surface-variant hover:bg-surface-variant/60 hover:text-on-surface rounded-lg transition-colors text-left"
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('helpSupport')}</span>
        </button>
        <button
          type="button"
          onClick={resetDemoWorkspace}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-error hover:bg-error-container/70 hover:text-on-error-container rounded-lg transition-colors text-left"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate">Reset Demo Data</span>
        </button>
      </div>
    </aside>
  );
};
