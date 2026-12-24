import React from 'react';
import {
  BarChart3,
  LayoutDashboard,
  Package,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { NavTab } from '../types/poultry';
import { useFarm } from '../context/FarmContext';

interface MobileNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({ activeTab, onSelectTab }) => {
  const { t } = useFarm();

  const items: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: t('dashboard'), icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-5 h-5" /> },
    { id: 'biosecurity', label: 'Bio-Security', icon: <ShieldCheck className="w-5 h-5" /> },
    { id: 'inventory', label: 'Inventory', icon: <Package className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 bg-surface border-t border-outline-variant z-50 flex justify-around items-center h-16 px-1"
      aria-label="Mobile navigation"
    >
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`flex flex-col items-center justify-center flex-1 py-1.5 text-[11px] transition-colors ${
              active ? 'text-primary font-bold' : 'text-on-surface-variant font-medium'
            }`}
          >
            {item.icon}
            <span className="mt-0.5 truncate max-w-[68px]">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
