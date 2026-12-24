import React from 'react';

export const FarmBrandEmblem: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <div className={`${className} rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-sm`}>
    <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
      <path
        d="M5 14L16 5L27 14V26C27 26.5523 26.5523 27 26 27H6C5.44772 27 5 26.5523 5 26V14Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M11 21C11 17.6863 13.2386 15 16 15C18.7614 15 21 17.6863 21 21"
        stroke="#6ffbbe"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="16" cy="11.5" r="2" fill="#6ffbbe" />
    </svg>
  </div>
);

export const InitialsAvatar: React.FC<{
  initials: string;
  tone?: 'emerald' | 'slate' | 'teal';
  className?: string;
}> = ({ initials, tone = 'emerald', className = 'w-9 h-9' }) => {
  const toneClasses =
    tone === 'emerald'
      ? 'bg-primary-container text-on-primary-container'
      : tone === 'teal'
      ? 'bg-tertiary-fixed text-on-tertiary-fixed'
      : 'bg-secondary-container text-on-secondary-container';

  return (
    <div
      className={`${className} ${toneClasses} rounded-full flex items-center justify-center font-display font-bold text-xs tracking-wide shrink-0`}
    >
      {initials}
    </div>
  );
};

export const SupplierEmblem: React.FC<{ type: 'feed' | 'vax' | 'clean' }> = ({ type }) => {
  if (type === 'feed') {
    return (
      <div className="w-10 h-10 rounded-lg bg-primary-fixed/40 text-primary flex items-center justify-center shrink-0 border border-outline-variant/50">
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
          <path d="M12 3V21M12 7C9 7 7 5 7 3M12 11C15 11 17 9 17 7M12 15C9 15 7 13 7 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-10 h-10 rounded-lg bg-secondary-container text-secondary flex items-center justify-center shrink-0 border border-outline-variant/50">
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
        <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
  );
};
