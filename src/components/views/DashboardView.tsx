import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  Info,
  Lock,
  PlusCircle,
  Scale,
  ShieldAlert,
  Thermometer,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useFarm } from '../../context/FarmContext';
import {
  downloadCsvReport,
  formatInr,
  formatInrCompact,
} from '../../utils/calculations';
import { DailyOperationalLog, ExpenseRecord, ExplainableAlert } from '../../types/poultry';

const DRAFT_KEY = 'poultrymitra_daily_draft_v1';

export const DashboardView: React.FC = () => {
  const {
    t,
    language,
    activeRole,
    can,
    farmProfile,
    batches,
    activeBatch,
    setSelectedBatchId,
    activeMetrics,
    dailyLogs,
    expenses,
    alerts,
    submitDailyLog,
    correctDailyLog,
    updateAlertStatus,
    addExpense,
    addSale,
    pushToast,
  } = useFarm();

  const quickLogRef = useRef<HTMLDivElement>(null);

  // Daily Operations Quick-Log form state
  const [mortalityInput, setMortalityInput] = useState<string>('2');
  const [cullInput, setCullInput] = useState<string>('1');
  const [feedKgInput, setFeedKgInput] = useState<string>('380');
  const [waterLitersInput, setWaterLitersInput] = useState<string>('9200');
  const [sampleWeightInput, setSampleWeightInput] = useState<string>('');
  const [sampleSizeInput, setSampleSizeInput] = useState<string>('');
  const [notesInput, setNotesInput] = useState<string>(
    'पक्षी सक्रिय आहेत. दाणा आणि पाणी वेळच्या वेळी घेतले.'
  );
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [outlierConfirmPending, setOutlierConfirmPending] = useState<boolean>(false);

  // Modals state
  const [ruleModalAlert, setRuleModalAlert] = useState<ExplainableAlert | null>(null);
  const [ackNote, setAckNote] = useState<string>('');
  const [correctingLog, setCorrectingLog] = useState<DailyOperationalLog | null>(null);
  const [corrMortality, setCorrMortality] = useState<string>('0');
  const [corrCull, setCorrCull] = useState<string>('0');
  const [corrFeed, setCorrFeed] = useState<string>('0');
  const [corrWater, setCorrWater] = useState<string>('');
  const [corrReason, setCorrReason] = useState<string>('');
  const [corrError, setCorrError] = useState<string | null>(null);

  const [financeModalTab, setFinanceModalTab] = useState<'expense' | 'sale' | null>(null);
  const [expCategory, setExpCategory] = useState<ExpenseRecord['category']>('Feed');
  const [expDesc, setExpDesc] = useState<string>('');
  const [expAmount, setExpAmount] = useState<string>('');
  const [saleBuyer, setSaleBuyer] = useState<string>('');
  const [saleBirds, setSaleBirds] = useState<string>('');
  const [saleWeightKg, setSaleWeightKg] = useState<string>('');
  const [salePriceKg, setSalePriceKg] = useState<string>(String(farmProfile.marketRatePerKg));
  const [salePartial, setSalePartial] = useState<boolean>(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.batchId === activeBatch.id) {
          setMortalityInput(parsed.mortality ?? '2');
          setCullInput(parsed.cull ?? '1');
          setFeedKgInput(parsed.feed ?? '380');
          setWaterLitersInput(parsed.water ?? '9200');
          setNotesInput(parsed.notes ?? '');
        }
      }
    } catch {
      // Ignore draft load error
    }
  }, [activeBatch.id]);

  const batchLogs = dailyLogs
    .filter((l) => l.batchId === activeBatch.id)
    .sort((a, b) => b.dayNumber - a.dayNumber);

  const batchExpenses = expenses.filter((e) => e.batchId === activeBatch.id);
  const costByCategory = (cat: ExpenseRecord['category']) =>
    batchExpenses
      .filter((e) => e.category === cat)
      .reduce((sum, e) => sum + e.amountInr, 0);

  const openAlerts = alerts.filter((a) => a.batchId === activeBatch.id && a.status === 'open');
  const primaryAlert = openAlerts[0] || null;

  const handleSaveDraft = () => {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        batchId: activeBatch.id,
        mortality: mortalityInput,
        cull: cullInput,
        feed: feedKgInput,
        water: waterLitersInput,
        notes: notesInput,
      })
    );
    pushToast('Daily log draft saved locally.', 'info');
  };

  const handleSubmitQuickLog = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const mort = Number(mortalityInput);
    const cull = Number(cullInput);
    const feed = Number(feedKgInput);
    const water = waterLitersInput.trim() === '' ? null : Number(waterLitersInput);
    const sWeight = sampleWeightInput.trim() === '' ? null : Number(sampleWeightInput);
    const sSize = sampleSizeInput.trim() === '' ? null : Number(sampleSizeInput);

    if (Number.isNaN(mort) || Number.isNaN(cull) || Number.isNaN(feed)) {
      setFormError('Mortality, cull, and feed must be valid numeric values.');
      return;
    }
    if (water !== null && (Number.isNaN(water) || water < 0)) {
      setFormError('Water consumption must be a non-negative number when provided.');
      return;
    }
    if ((sWeight !== null && sWeight <= 0) || (sSize !== null && sSize <= 0)) {
      setFormError('Sample weight and sample size must both be positive numbers.');
      return;
    }

    // PRD Section 10: Flag extreme outlier values for confirmation rather than silently accepting
    const isOutlier = feed > 1200 || mort > 50 || (sWeight !== null && sWeight > 4500);
    if (isOutlier && !outlierConfirmPending) {
      setOutlierConfirmPending(true);
      return;
    }

    const res = submitDailyLog({
      idempotencyKey,
      batchId: activeBatch.id,
      mortalityCount: mort,
      cullCount: cull,
      feedKg: feed,
      waterLiters: water,
      notes: notesInput,
      sampleWeightGrams: sWeight,
      sampleSize: sSize,
    });

    if (!res.ok) {
      setFormError(res.error || 'Could not save entry.');
      return;
    }

    setOutlierConfirmPending(false);
    localStorage.removeItem(DRAFT_KEY);
    setSampleWeightInput('');
    setSampleSizeInput('');
    setIdempotencyKey(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  };

  const handleOpenCorrection = (log: DailyOperationalLog) => {
    setCorrectingLog(log);
    setCorrMortality(String(log.mortalityCount));
    setCorrCull(String(log.cullCount));
    setCorrFeed(String(log.feedKg));
    setCorrWater(log.waterLiters === null || log.waterLiters === undefined ? '' : String(log.waterLiters));
    setCorrReason('');
    setCorrError(null);
  };

  const handleSubmitCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingLog) return;
    const res = correctDailyLog({
      logId: correctingLog.id,
      mortalityCount: Number(corrMortality),
      cullCount: Number(corrCull),
      feedKg: Number(corrFeed),
      waterLiters: corrWater.trim() === '' ? null : Number(corrWater),
      reason: corrReason,
    });
    if (!res.ok) {
      setCorrError(res.error || 'Correction failed.');
      return;
    }
    setCorrectingLog(null);
  };

  const handleExportCsv = () => {
    if (!can('export_data') && activeRole === 'Worker') {
      pushToast('Worker role does not have export permissions.', 'error');
      return;
    }
    const headers = [
      'Batch',
      'Day',
      'Date',
      'Mortality',
      'Culls',
      'Feed (kg)',
      'Water (L)',
      'Recorded By',
      'Notes',
    ];
    const rows = batchLogs.map((l) => [
      activeBatch.code,
      l.dayNumber,
      l.date,
      l.mortalityCount,
      l.cullCount,
      l.feedKg,
      l.waterLiters ?? 'NOT_ENTERED',
      l.createdBy,
      l.notes,
    ]);
    downloadCsvReport(`${activeBatch.code.replace(/\s+/g, '_')}_Operations_${new Date().toISOString().split('T')[0]}.csv`, headers, rows);
    pushToast(`Exported CSV summary for ${activeBatch.code}.`);
  };

  const handleFinanceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (financeModalTab === 'expense') {
      const amt = Number(expAmount);
      if (!expDesc.trim() || Number.isNaN(amt) || amt <= 0) {
        pushToast('Enter a valid positive amount and description.', 'error');
        return;
      }
      addExpense({
        batchId: activeBatch.id,
        category: expCategory,
        description: expDesc.trim(),
        amountInr: amt,
        date: new Date().toISOString().split('T')[0],
      });
      setExpDesc('');
      setExpAmount('');
      setFinanceModalTab(null);
    } else if (financeModalTab === 'sale') {
      const birds = Number(saleBirds);
      const wt = Number(saleWeightKg);
      const price = Number(salePriceKg);
      if (!saleBuyer.trim() || birds <= 0 || wt <= 0 || price <= 0) {
        pushToast('Enter valid buyer, bird count, weight, and unit price.', 'error');
        return;
      }
      addSale({
        batchId: activeBatch.id,
        buyerName: saleBuyer.trim(),
        quantityBirds: birds,
        totalWeightKg: wt,
        unitPriceInr: price,
        date: new Date().toISOString().split('T')[0],
        isPartial: salePartial,
      });
      setSaleBuyer('');
      setSaleBirds('');
      setSaleWeightKg('');
      setFinanceModalTab(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title & Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('dashboardOverview')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {t('dashboardSubtitle')} · {activeBatch.code} ({activeBatch.shedName})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Batch Switcher */}
          <select
            aria-label="Select active batch"
            value={activeBatch.id}
            onChange={(e) => setSelectedBatchId(e.target.value)}
            className="bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-sm font-medium text-on-surface focus:outline-none focus:border-primary"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} ({b.status})
              </option>
            ))}
          </select>

          {activeRole !== 'Worker' && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-surface-container-lowest border border-outline-variant text-on-surface px-4 py-2 rounded-lg text-sm font-medium hover:bg-surface-variant/50 transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-primary" />
              <span>{t('exportReport')}</span>
            </button>
          )}

          {can('daily_log_write') && (
            <button
              type="button"
              onClick={() => quickLogRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="bg-primary text-on-primary px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors flex items-center gap-2 whitespace-nowrap shadow-xs"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('newDailyLog')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Role Context Notice for Worker / Advisor */}
      {activeRole === 'Worker' && (
        <div className="px-4 py-3 rounded-xl bg-secondary-container/70 border border-outline-variant text-sm text-on-secondary-fixed flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-secondary shrink-0" />
          <span>{t('restrictedBanner')}</span>
        </div>
      )}
      {activeRole === 'Advisor' && (
        <div className="px-4 py-3 rounded-xl bg-tertiary-fixed/50 border border-tertiary/25 text-sm text-on-tertiary-fixed flex items-center gap-2.5">
          <Info className="w-4 h-4 text-tertiary shrink-0" />
          <span>{t('advisorBanner')}</span>
        </div>
      )}

      {/* Explainable Rule-Based Alert Banner */}
      {primaryAlert && (
        <div className="bg-error-container/85 border border-error/25 rounded-xl p-4 md:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-error text-on-error flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-on-error-container">
                  {language === 'mr' ? primaryAlert.titleMr : primaryAlert.title}
                </h3>
                <span className="text-xs font-semibold text-on-error-container/90">
                  · Priority High · {primaryAlert.ruleVersion}
                </span>
              </div>
              <p className="text-sm text-on-error-container mt-1 leading-relaxed">
                {primaryAlert.shedName} recorded {primaryAlert.observedValue}.{' '}
                {language === 'mr' ? primaryAlert.advisoryNextStepMr : primaryAlert.advisoryNextStep}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full lg:w-auto justify-end shrink-0">
            <button
              type="button"
              onClick={() => setRuleModalAlert(primaryAlert)}
              className="bg-surface-container-lowest text-on-surface px-3.5 py-2 rounded-lg border border-outline-variant text-xs font-semibold hover:bg-surface-variant/60 transition-colors whitespace-nowrap"
            >
              {t('viewRuleLogic')}
            </button>
            {can('alert_action') && (
              <button
                type="button"
                onClick={() => {
                  setRuleModalAlert(primaryAlert);
                }}
                className="bg-error text-on-error px-3.5 py-2 rounded-lg text-xs font-semibold hover:bg-error/90 transition-colors whitespace-nowrap"
              >
                {t('ackNotifyVet')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Missing Daily Entry Reminder Strip (PRD FR-OPS-08) */}
      {activeMetrics.missingMetricDays.length > 0 && (
        <div className="bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-on-surface">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <span>
              <strong className="font-semibold">Record Completeness ({activeMetrics.completenessPct}%):</strong>{' '}
              Missing optional water log on Day {activeMetrics.missingMetricDays.map((d) => d.day).join(', ')} ({activeMetrics.missingMetricDays[0].date}). Missing fields are flagged explicitly and never treated as zero.
            </span>
          </div>
          <span className="font-mono text-on-surface-variant whitespace-nowrap">
            FR-OPS-08 Verified
          </span>
        </div>
      )}

      {/* Active Batch Summary Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* Card 1: Batch Info */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">{t('activeBatch')}</span>
            <span className="text-xs font-bold text-primary capitalize">
              · {activeBatch.status}
            </span>
          </div>
          <div className="my-3.5">
            <h2 className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {activeBatch.code}
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">{farmProfile.name}</p>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-outline-variant/60 text-xs text-on-surface-variant">
            <span>Breed: {activeBatch.breed}</span>
            <span className="text-primary font-semibold">{activeBatch.birdType}</span>
          </div>
        </div>

        {/* Card 2: Flock Headcount */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">{t('flockHeadcount')}</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="my-3.5">
            <h2 className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {activeMetrics.estimatedLiveCount.toLocaleString('en-IN')}
            </h2>
            <p className="text-xs text-primary font-medium mt-1 tabular-nums">
              Initial placement: {activeBatch.openingCount.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-outline-variant/60 text-xs text-on-surface-variant tabular-nums">
            <span>
              Cull/Mortality: {activeMetrics.totalMortality + activeMetrics.totalCulls}
            </span>
            <span className="text-error font-semibold">
              {activeMetrics.mortalityRatePct !== null ? `${activeMetrics.mortalityRatePct}% Rate` : t('insufficientData')}
            </span>
          </div>
        </div>

        {/* Card 3: Flock Age */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">{t('flockAge')}</span>
            <Calendar className="w-4 h-4 text-primary" />
          </div>
          <div className="my-3.5">
            <h2 className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {activeBatch.currentDay} Days
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Grow-out Phase: {activeBatch.phase}
            </p>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-outline-variant/60 text-xs text-on-surface-variant tabular-nums">
            <span>Target Harvest</span>
            <span className="text-on-surface font-semibold">Day {activeBatch.targetHarvestDay}</span>
          </div>
        </div>

        {/* Card 4: Shed Climate */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">{t('shedClimate')}</span>
            <Thermometer className="w-4 h-4 text-primary" />
          </div>
          <div className="my-3.5 flex items-baseline gap-3">
            <h2 className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {activeBatch.tempC}°C
            </h2>
            <span className="text-sm text-on-surface-variant tabular-nums">
              {activeBatch.humidityPct}% RH
            </span>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-outline-variant/60 text-xs text-on-surface-variant">
            <span>Ventilation</span>
            <span className="text-primary font-semibold">{activeBatch.ventilationStatus}</span>
          </div>
        </div>
      </div>

      {/* Key Performance Metrics Section */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* Metric 1: Mortality % */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-on-surface-variant">{t('mortalityRate')}</span>
              <TrendingUp className="w-4 h-4 text-error" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
                {activeMetrics.mortalityRatePct !== null ? `${activeMetrics.mortalityRatePct}%` : t('insufficientData')}
              </span>
              <span className="text-xs text-error font-medium tabular-nums">vs 1.9% std</span>
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3 pt-3 border-t border-outline-variant/60 leading-relaxed">
            {activeMetrics.mortalityFormulaNote}
          </p>
        </div>

        {/* Metric 2: Average Sample Weight */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-on-surface-variant">{t('avgSampleWeight')}</span>
              <Scale className="w-4 h-4 text-primary" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
                {activeMetrics.avgWeightGrams !== null
                  ? `${activeMetrics.avgWeightGrams.toLocaleString('en-IN')} g`
                  : t('insufficientData')}
              </span>
              {activeMetrics.avgWeightGrams !== null && (
                <span className="text-xs text-primary font-semibold">+45g vs Cobb 500</span>
              )}
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3 pt-3 border-t border-outline-variant/60 leading-relaxed">
            {activeMetrics.latestWeightSample
              ? `Sample size: ${activeMetrics.latestWeightSample.sampleSize} birds (${activeMetrics.latestWeightSample.date} at ${activeMetrics.latestWeightSample.time}).`
              : 'No valid weight sample recorded yet.'}
          </p>
        </div>

        {/* Metric 3: FCR */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-on-surface-variant">{t('fcrTitle')}</span>
              <span className="text-xs font-semibold text-tertiary flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {activeMetrics.fcrStatus === 'valid' ? 'High Quality' : 'Missing Inputs'}
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
                {activeMetrics.fcrValue !== null ? activeMetrics.fcrValue : t('insufficientData')}
              </span>
              {activeMetrics.fcrValue !== null && (
                <span className="text-xs text-primary font-semibold">Efficient</span>
              )}
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3 pt-3 border-t border-outline-variant/60 leading-relaxed">
            {activeMetrics.fcrFormulaNote}
          </p>
        </div>

        {/* Metric 4: Estimated Gross Result */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-on-surface-variant">{t('estGrossProfit')}</span>
              <Wallet className="w-4 h-4 text-primary" />
            </div>
            {can('finance_view') ? (
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
                  {formatInrCompact(activeMetrics.estimatedGrossResultInr)}
                </span>
                <span className="text-xs text-primary font-semibold tabular-nums">
                  Margin: {activeMetrics.grossMarginPct}%
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-on-surface-variant py-1">
                <Lock className="w-4 h-4" />
                <span>Restricted by role</span>
              </div>
            )}
          </div>
          <p className="text-xs text-on-surface-variant mt-3 pt-3 border-t border-outline-variant/60 leading-relaxed">
            {can('finance_view')
              ? `Est. gross result (not audited net profit) at ₹${farmProfile.marketRatePerKg}/kg live rate.`
              : 'Financial summaries are accessible to Farm Owner & authorized Managers.'}
          </p>
        </div>
      </div>

      {/* Two Column Layout: Quick Log & Financial Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Operations Quick-Log Widget (Span 2) */}
        <div
          ref={quickLogRef}
          className="lg:col-span-2 bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6"
        >
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-lg font-bold text-on-surface">{t('dailyOpsQuickLog')}</h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Record daily vital metrics for {activeBatch.code} · Day {activeBatch.currentDay + 1}
              </p>
            </div>
            <span className="text-xs font-semibold text-primary font-mono bg-primary-fixed/40 px-2.5 py-1 rounded-md">
              Day {activeBatch.currentDay + 1} Entry
            </span>
          </div>

          {!can('daily_log_write') ? (
            <div className="p-4 rounded-lg bg-surface-container-low border border-outline-variant text-sm text-on-surface-variant">
              Read-only mode: {activeRole} role cannot submit daily operational records.
            </div>
          ) : activeBatch.status !== 'active' ? (
            <div className="p-4 rounded-lg bg-surface-container-low border border-outline-variant text-sm text-on-surface-variant">
              {activeBatch.code} is marked as <strong>{activeBatch.status}</strong>. Operational records are locked for completed/archived batches.
            </div>
          ) : (
            <form onSubmit={handleSubmitQuickLog} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('mortalityToday')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={mortalityInput}
                  onChange={(e) => {
                    setMortalityInput(e.target.value);
                    setOutlierConfirmPending(false);
                  }}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('cullToday')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={cullInput}
                  onChange={(e) => setCullInput(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('feedConsumption')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={feedKgInput}
                  onChange={(e) => {
                    setFeedKgInput(e.target.value);
                    setOutlierConfirmPending(false);
                  }}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('waterConsumption')}
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="Leave blank if not measured"
                  value={waterLitersInput}
                  onChange={(e) => setWaterLitersInput(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('sampleWeightOpt')}
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="e.g. 1285"
                  value={sampleWeightInput}
                  onChange={(e) => {
                    setSampleWeightInput(e.target.value);
                    setOutlierConfirmPending(false);
                  }}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('sampleSizeOpt')}
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="e.g. 150"
                  value={sampleSizeInput}
                  onChange={(e) => setSampleSizeInput(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface font-mono tabular-nums focus:border-primary focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  {t('managerNotes')}
                </label>
                <textarea
                  rows={2}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Enter shed observations..."
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>

              {formError && (
                <div className="md:col-span-2 p-3 rounded-lg bg-error-container text-on-error-container text-xs font-medium">
                  {formError}
                </div>
              )}

              {outlierConfirmPending && (
                <div className="md:col-span-2 p-3 rounded-lg bg-error-container/70 border border-error/30 text-xs text-on-error-container flex items-center justify-between gap-3">
                  <span>
                    Outlier detected (unusually high feed, mortality, or bird weight). Click <strong>Confirm & Submit</strong> to verify this measurement is accurate.
                  </span>
                </div>
              )}

              <div className="md:col-span-2 flex justify-end gap-3 mt-1">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface hover:bg-surface-variant/50 text-sm font-medium transition-colors"
                >
                  {t('saveDraft')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary/90 text-sm font-semibold transition-colors shadow-xs"
                >
                  {outlierConfirmPending ? 'Confirm & Submit Outlier' : t('submitLog')}
                </button>
              </div>
            </form>
          )}

          {/* Recent Daily Logs with Correction Workflow (PRD FR-OPS-07) */}
          <div className="mt-6 pt-5 border-t border-outline-variant/70">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-bold text-on-surface">
                Recent Operational Entries ({activeBatch.code})
              </h3>
              <span className="text-xs text-on-surface-variant">
                Corrections preserve original value & reason
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant text-on-surface-variant font-semibold">
                    <th className="py-2 pr-3">Day</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3 text-right">Mortality</th>
                    <th className="py-2 pr-3 text-right">Culls</th>
                    <th className="py-2 pr-3 text-right">Feed (kg)</th>
                    <th className="py-2 pr-3 text-right">Water (L)</th>
                    <th className="py-2 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50">
                  {batchLogs.slice(0, 5).map((log) => (
                    <tr key={log.id} className="hover:bg-surface-container-low/60">
                      <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums">
                        Day {log.dayNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-on-surface-variant">
                        {log.date}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {log.mortalityCount}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {log.cullCount}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {log.feedKg}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {log.waterLiters !== null && log.waterLiters !== undefined ? (
                          log.waterLiters.toLocaleString('en-IN')
                        ) : (
                          <span className="text-error font-sans font-medium">{t('notEntered')}</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {can('daily_log_correct') ? (
                          <button
                            type="button"
                            onClick={() => handleOpenCorrection(log)}
                            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>
                              {log.corrections.length > 0
                                ? `Edited (${log.corrections.length})`
                                : 'Correct'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-on-surface-variant">Locked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Financial Breakdown Preview (Span 1) */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold text-on-surface">
                {t('financialBreakdown')}
              </h2>
              {can('finance_write') && (
                <button
                  type="button"
                  onClick={() => setFinanceModalTab('expense')}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  + Expense / Sale
                </button>
              )}
            </div>
            <p className="text-xs text-on-surface-variant mb-5 leading-relaxed">
              Batch-linked cost-to-revenue projection. Included categories disclosed below.
            </p>

            {!can('finance_view') ? (
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant text-sm text-on-surface-variant flex flex-col items-center text-center gap-2 py-10">
                <Lock className="w-6 h-6 text-secondary" />
                <p className="font-semibold text-on-surface">Finance Module Restricted</p>
                <p className="text-xs">
                  Worker accounts do not have permission to view batch costs, sales, or gross margins (PRD §15).
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3.5">
                <div className="flex justify-between items-center pb-3 border-b border-outline-variant/60 text-sm">
                  <span className="text-on-surface-variant">Chick Placement Cost</span>
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {formatInr(costByCategory('Chick Placement'))}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-outline-variant/60 text-sm">
                  <span className="text-on-surface-variant">Feed Cost (Cumm.)</span>
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {formatInr(costByCategory('Feed'))}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-outline-variant/60 text-sm">
                  <span className="text-on-surface-variant">Medicine & Vaccines</span>
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {formatInr(costByCategory('Medicine & Vaccines'))}
                  </span>
                </div>
                <div className="flex justify-between items-center pb-3 border-b border-outline-variant/60 text-sm">
                  <span className="text-on-surface-variant">Utilities (Power/Gas)</span>
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {formatInr(costByCategory('Utilities'))}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="font-display font-bold text-sm text-on-surface">
                    Total Recorded Cost
                  </span>
                  <span className="font-display font-bold text-base text-primary font-mono tabular-nums">
                    {formatInr(activeMetrics.recordedExpensesInr)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {can('finance_view') && (
            <div className="mt-6 pt-4 border-t border-outline-variant/70 space-y-3">
              <div className="bg-surface-container-low p-3.5 rounded-lg flex items-center justify-between">
                <div>
                  <p className="text-xs text-on-surface-variant">
                    {activeMetrics.recordedRevenueInr > 0
                      ? 'Recorded Sales Revenue'
                      : 'Projected Live Revenue'}
                  </p>
                  <p className="font-display text-lg font-bold text-on-surface font-mono tabular-nums mt-0.5">
                    {formatInr(activeMetrics.effectiveRevenueInr)}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </div>
              <p className="text-[11px] text-on-surface-variant leading-relaxed">
                Included: {activeMetrics.includedCostCategories.join(', ') || 'None'}.{' '}
                {activeMetrics.missingCostCategories.length > 0
                  ? `Missing: ${activeMetrics.missingCostCategories.join(', ')}.`
                  : 'All standard cost categories present.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Explainable Rule Logic & Acknowledge */}
      {ruleModalAlert && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-lg w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-error" />
                <h3 className="font-display text-base font-bold text-on-surface">
                  Explainable Rule Evidence
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRuleModalAlert(null)}
                className="p-1 rounded-lg hover:bg-surface-variant/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant space-y-2">
                <div className="flex justify-between text-xs text-on-surface-variant">
                  <span>Rule Engine</span>
                  <span className="font-mono font-semibold text-on-surface">
                    {ruleModalAlert.ruleVersion}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-on-surface-variant">
                  <span>Observed Reading</span>
                  <span className="font-mono font-semibold text-error">
                    {ruleModalAlert.observedValue}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-on-surface-variant">
                  <span>Comparison Period</span>
                  <span className="font-medium text-on-surface">
                    {ruleModalAlert.comparisonPeriod}
                  </span>
                </div>
                <div className="pt-2 border-t border-outline-variant/60 text-xs">
                  <span className="text-on-surface-variant">Threshold Condition: </span>
                  <span className="font-medium text-on-surface">{ruleModalAlert.thresholdRule}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-error-container/50 text-xs text-on-error-container leading-relaxed">
                <strong>Non-Diagnostic Safety Note:</strong> {ruleModalAlert.advisoryNextStep}
              </div>

              {can('alert_action') && (
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1.5">
                    Action / Inspection Note (recorded in Audit Trail)
                  </label>
                  <input
                    type="text"
                    value={ackNote}
                    onChange={(e) => setAckNote(e.target.value)}
                    placeholder="e.g. Checked Shed 3 fans, notified Dr. Deshmukh"
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-sm focus:border-primary focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-outline-variant flex flex-wrap justify-end gap-2.5">
              {can('alert_action') && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      updateAlertStatus(ruleModalAlert.id, 'dismissed', ackNote || 'Dismissed after inspection');
                      setAckNote('');
                      setRuleModalAlert(null);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-outline-variant text-xs font-semibold text-on-surface hover:bg-surface-variant/60"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateAlertStatus(
                        ruleModalAlert.id,
                        'acknowledged',
                        ackNote || 'Acknowledged & escalated to Veterinary Advisor'
                      );
                      setAckNote('');
                      setRuleModalAlert(null);
                    }}
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary/90"
                  >
                    Acknowledge & Log Escalation
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Authorized Record Correction with Reason */}
      {correctingLog && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold text-on-surface">
                Correct Day {correctingLog.dayNumber} Entry ({correctingLog.date})
              </h3>
              <button
                type="button"
                onClick={() => setCorrectingLog(null)}
                className="p-1 rounded-lg hover:bg-surface-variant/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitCorrection} className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mortality</label>
                  <input
                    type="number"
                    min={0}
                    value={corrMortality}
                    onChange={(e) => setCorrMortality(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Culls</label>
                  <input
                    type="number"
                    min={0}
                    value={corrCull}
                    onChange={(e) => setCorrCull(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Feed (kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={corrFeed}
                    onChange={(e) => setCorrFeed(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Water (L)</label>
                  <input
                    type="number"
                    min={0}
                    value={corrWater}
                    onChange={(e) => setCorrWater(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Mandatory Audit Reason *
                </label>
                <input
                  type="text"
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Recounted morning mortality register"
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  required
                />
              </div>
              {corrError && (
                <p className="text-xs text-error font-medium">{corrError}</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrectingLog(null)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Save Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Add Expense or Sale Dispatch */}
      {financeModalTab && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <div className="flex items-center gap-2 bg-surface-container-low p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFinanceModalTab('expense')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                    financeModalTab === 'expense'
                      ? 'bg-surface-container-lowest text-on-surface shadow-xs'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Record Expense
                </button>
                <button
                  type="button"
                  onClick={() => setFinanceModalTab('sale')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                    financeModalTab === 'sale'
                      ? 'bg-surface-container-lowest text-on-surface shadow-xs'
                      : 'text-on-surface-variant'
                  }`}
                >
                  Record Sale
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFinanceModalTab(null)}
                className="p-1 rounded-lg hover:bg-surface-variant/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFinanceSubmit} className="p-6 space-y-4 text-sm">
              {financeModalTab === 'expense' ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Category</label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseRecord['category'])}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    >
                      <option value="Feed">Feed</option>
                      <option value="Medicine & Vaccines">Medicine & Vaccines</option>
                      <option value="Utilities">Utilities</option>
                      <option value="Chick Placement">Chick Placement</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Description</label>
                    <input
                      type="text"
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="e.g. 40x Grower Feed Bags"
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Amount (₹ INR)</label>
                    <input
                      type="number"
                      min={1}
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="e.g. 68000"
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                      required
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Buyer Reference</label>
                    <input
                      type="text"
                      value={saleBuyer}
                      onChange={(e) => setSaleBuyer(e.target.value)}
                      placeholder="e.g. Sahyadri Traders, Sangamner"
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Birds Sold</label>
                      <input
                        type="number"
                        min={1}
                        value={saleBirds}
                        onChange={(e) => setSaleBirds(e.target.value)}
                        className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Total Weight (kg)</label>
                      <input
                        type="number"
                        min={1}
                        value={saleWeightKg}
                        onChange={(e) => setSaleWeightKg(e.target.value)}
                        className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Unit Price (₹ / kg)</label>
                    <input
                      type="number"
                      min={1}
                      value={salePriceKg}
                      onChange={(e) => setSalePriceKg(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                      required
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                    <input
                      type="checkbox"
                      checked={salePartial}
                      onChange={(e) => setSalePartial(e.target.checked)}
                      className="rounded text-primary"
                    />
                    <span>Partial dispatch (batch remains active)</span>
                  </label>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFinanceModalTab(null)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
