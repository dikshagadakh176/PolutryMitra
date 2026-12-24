import React, { useState } from 'react';
import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import { FarmProvider, useFarm } from './context/FarmContext';
import { NavTab } from './types/poultry';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { MobileNav } from './components/MobileNav';
import { HelpSupportModal } from './components/HelpSupportModal';
import { DashboardView } from './components/views/DashboardView';
import { FlockAnalyticsView } from './components/views/FlockAnalyticsView';
import { BioSecurityView } from './components/views/BioSecurityView';
import { InventoryView } from './components/views/InventoryView';
import { SettingsView } from './components/views/SettingsView';

const AppShell: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [helpOpen, setHelpOpen] = useState(false);
  const { toasts, dismissToast } = useFarm();

  return (
    <div className="min-h-screen flex bg-background text-on-background">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenHelp={() => setHelpOpen(true)}
      />

      <div className="flex-1 md:ml-64 flex flex-col min-w-0">
        <TopBar activeTab={activeTab} onSelectTab={setActiveTab} />

        <main className="flex-1 px-4 md:px-8 py-6 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && <DashboardView />}
          {activeTab === 'analytics' && <FlockAnalyticsView />}
          {activeTab === 'biosecurity' && <BioSecurityView />}
          {activeTab === 'inventory' && <InventoryView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      <MobileNav activeTab={activeTab} onSelectTab={setActiveTab} />
      <HelpSupportModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${
                toast.tone === 'error'
                  ? 'bg-error-container text-on-error-container border-error/30'
                  : toast.tone === 'info'
                  ? 'bg-surface-container-lowest text-on-surface border-outline-variant'
                  : 'bg-primary text-on-primary border-primary'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.tone === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : toast.tone === 'info' ? (
                  <Info className="w-4 h-4 shrink-0 text-primary" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>{toast.text}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="opacity-80 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <FarmProvider>
      <AppShell />
    </FarmProvider>
  );
}
