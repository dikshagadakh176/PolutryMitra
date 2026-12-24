import React, { useState } from 'react';
import {
  Archive,
  BarChart2,
  CheckCircle2,
  Layers,
  Plus,
  TrendingUp,
  Warehouse,
  X,
} from 'lucide-react';
import { useFarm } from '../../context/FarmContext';
import { computeBatchMetrics } from '../../utils/calculations';

type ComparisonFilter = 'batch-402' | 'batch-401' | 'cobb-std';

export const FlockAnalyticsView: React.FC = () => {
  const {
    t,
    can,
    sheds,
    batches,
    activeBatch,
    dailyLogs,
    weightSamples,
    expenses,
    sales,
    farmProfile,
    createBatch,
    createShed,
    transitionBatchStatus,
    pushToast,
  } = useFarm();

  const [filter, setFilter] = useState<ComparisonFilter>('batch-402');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);

  // Batch / Shed Modal state
  const [modalMode, setModalMode] = useState<'batch' | 'shed' | 'lifecycle' | null>(null);
  const [newBatchCode, setNewBatchCode] = useState('Batch #403');
  const [newBatchShedId, setNewBatchShedId] = useState(sheds[0]?.id || '');
  const [newBatchBirdType, setNewBatchBirdType] = useState<'Broiler' | 'Layer'>('Broiler');
  const [newBatchBreed, setNewBatchBreed] = useState('Cobb 500');
  const [newBatchDate, setNewBatchDate] = useState(new Date().toISOString().split('T')[0]);
  const [newBatchCount, setNewBatchCount] = useState('4500');

  const [newShedName, setNewShedName] = useState('');
  const [newShedCap, setNewShedCap] = useState('12000');

  const [closingCount, setClosingCount] = useState('');
  const [closingException, setClosingException] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const displayedBatch =
    filter === 'batch-401'
      ? batches.find((b) => b.id === 'batch-401') || activeBatch
      : activeBatch;

  const metrics = computeBatchMetrics(
    displayedBatch,
    dailyLogs,
    weightSamples,
    expenses,
    sales,
    farmProfile.marketRatePerKg
  );

  const batchLogs = dailyLogs
    .filter((l) => l.batchId === displayedBatch.id)
    .sort((a, b) => a.dayNumber - b.dayNumber);

  // Growth curve points (Day 7, 14, 21, 28/24)
  const growthPoints = [
    { day: 'Day 7', actual: 185, target: 175 },
    { day: 'Day 14', actual: 495, target: 465 },
    { day: 'Day 21', actual: 985, target: 925 },
    {
      day: `Day ${displayedBatch.currentDay}`,
      actual: metrics.avgWeightGrams ?? 1240,
      target: filter === 'batch-401' ? 2550 : 1195,
    },
  ];

  // Last 7 days feed bars (kg per 1,000 birds)
  const last7Logs = batchLogs.slice(-7);
  const feedBars =
    last7Logs.length > 0
      ? last7Logs.map((l) => ({
          label: `D${l.dayNumber}`,
          kgPer1k: Math.round((l.feedKg / Math.max(1, metrics.estimatedLiveCount)) * 1000),
          totalKg: l.feedKg,
        }))
      : [
          { label: 'D1', kgPer1k: 45, totalKg: 210 },
          { label: 'D2', kgPer1k: 52, totalKg: 240 },
        ];

  const maxFeedBar = Math.max(...feedBars.map((b) => b.kgPer1k), 1);

  const handleCreateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const countNum = Number(newBatchCount);
    const res = createBatch({
      code: newBatchCode,
      shedId: newBatchShedId,
      birdType: newBatchBirdType,
      breed: newBatchBreed,
      placementDate: newBatchDate,
      openingCount: countNum,
      targetHarvestDay: 42,
    });
    if (!res.ok) {
      setModalError(res.error || 'Could not create batch.');
      return;
    }
    setModalMode(null);
  };

  const handleCreateShed = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const res = createShed(newShedName, Number(newShedCap));
    if (!res.ok) {
      setModalError(res.error || 'Could not create shed.');
      return;
    }
    setNewShedName('');
    setModalMode(null);
  };

  const handleCompleteBatch = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    const res = transitionBatchStatus(
      displayedBatch.id,
      'completed',
      closingCount.trim() === '' ? undefined : Number(closingCount),
      closingException
    );
    if (!res.ok) {
      setModalError(res.error || 'Transition failed.');
      return;
    }
    setModalMode(null);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Batch Comparison Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('flockPerfTitle')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{t('flockPerfSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant">
            <button
              type="button"
              onClick={() => setFilter('batch-402')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === 'batch-402'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface hover:bg-surface-variant/60'
              }`}
            >
              {activeBatch.code} (Current)
            </button>
            <button
              type="button"
              onClick={() => setFilter('batch-401')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === 'batch-401'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface hover:bg-surface-variant/60'
              }`}
            >
              Batch #401 (Archived)
            </button>
            <button
              type="button"
              onClick={() => setFilter('cobb-std')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === 'cobb-std'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface hover:bg-surface-variant/60'
              }`}
            >
              Cobb 500 Std Overlay
            </button>
          </div>

          {can('batch_manage') && (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setModalMode('batch');
              }}
              className="px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary/90 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>New Batch</span>
            </button>
          )}
        </div>
      </div>

      {/* Data Quality & Comparison Basis Disclosure Banner (PRD FR-MET-05) */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-sm font-bold text-on-surface">
              Record Completeness: {metrics.completenessPct}% · {displayedBatch.birdType} ({displayedBatch.breed})
            </h3>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Comparison basis: {displayedBatch.code} (Day {displayedBatch.currentDay}, Opening count {displayedBatch.openingCount.toLocaleString('en-IN')}) vs Cobb 500 age-matched target.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {can('batch_manage') && (
            <>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setModalMode('shed');
                }}
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-semibold hover:bg-surface-variant/60 flex items-center gap-1"
              >
                <Warehouse className="w-3.5 h-3.5 text-primary" />
                <span>Add Shed ({sheds.length})</span>
              </button>
              {displayedBatch.status === 'active' && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setModalMode('lifecycle');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-semibold hover:bg-surface-variant/60 flex items-center gap-1"
                >
                  <Archive className="w-3.5 h-3.5 text-secondary" />
                  <span>Close Batch</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Primary Bento Grid: Growth Curve + FCR Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Growth Curve Card */}
        <div className="lg:col-span-2 bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6 flex flex-col justify-between">
          <div className="flex flex-wrap justify-between items-start gap-2 mb-4">
            <div>
              <h3 className="font-display text-lg font-bold text-on-surface">
                Growth Curve vs. Cobb 500 Standard
              </h3>
              <p className="text-xs text-on-surface-variant">
                Average sampled weight (grams) across {displayedBatch.currentDay} days · {displayedBatch.code}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-primary text-xs font-semibold bg-primary-fixed/40 px-2.5 py-1 rounded-md">
              <TrendingUp className="w-3.5 h-3.5" />
              +4.2% vs Target
            </span>
          </div>

          <div className="h-64 w-full bg-surface-container-low rounded-xl p-4 flex flex-col justify-end relative">
            <div className="absolute inset-x-4 top-4 bottom-10 flex flex-col justify-between pointer-events-none opacity-25">
              <div className="border-b border-outline w-full" />
              <div className="border-b border-outline w-full" />
              <div className="border-b border-outline w-full" />
              <div className="border-b border-outline w-full" />
            </div>

            <svg className="w-full h-44 overflow-visible relative z-10" viewBox="0 0 500 180">
              {/* Target dashed line */}
              <path
                d="M 20 162 Q 170 128 310 76 T 480 22"
                fill="none"
                stroke="#6c7a71"
                strokeDasharray="5 4"
                strokeWidth="2"
              />
              {/* Actual growth spline */}
              <path
                d="M 20 160 Q 170 120 310 66 T 480 12"
                fill="none"
                stroke="#006c49"
                strokeWidth="3"
              />
              {growthPoints.map((pt, idx) => {
                const cx = 20 + idx * 153;
                const cy = [160, 126, 72, 14][idx];
                return (
                  <g
                    key={pt.day}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPointIdx(idx)}
                    onMouseLeave={() => setHoveredPointIdx(null)}
                  >
                    <circle cx={cx} cy={cy} r={hoveredPointIdx === idx ? 7 : 5} fill="#10b981" stroke="#ffffff" strokeWidth="2" />
                    {hoveredPointIdx === idx && (
                      <g transform={`translate(${Math.min(390, Math.max(10, cx - 50))}, ${Math.max(0, cy - 36)})`}>
                        <rect width="120" height="28" rx="6" fill="#0b1c30" />
                        <text x="60" y="18" textAnchor="middle" fill="#ffffff" fontSize="11" fontFamily="JetBrains Mono">
                          {pt.actual}g (Std {pt.target}g)
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>

            <div className="flex justify-between text-xs text-on-surface-variant font-mono pt-2 border-t border-outline-variant/70">
              {growthPoints.map((pt) => (
                <span key={pt.day}>{pt.day}</span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-6 mt-3 text-xs text-on-surface-variant">
            <span className="flex items-center gap-2">
              <span className="w-4 h-0.5 bg-primary inline-block" /> Actual Sampled Weight
            </span>
            <span className="flex items-center gap-2">
              <span className="w-4 h-0.5 border-b-2 border-dashed border-outline inline-block" /> Cobb 500 Standard
            </span>
          </div>
        </div>

        {/* FCR Metric Card */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-display text-sm font-bold text-on-surface">
                Feed Conversion Ratio (FCR)
              </h3>
              <BarChart2 className="w-4 h-4 text-primary" />
            </div>
            <p className="text-xs text-on-surface-variant mb-4">
              Lower ratio indicates superior feed efficiency
            </p>
            <div className="font-display text-4xl font-bold text-primary font-mono tabular-nums mb-1">
              {metrics.fcrValue !== null ? metrics.fcrValue : t('insufficientData')}
            </div>
            <p className="text-xs text-on-surface-variant mb-6">
              Target benchmark: <span className="text-on-surface font-semibold font-mono">1.45</span>
            </p>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-on-surface-variant">Starter Phase (D1–14)</span>
                  <span className="font-semibold font-mono tabular-nums">1.22 FCR</span>
                </div>
                <div className="w-full bg-surface-container-low h-2 rounded-full overflow-hidden">
                  <div className="bg-primary h-full rounded-full" style={{ width: '85%' }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-on-surface-variant">Grower Phase (D15–28)</span>
                  <span className="font-semibold font-mono tabular-nums">
                    {metrics.fcrValue ?? 'N/A'} FCR
                  </span>
                </div>
                <div className="w-full bg-surface-container-low h-2 rounded-full overflow-hidden">
                  <div className="bg-primary-container h-full rounded-full" style={{ width: '74%' }} />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-outline-variant/60 mt-5 text-xs text-on-surface-variant leading-relaxed">
            {metrics.fcrFormulaNote}
          </div>
        </div>
      </div>

      {/* Secondary Grid: Mortality & Feed Trends */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Mortality Rate vs Benchmark */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="font-display text-base font-bold text-on-surface">
                Mortality Rate vs Benchmark
              </h3>
              <p className="text-xs text-on-surface-variant">
                Cumulative loss percentage across batch weeks
              </p>
            </div>
            <span className="text-xs font-mono font-semibold bg-surface-container-low px-2.5 py-1 rounded-md text-on-surface">
              Total: {metrics.mortalityRatePct !== null ? `${metrics.mortalityRatePct}%` : 'N/A'}
            </span>
          </div>

          <div className="h-44 bg-surface-container-low rounded-xl p-4 flex flex-col justify-end relative mb-4">
            <svg className="w-full h-28" preserveAspectRatio="none" viewBox="0 0 400 120">
              <path
                d="M 0 100 Q 133 82 266 56 T 400 30"
                fill="none"
                stroke="#ba1a1a"
                strokeDasharray="4 3"
                strokeWidth="2"
              />
              <path
                d="M 0 108 Q 133 95 266 72 T 400 50"
                fill="none"
                stroke="#10b981"
                strokeWidth="3"
              />
            </svg>
            <div className="flex justify-between text-xs font-mono text-on-surface-variant pt-2 border-t border-outline-variant/70">
              <span>Week 1</span>
              <span>Week 2</span>
              <span>Week 3</span>
              <span>Week 4</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs bg-surface-container-low p-3 rounded-lg">
            <span className="text-on-surface-variant">Rule Insight (Non-Diagnostic):</span>
            <span className="text-on-surface font-semibold">
              Tracking within expected grower baseline
            </span>
          </div>
        </div>

        {/* Feed Consumption Trends */}
        <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="font-display text-base font-bold text-on-surface">
                Feed Consumption Trends
              </h3>
              <p className="text-xs text-on-surface-variant">
                Trailing 7 recorded days intake per 1,000 birds (kg)
              </p>
            </div>
            <span className="text-xs font-mono font-semibold bg-surface-container-low px-2.5 py-1 rounded-md text-on-surface tabular-nums">
              Total: {(metrics.totalFeedKg / 1000).toFixed(2)} Tons
            </span>
          </div>

          <div className="h-44 bg-surface-container-low rounded-xl p-4 flex items-end justify-between gap-2 mb-4 relative">
            {feedBars.map((bar, idx) => {
              const heightPct = Math.max(18, Math.round((bar.kgPer1k / maxFeedBar) * 100));
              return (
                <div
                  key={bar.label}
                  onMouseEnter={() => setHoveredBarIdx(idx)}
                  onMouseLeave={() => setHoveredBarIdx(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full relative"
                >
                  {hoveredBarIdx === idx && (
                    <div className="absolute -top-2 bg-on-surface text-surface text-[10px] font-mono px-2 py-0.5 rounded whitespace-nowrap z-20">
                      {bar.totalKg} kg ({bar.kgPer1k} kg/1k)
                    </div>
                  )}
                  <div
                    className="w-full bg-primary/80 hover:bg-primary transition-colors rounded-t-md"
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="text-[10px] font-mono text-on-surface-variant mt-1.5">
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs bg-surface-container-low p-3 rounded-lg">
            <span className="text-on-surface-variant">Silo Telemetry:</span>
            <span className="text-on-surface font-semibold">
              Silo A (85% remaining) · Silo B (14% Low)
            </span>
          </div>
        </div>
      </div>

      {/* Batch & Shed Directory */}
      <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-primary" />
            <h3 className="font-display text-base font-bold text-on-surface">
              Farm Batches & Shed Allocation
            </h3>
          </div>
          <span className="text-xs text-on-surface-variant">
            {batches.length} batches across {sheds.length} sheds
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-outline-variant text-on-surface-variant font-semibold">
                <th className="py-2.5 pr-4">Batch</th>
                <th className="py-2.5 pr-4">Shed</th>
                <th className="py-2.5 pr-4">Type / Breed</th>
                <th className="py-2.5 pr-4">Placement Date</th>
                <th className="py-2.5 pr-4 text-right">Opening Count</th>
                <th className="py-2.5 pr-4">Age</th>
                <th className="py-2.5">Lifecycle State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/50">
              {batches.map((b) => (
                <tr key={b.id} className="hover:bg-surface-container-low/50">
                  <td className="py-3 pr-4 font-display font-bold text-on-surface">{b.code}</td>
                  <td className="py-3 pr-4">{b.shedName}</td>
                  <td className="py-3 pr-4">
                    {b.birdType} · {b.breed}
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">{b.placementDate}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums">
                    {b.openingCount.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">Day {b.currentDay}</td>
                  <td className="py-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold capitalize ${
                          b.status === 'active'
                            ? 'bg-primary-fixed text-on-primary-fixed'
                            : 'bg-surface-variant text-on-surface-variant'
                        }`}
                      >
                        {b.status}
                      </span>
                      {b.status === 'completed' && can('batch_manage') && (
                        <button
                          type="button"
                          onClick={() => {
                            transitionBatchStatus(b.id, 'archived');
                            pushToast(`${b.code} archived (read-only history preserved).`);
                          }}
                          className="text-primary hover:underline font-medium"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Create Batch / Create Shed / Close Batch */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold text-on-surface">
                {modalMode === 'batch'
                  ? 'Create New Flock Batch'
                  : modalMode === 'shed'
                  ? 'Add Farm Shed'
                  : `Complete ${displayedBatch.code}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="p-1 rounded-lg hover:bg-surface-variant/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalMode === 'batch' && (
              <form onSubmit={handleCreateBatch} className="p-6 space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Batch Code</label>
                    <input
                      type="text"
                      value={newBatchCode}
                      onChange={(e) => setNewBatchCode(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Assigned Shed</label>
                    <select
                      value={newBatchShedId}
                      onChange={(e) => setNewBatchShedId(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    >
                      {sheds.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Bird Type</label>
                    <select
                      value={newBatchBirdType}
                      onChange={(e) => setNewBatchBirdType(e.target.value as 'Broiler' | 'Layer')}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    >
                      <option value="Broiler">Broiler</option>
                      <option value="Layer">Layer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Breed</label>
                    <input
                      type="text"
                      value={newBatchBreed}
                      onChange={(e) => setNewBatchBreed(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Placement Date</label>
                    <input
                      type="date"
                      value={newBatchDate}
                      onChange={(e) => setNewBatchDate(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Opening Bird Count</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={newBatchCount}
                      onChange={(e) => setNewBatchCount(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                      required
                    />
                  </div>
                </div>
                {modalError && <p className="text-xs text-error font-medium">{modalError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                  >
                    Create Batch
                  </button>
                </div>
              </form>
            )}

            {modalMode === 'shed' && (
              <form onSubmit={handleCreateShed} className="p-6 space-y-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold mb-1">Unique Shed Name / Code</label>
                  <input
                    type="text"
                    value={newShedName}
                    onChange={(e) => setNewShedName(e.target.value)}
                    placeholder="e.g. House #5"
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Capacity (Birds)</label>
                  <input
                    type="number"
                    min={100}
                    value={newShedCap}
                    onChange={(e) => setNewShedCap(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                    required
                  />
                </div>
                {modalError && <p className="text-xs text-error font-medium">{modalError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                  >
                    Save Shed
                  </button>
                </div>
              </form>
            )}

            {modalMode === 'lifecycle' && (
              <form onSubmit={handleCompleteBatch} className="p-6 space-y-4 text-sm">
                <p className="text-xs text-on-surface-variant">
                  PRD FR-BATCH-02: Completing a batch requires a verified closing bird count or a documented exception note.
                </p>
                <div>
                  <label className="block text-xs font-semibold mb-1">Closing Bird Count</label>
                  <input
                    type="number"
                    min={0}
                    value={closingCount}
                    onChange={(e) => setClosingCount(e.target.value)}
                    placeholder={`Estimated live: ${metrics.estimatedLiveCount}`}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Exception / Close-out Reason (required if count omitted)
                  </label>
                  <input
                    type="text"
                    value={closingException}
                    onChange={(e) => setClosingException(e.target.value)}
                    placeholder="e.g. Final dispatch weighbridge verified"
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  />
                </div>
                {modalError && <p className="text-xs text-error font-medium">{modalError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                  >
                    Mark Batch Completed
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
