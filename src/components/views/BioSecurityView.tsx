import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  CheckSquare,
  Plus,
  Send,
  ShieldCheck,
  Stethoscope,
  Syringe,
  UserCheck,
  Wind,
  X,
} from 'lucide-react';
import { useFarm } from '../../context/FarmContext';
import { InitialsAvatar } from '../Avatars';

export const BioSecurityView: React.FC = () => {
  const {
    t,
    language,
    can,
    alerts,
    updateAlertStatus,
    vaccinations,
    addVaccinationLog,
    sanitationTasks,
    toggleSanitationTask,
    visitors,
    addVisitor,
    checkoutVisitor,
    healthEvents,
    addHealthEvent,
    activeBatch,
    pushToast,
  } = useFarm();

  const [vetModalOpen, setVetModalOpen] = useState(false);
  const [vetNotes, setVetNotes] = useState('');
  const [visitorModalOpen, setVisitorModalOpen] = useState(false);
  const [visName, setVisName] = useState('');
  const [visCompany, setVisCompany] = useState('');
  const [visVehicle, setVisVehicle] = useState('');

  const [vaxModalOpen, setVaxModalOpen] = useState(false);
  const [vaxShed, setVaxShed] = useState('House #3');
  const [vaxProduct, setVaxProduct] = useState('');
  const [vaxDate, setVaxDate] = useState(new Date().toISOString().split('T')[0]);
  const [vaxPerson, setVaxPerson] = useState('Rajesh Patil');
  const [vaxNotes, setVaxNotes] = useState('');

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evSeverity, setEvSeverity] = useState<'High' | 'Medium' | 'Low'>('Low');
  const [evDetails, setEvDetails] = useState('');

  const completedTasks = sanitationTasks.filter((s) => s.completed).length;
  const checklistPct = Math.round((completedTasks / Math.max(1, sanitationTasks.length)) * 100);
  const openAlerts = alerts.filter((a) => a.status === 'open');

  const handleRequestVetReview = (e: React.FormEvent) => {
    e.preventDefault();
    pushToast(
      `Scoped read-only history for ${activeBatch.code} shared with Dr. Ramesh Deshmukh (Advisory review requested).`
    );
    setVetNotes('');
    setVetModalOpen(false);
  };

  const handleAddVisitor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!visName.trim()) return;
    addVisitor({
      name: visName.trim(),
      roleOrCompany: visCompany.trim() || 'External Contractor',
      vehicleNumber: visVehicle.trim() || 'N/A',
      sanitized: true,
    });
    setVisName('');
    setVisCompany('');
    setVisVehicle('');
    setVisitorModalOpen(false);
  };

  const handleAddVax = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaxProduct.trim()) return;
    addVaccinationLog({
      batchId: activeBatch.id,
      shedLabel: vaxShed,
      productName: vaxProduct.trim(),
      scheduledDate: vaxDate,
      status: 'Completed',
      responsiblePerson: vaxPerson,
      notes: vaxNotes.trim() || 'Historical prophylaxis record logged.',
    });
    setVaxProduct('');
    setVaxNotes('');
    setVaxModalOpen(false);
  };

  const handleAddHealthEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim()) return;
    addHealthEvent({
      batchId: activeBatch.id,
      shedLabel: activeBatch.shedName,
      category: 'Behavior',
      severity: evSeverity,
      summary: evSummary.trim(),
      details: evDetails.trim() || 'Non-diagnostic observation logged for advisor review.',
    });
    setEvSummary('');
    setEvDetails('');
    setEventModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Page Header Banner */}
      <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('bioSecurityTitle')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{t('bioSecuritySubtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary-fixed/40 px-3 py-1.5 rounded-lg">
            <ShieldCheck className="w-4 h-4" />
            Bio-Security Tier 1 Operational
          </span>
        </div>
      </div>

      {/* Bento Grid: Active Triggers + Vet Escalation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Bio-Security & Climate Triggers */}
        <div className="lg:col-span-2 bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <h2 className="font-display text-lg font-bold flex items-center gap-2 text-on-surface">
                <AlertTriangle className="w-5 h-5 text-primary" />
                Active Bio-Security & Climate Triggers
              </h2>
              <span className="px-2.5 py-1 rounded-lg bg-error-container text-on-error-container text-xs font-semibold tabular-nums">
                {openAlerts.length} Open Alert{openAlerts.length !== 1 ? 's' : ''}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mb-4">
              Explainable rule-based thresholds and environmental compliance across all 4 houses. Alerts are advisory only and never medical diagnoses.
            </p>

            <div className="space-y-3">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                    alert.status === 'open' && alert.severity === 'high'
                      ? 'bg-error-container/35 border-error/40'
                      : 'bg-surface-container-low border-outline-variant'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Wind
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        alert.severity === 'high' ? 'text-error' : 'text-tertiary'
                      }`}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-sm font-bold text-on-surface">
                          {language === 'mr' ? alert.titleMr : alert.title} — {alert.shedName}
                        </h4>
                        <span className="text-xs font-mono font-semibold text-error">
                          {alert.observedValue}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                        {language === 'mr' ? alert.advisoryNextStepMr : alert.advisoryNextStep}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-1.5 font-mono">
                        {alert.ruleVersion} · Status: {alert.status.toUpperCase()}
                        {alert.actionedBy ? ` by ${alert.actionedBy}` : ''}
                      </p>
                    </div>
                  </div>

                  {alert.status === 'open' && can('alert_action') && (
                    <button
                      type="button"
                      onClick={() => updateAlertStatus(alert.id, 'acknowledged', 'Inspected shed conditions')}
                      className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold whitespace-nowrap self-start shrink-0 hover:bg-primary/90"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-outline-variant/60 flex justify-between items-center text-xs text-on-surface-variant">
            <span>Last Sensor / Manual Check: 2 hours ago</span>
            <span className="font-mono">Rule Engine v1.4</span>
          </div>
        </div>

        {/* Safe Veterinary Escalation Pathway */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Stethoscope className="w-5 h-5 text-primary" />
              <h2 className="font-display text-lg font-bold text-on-surface">Vet Escalation</h2>
            </div>
            <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
              Consent-based advisory pathway for expert veterinary review and structured flock history sharing (PRD §11.5).
            </p>

            <div className="p-4 bg-surface-container-low rounded-xl border border-outline-variant/70 mb-4">
              <div className="flex items-center gap-3 mb-3">
                <InitialsAvatar initials="DR" tone="teal" className="w-10 h-10" />
                <div>
                  <h4 className="font-display text-sm font-bold text-on-surface">
                    Dr. Ramesh Deshmukh, DVM
                  </h4>
                  <p className="text-xs text-on-surface-variant">Regional Poultry Advisor</p>
                </div>
              </div>
              <div className="text-xs text-on-surface-variant space-y-1">
                <p>
                  Status: <span className="text-primary font-bold">On Call / Available</span>
                </p>
                <p>Typical Response: ~15 mins · Access expires Jan 31, 2027</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setVetModalOpen(true)}
            className="w-full py-2.5 bg-primary text-on-primary rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>Request Veterinary Review</span>
          </button>
        </div>
      </div>

      {/* Secondary Grid: Vaccination Logs + Quarantine & Sanitation Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Vaccination & Medication Logs */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-on-surface">
              <Syringe className="w-4 h-4 text-primary" />
              Vaccination & Medication Logs
            </h3>
            <button
              type="button"
              onClick={() => setVaxModalOpen(true)}
              className="px-3 py-1.5 bg-surface-container-low text-primary rounded-lg text-xs font-semibold hover:bg-surface-variant/60 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Record</span>
            </button>
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Historical record keeping only (no automated dosage or treatment recommendation per PRD FR-OPS-06).
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant font-semibold">
                  <th className="py-2.5 pr-2">House</th>
                  <th className="py-2.5 pr-2">Product / Vaccine</th>
                  <th className="py-2.5 pr-2">Date</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50">
                {vaccinations.map((v) => (
                  <tr key={v.id} className="hover:bg-surface-container-low/60">
                    <td className="py-3 pr-2 font-medium">{v.shedLabel}</td>
                    <td className="py-3 pr-2">
                      <div className="font-semibold text-on-surface">{v.productName}</div>
                      <div className="text-[11px] text-on-surface-variant">{v.responsiblePerson}</div>
                    </td>
                    <td className="py-3 pr-2 font-mono tabular-nums">{v.scheduledDate}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          v.status === 'Completed'
                            ? 'bg-primary-fixed text-on-primary-fixed'
                            : v.status === 'In Progress'
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                            : 'bg-surface-variant text-on-surface'
                        }`}
                      >
                        {v.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quarantine & Sanitation Checklists */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-on-surface">
              <CheckSquare className="w-4 h-4 text-primary" />
              Quarantine & Sanitation Checklists
            </h3>
            <span className="text-xs font-mono font-bold text-primary tabular-nums">
              {checklistPct}% Complete
            </span>
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Mandatory daily bio-security sanitation protocols for personnel and equipment.
          </p>

          <div className="space-y-3">
            {sanitationTasks.map((task) => (
              <label
                key={task.id}
                className="flex items-start gap-3 p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/70 cursor-pointer hover:bg-surface-variant/40 transition-colors"
              >
                <input
                  type="checkbox"
                  checked={task.completed}
                  onChange={() => toggleSanitationTask(task.id)}
                  className="w-4 h-4 mt-0.5 text-primary rounded border-outline focus:ring-primary"
                />
                <div className="flex-1">
                  <span
                    className={`text-sm font-medium ${
                      task.completed ? 'line-through text-on-surface-variant' : 'text-on-surface'
                    }`}
                  >
                    {task.title}
                  </span>
                  <p className="text-xs text-on-surface-variant mt-0.5">{task.scheduleNote}</p>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Visitor Access Log + Health & Mortality Event Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Visitor Access Log */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-on-surface">
              <BadgeCheck className="w-4 h-4 text-primary" />
              Visitor Access Log
            </h3>
            <button
              type="button"
              onClick={() => setVisitorModalOpen(true)}
              className="px-3 py-1.5 bg-surface-container-low text-primary rounded-lg text-xs font-semibold hover:bg-surface-variant/60"
            >
              + Add Visitor
            </button>
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Strict bio-security tracking for contractors, feed delivery drivers, and inspectors.
          </p>

          <div className="space-y-3">
            {visitors.map((vis) => (
              <div
                key={vis.id}
                className="flex items-center justify-between gap-3 p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserCheck className="w-4 h-4 text-secondary shrink-0" />
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-on-surface truncate">
                      {vis.name} ({vis.roleOrCompany})
                    </h4>
                    <p className="text-xs text-on-surface-variant font-mono truncate">
                      {vis.status === 'On Site'
                        ? `Checked In: ${vis.checkedInAt} · ${vis.vehicleNumber}`
                        : `Checked Out: ${vis.checkedOutAt} · Sanitized`}
                    </p>
                  </div>
                </div>
                {vis.status === 'On Site' ? (
                  <button
                    type="button"
                    onClick={() => checkoutVisitor(vis.id)}
                    className="px-2.5 py-1 bg-primary-fixed text-on-primary-fixed text-xs font-semibold rounded-md hover:opacity-90 shrink-0"
                  >
                    Mark Departed
                  </button>
                ) : (
                  <span className="px-2.5 py-1 bg-surface-variant text-on-surface text-xs font-medium rounded-md shrink-0">
                    Departed
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Health & Mortality Event Logs */}
        <div className="bg-surface-container-lowest p-6 rounded-xl border border-outline-variant/80">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-on-surface">
              <Activity className="w-4 h-4 text-error" />
              Health & Mortality Event Logs
            </h3>
            <button
              type="button"
              onClick={() => setEventModalOpen(true)}
              className="px-3 py-1.5 bg-surface-container-low text-primary rounded-lg text-xs font-semibold hover:bg-surface-variant/60"
            >
              + Log Observation
            </button>
          </div>
          <p className="text-xs text-on-surface-variant mb-4">
            Categorized daily flock observations and mortality baseline notes.
          </p>

          <div className="space-y-3">
            {healthEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-3 p-3.5 bg-surface-container-low rounded-xl border border-outline-variant/80"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-on-surface">{ev.summary}</h4>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        ev.severity === 'High'
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-surface-variant text-on-surface-variant'
                      }`}
                    >
                      {ev.severity}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">{ev.details}</p>
                </div>
                <span className="text-xs text-on-surface-variant font-mono whitespace-nowrap">
                  {ev.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Modal: Request Vet Review */}
      {vetModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Request Veterinary Review</h3>
              <button type="button" onClick={() => setVetModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRequestVetReview} className="p-6 space-y-4 text-sm">
              <p className="text-xs text-on-surface-variant leading-relaxed">
                This shares a read-only snapshot of <strong>{activeBatch.code}</strong> mortality, feed, weight, and environmental records with Dr. Ramesh Deshmukh for advisory review.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Observations / Questions for Vet</label>
                <textarea
                  rows={3}
                  value={vetNotes}
                  onChange={(e) => setVetNotes(e.target.value)}
                  placeholder="Describe shed ventilation, feed intake changes, or bird activity..."
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVetModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Send Scoped History
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Visitor */}
      {visitorModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Check In Farm Visitor</h3>
              <button type="button" onClick={() => setVisitorModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddVisitor} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Visitor Name</label>
                <input
                  type="text"
                  value={visName}
                  onChange={(e) => setVisName(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Company / Role</label>
                <input
                  type="text"
                  value={visCompany}
                  onChange={(e) => setVisCompany(e.target.value)}
                  placeholder="e.g. Feed Delivery / Inspector"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vehicle Number</label>
                <input
                  type="text"
                  value={visVehicle}
                  onChange={(e) => setVisVehicle(e.target.value)}
                  placeholder="e.g. MH-17-AB-2041"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVisitorModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Check In (Sanitized)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Vaccination Record */}
      {vaxModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Record Vaccination / Medication</h3>
              <button type="button" onClick={() => setVaxModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddVax} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Shed / House</label>
                <input
                  type="text"
                  value={vaxShed}
                  onChange={(e) => setVaxShed(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vaccine / Product Name</label>
                <input
                  type="text"
                  value={vaxProduct}
                  onChange={(e) => setVaxProduct(e.target.value)}
                  placeholder="e.g. Gumboro (IBD) Booster"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Date</label>
                  <input
                    type="date"
                    value={vaxDate}
                    onChange={(e) => setVaxDate(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Responsible Person</label>
                  <input
                    type="text"
                    value={vaxPerson}
                    onChange={(e) => setVaxPerson(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={vaxNotes}
                  onChange={(e) => setVaxNotes(e.target.value)}
                  placeholder="Batch vial number / administration route"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVaxModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Save Historical Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Log Health Event */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">Log Health Observation</h3>
              <button type="button" onClick={() => setEventModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddHealthEvent} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Observation Summary</label>
                <input
                  type="text"
                  value={evSummary}
                  onChange={(e) => setEvSummary(e.target.value)}
                  placeholder="e.g. House #3 — Reduced midday feed uptake"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Severity (User-Selected)</label>
                <select
                  value={evSeverity}
                  onChange={(e) => setEvSeverity(e.target.value as 'High' | 'Medium' | 'Low')}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={evDetails}
                  onChange={(e) => setEvDetails(e.target.value)}
                  placeholder="Describe shed observation..."
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Save Observation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
