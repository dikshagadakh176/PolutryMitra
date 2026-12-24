import React from 'react';
import { BookOpen, Calculator, ShieldAlert, X } from 'lucide-react';

interface HelpSupportModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpSupportModal: React.FC<HelpSupportModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-primary" />
            <h2 className="font-display text-lg font-bold text-on-surface">
              Metric Definitions & Veterinary Safety Guide
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-variant/60"
            aria-label="Close help modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm text-on-surface">
          <div className="p-4 rounded-xl bg-error-container/50 border border-error/25 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-bold text-on-error-container">
                Non-Diagnostic Advisory Boundary
              </h3>
              <p className="text-on-error-container/90 mt-1 leading-relaxed">
                PoultryMitra AI does not diagnose poultry diseases, prescribe medicines, or calculate drug dosages. All environmental or mortality triggers are transparent rule-based alerts designed to prompt physical shed inspection and qualified veterinary consultation.
              </p>
            </div>
          </div>

          <div>
            <h3 className="font-display font-bold text-base flex items-center gap-2 mb-3">
              <Calculator className="w-4 h-4 text-primary" />
              Transparent Production Formulas (PRD Appendix A)
            </h3>
            <div className="space-y-3">
              <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant/70">
                <p className="font-semibold text-on-surface">1. Mortality Rate (%)</p>
                <p className="text-xs text-on-surface-variant mt-1 font-mono">
                  (Cumulative Mortality + Culls) ÷ Initial Opening Placement Count × 100
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant/70">
                <p className="font-semibold text-on-surface">2. Average Sampled Weight (grams)</p>
                <p className="text-xs text-on-surface-variant mt-1 font-mono">
                  Sum of Valid Sample Weights ÷ Sample Bird Count (displays "Insufficient Data" if no sample recorded)
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant/70">
                <p className="font-semibold text-on-surface">3. Feed Conversion Ratio (FCR)</p>
                <p className="text-xs text-on-surface-variant mt-1 font-mono">
                  Cumulative Feed Consumed (kg) ÷ Net Live-Weight Gain (kg)
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  If feed or weight sample inputs are missing, FCR displays "Insufficient Data" rather than inferring or fabricating a number.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant/70">
                <p className="font-semibold text-on-surface">4. Estimated Batch Gross Result</p>
                <p className="text-xs text-on-surface-variant mt-1 font-mono">
                  Recorded Sales (or Projected Live Biomass × Market Rate) − Recorded Attributable Costs
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-outline-variant flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary/90"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
