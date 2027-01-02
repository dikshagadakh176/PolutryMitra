import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ClipboardList,
  Layers,
  Loader2,
  Lock,
  PlayCircle,
  Plus,
  Search,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useFarm } from '../../context/FarmContext';
import { ApiError, apiRequest } from '../../lib/api';
import type { BatchCountsDto, BatchDto, BatchStatus, BirdType } from '../../types/batch';
import type { ShedDto } from '../../types/tenant';

const STATUS_BADGE: Record<BatchStatus, string> = {
  planned: 'bg-secondary-container text-on-secondary-container',
  active: 'bg-tertiary-fixed text-on-tertiary-fixed',
  completed: 'bg-primary-fixed/60 text-on-primary-fixed-variant',
  archived: 'bg-surface-variant text-on-surface-variant',
};

const COMPLETENESS_BADGE: Record<BatchDto['completeness']['dataStatus'], { label: string; className: string }> = {
  complete: { label: 'Logs Complete', className: 'bg-tertiary-fixed text-on-tertiary-fixed' },
  partial: { label: 'Partial Logs', className: 'bg-secondary-container text-on-secondary-container' },
  no_data: { label: 'No Daily Logs Yet', className: 'bg-error-container/70 text-on-error-container' },
  not_started: { label: 'Not Started', className: 'bg-surface-variant text-on-surface-variant' },
};

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `batch-${crypto.randomUUID()}`;
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const BatchesView: React.FC = () => {
  const { t, pushToast } = useFarm();
  const { activeTenantId, hasPermission } = useAuth();

  const canWrite = hasPermission('batch:write');
  const canTransition = hasPermission('batch:transition');
  const canArchive = hasPermission('batch:archive');

  const [batches, setBatches] = useState<BatchDto[]>([]);
  const [counts, setCounts] = useState<BatchCountsDto>({
    total: 0,
    planned: 0,
    active: 0,
    completed: 0,
    archived: 0,
  });
  const [sheds, setSheds] = useState<ShedDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<BatchStatus | 'all'>('all');
  const [birdTypeFilter, setBirdTypeFilter] = useState<BirdType | 'all'>('all');
  const [shedFilter, setShedFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');

  // Create Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [code, setCode] = useState('');
  const [shedId, setShedId] = useState('');
  const [birdType, setBirdType] = useState<BirdType>('Broiler');
  const [breed, setBreed] = useState('Cobb 500');
  const [placementDate, setPlacementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [targetHarvestDay, setTargetHarvestDay] = useState('42');
  const [openingCount, setOpeningCount] = useState('5000');
  const [initialStatus, setInitialStatus] = useState<'planned' | 'active'>('active');
  const [notes, setNotes] = useState('');
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string>>({});

  // Detail / Edit / Transition Modal
  const [selectedBatch, setSelectedBatch] = useState<BatchDto | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editBreed, setEditBreed] = useState('');
  const [editShedId, setEditShedId] = useState('');
  const [editOpeningCount, setEditOpeningCount] = useState('');
  const [editTargetDay, setEditTargetDay] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [detailSaving, setDetailSaving] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Transition state
  const [completingBatch, setCompletingBatch] = useState(false);
  const [closingCount, setClosingCount] = useState('');
  const [closingExceptionNote, setClosingExceptionNote] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (birdTypeFilter !== 'all') qs.set('birdType', birdTypeFilter);
      if (shedFilter !== 'all') qs.set('shedId', shedFilter);
      if (searchInput.trim()) qs.set('search', searchInput.trim());

      const queryString = qs.toString();
      const [batchRes, shedRes] = await Promise.all([
        apiRequest<{ batches: BatchDto[]; counts: BatchCountsDto }>(
          `/batches${queryString ? `?${queryString}` : ''}`,
        ),
        apiRequest<{ sheds: ShedDto[] }>('/sheds'),
      ]);
      setBatches(batchRes.batches);
      setCounts(batchRes.counts);
      setSheds(shedRes.sheds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load batches.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, birdTypeFilter, shedFilter, searchInput]);

  useEffect(() => {
    void loadData();
  }, [loadData, activeTenantId]);

  const activeSheds = sheds.filter((s) => s.status === 'active');

  const openCreateModal = () => {
    setIdempotencyKey(generateIdempotencyKey());
    setCode('');
    setShedId(activeSheds[0]?.id ?? '');
    setBirdType('Broiler');
    setBreed('Cobb 500');
    setPlacementDate(new Date().toISOString().slice(0, 10));
    setTargetHarvestDay('42');
    setOpeningCount('5000');
    setInitialStatus('active');
    setNotes('');
    setCreateError(null);
    setCreateFieldErrors({});
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateSaving(true);
    setCreateError(null);
    setCreateFieldErrors({});
    try {
      const res = await apiRequest<{ batch: BatchDto; idempotentReplay: boolean }>('/batches', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: {
          code,
          shedId,
          birdType,
          breed,
          placementDate,
          targetHarvestDay: Number(targetHarvestDay),
          openingCount: Number(openingCount),
          status: initialStatus,
          notes: notes.trim() || null,
        },
      });
      setCreateOpen(false);
      await loadData();
      pushToast(
        res.idempotentReplay
          ? `Batch ${res.batch.code} was already created (duplicate retry prevented).`
          : `Batch ${res.batch.code} created.`,
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setCreateFieldErrors(err.fields);
        setCreateError(err.message);
      } else {
        setCreateError('Failed to create batch.');
      }
    } finally {
      setCreateSaving(false);
    }
  };

  const openDetailModal = async (batch: BatchDto) => {
    setSelectedBatch(batch);
    setEditCode(batch.code);
    setEditBreed(batch.breed);
    setEditShedId(batch.shedId);
    setEditOpeningCount(String(batch.openingCount));
    setEditTargetDay(String(batch.targetHarvestDay));
    setEditNotes(batch.notes ?? '');
    setCompletingBatch(false);
    setClosingCount(batch.closingCount !== null ? String(batch.closingCount) : '');
    setClosingExceptionNote(batch.closingExceptionNote ?? '');
    setDetailError(null);

    try {
      const fresh = await apiRequest<{ batch: BatchDto }>(`/batches/${encodeURIComponent(batch.id)}`);
      setSelectedBatch(fresh.batch);
    } catch {
      // Keep already-loaded summary visible
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setDetailSaving(true);
    setDetailError(null);
    try {
      const res = await apiRequest<{ batch: BatchDto }>(`/batches/${encodeURIComponent(selectedBatch.id)}`, {
        method: 'PATCH',
        body: {
          code: editCode.trim(),
          breed: editBreed.trim(),
          shedId: editShedId,
          openingCount: Number(editOpeningCount),
          targetHarvestDay: Number(editTargetDay),
          notes: editNotes.trim() || null,
        },
      });
      setSelectedBatch(res.batch);
      await loadData();
      pushToast(`Batch ${res.batch.code} updated.`);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Failed to update batch.');
    } finally {
      setDetailSaving(false);
    }
  };

  const handleTransition = async (nextStatus: BatchStatus) => {
    if (!selectedBatch) return;
    if (nextStatus === 'completed' && !completingBatch) {
      setCompletingBatch(true);
      setDetailError(null);
      return;
    }

    setDetailSaving(true);
    setDetailError(null);
    try {
      const body: Record<string, unknown> = { nextStatus };
      if (nextStatus === 'completed') {
        body.closingCount = closingCount.trim() === '' ? null : Number(closingCount);
        body.closingExceptionNote = closingExceptionNote.trim() || null;
      }
      const res = await apiRequest<{ batch: BatchDto }>(
        `/batches/${encodeURIComponent(selectedBatch.id)}/transition`,
        { method: 'POST', body },
      );
      setSelectedBatch(res.batch);
      setCompletingBatch(false);
      await loadData();
      pushToast(`Batch ${res.batch.code} moved to ${res.batch.status}.`);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Status transition failed.');
    } finally {
      setDetailSaving(false);
    }
  };

  const isSelectedEditable =
    canWrite && selectedBatch !== null && (selectedBatch.status === 'planned' || selectedBatch.status === 'active');

  return (
    <div className="flex flex-col gap-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
            {t('batchesTitle')}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">{t('batchesSubtitle')}</p>
        </div>
        {canWrite ? (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={activeSheds.length === 0}
            className="px-4 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-bold hover:opacity-95 disabled:opacity-50 flex items-center gap-2 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Create Batch</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 text-xs font-semibold text-secondary bg-secondary-container/70 px-3 py-2 rounded-lg self-start md:self-auto">
            <Lock className="w-3.5 h-3.5" />
            <span>Read-only batch view</span>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total', value: counts.total, filter: 'all' as const },
          { label: 'Planned', value: counts.planned, filter: 'planned' as const },
          { label: 'Active', value: counts.active, filter: 'active' as const },
          { label: 'Completed', value: counts.completed, filter: 'completed' as const },
          { label: 'Archived', value: counts.archived, filter: 'archived' as const },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => setStatusFilter(item.filter)}
            className={`p-4 rounded-xl border text-left transition-colors ${
              statusFilter === item.filter
                ? 'bg-primary-fixed/40 border-primary/40'
                : 'bg-surface-container-lowest border-outline-variant/80 hover:bg-surface-container-low'
            }`}
          >
            <p className="text-xs font-semibold text-on-surface-variant">{item.label}</p>
            <p className="font-display text-2xl font-extrabold text-on-surface tabular-nums mt-1">{item.value}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/80">
        <div className="flex items-center gap-2 flex-1 bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2">
          <Search className="w-4 h-4 text-on-surface-variant shrink-0" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search batch code, breed, or shed..."
            className="w-full bg-transparent text-xs focus:outline-none"
          />
        </div>
        <select
          value={birdTypeFilter}
          onChange={(e) => setBirdTypeFilter(e.target.value as BirdType | 'all')}
          className="px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-low text-xs font-semibold"
        >
          <option value="all">All Bird Types</option>
          <option value="Broiler">Broiler</option>
          <option value="Layer">Layer</option>
        </select>
        <select
          value={shedFilter}
          onChange={(e) => setShedFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-low text-xs font-semibold"
        >
          <option value="all">All Sheds</option>
          {sheds.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-error-container/70 border border-error/30 text-xs text-on-error-container font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Batch List */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-on-surface-variant">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          <span>Loading batches...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="bg-surface-container-lowest border border-dashed border-outline-variant rounded-2xl p-12 text-center space-y-3">
          <Layers className="w-8 h-8 text-primary mx-auto opacity-80" />
          <h2 className="font-display text-lg font-bold text-on-surface">No batches found</h2>
          <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
            {activeSheds.length === 0
              ? 'Add at least one active shed in Settings before creating a batch.'
              : 'Create your first flock batch to start tracking its lifecycle and completeness.'}
          </p>
          {canWrite && activeSheds.length > 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold"
            >
              Create First Batch
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((batch) => {
            const comp = COMPLETENESS_BADGE[batch.completeness.dataStatus];
            return (
              <button
                key={batch.id}
                type="button"
                onClick={() => void openDetailModal(batch)}
                className="text-left bg-surface-container-lowest border border-outline-variant/80 hover:border-primary/50 rounded-2xl p-5 space-y-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-on-surface truncate">{batch.code}</h3>
                    <p className="text-xs text-on-surface-variant flex items-center gap-1 mt-0.5">
                      <Warehouse className="w-3.5 h-3.5 text-primary" />
                      <span>{batch.shedName}</span>
                      <span>·</span>
                      <span>{batch.birdType}</span>
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${STATUS_BADGE[batch.status]}`}>
                    {batch.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <p className="text-[11px] text-on-surface-variant">Opening Count</p>
                    <p className="font-mono font-bold text-on-surface tabular-nums">
                      {batch.openingCount.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-container-low">
                    <p className="text-[11px] text-on-surface-variant">Age / Phase</p>
                    <p className="font-bold text-on-surface tabular-nums">
                      {batch.daysOnFarm !== null ? `Day ${batch.daysOnFarm}${batch.phase ? ` · ${batch.phase}` : ''}` : 'Planned'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-outline-variant/50 text-[11px]">
                  <span className={`px-2 py-0.5 rounded font-semibold ${comp.className}`}>{comp.label}</span>
                  <span className="font-mono text-on-surface-variant">Placed {batch.placementDate}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Batch Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-lg w-full shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h2 className="font-display text-base font-bold">Create New Batch</h2>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 text-sm">
              {createError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-error-container/70 text-on-error-container text-xs">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Batch Code</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="BATCH-2026-01"
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  />
                  {createFieldErrors.code && <p className="text-xs text-error mt-1">{createFieldErrors.code}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Assigned Shed</label>
                  <select
                    required
                    value={shedId}
                    onChange={(e) => setShedId(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  >
                    {activeSheds.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.capacity.toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                  {createFieldErrors.shedId && <p className="text-xs text-error mt-1">{createFieldErrors.shedId}</p>}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Bird Type</label>
                  <select
                    value={birdType}
                    onChange={(e) => setBirdType(e.target.value as BirdType)}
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
                    required
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Placement Date</label>
                  <input
                    type="date"
                    required
                    value={placementDate}
                    onChange={(e) => setPlacementDate(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Opening Count</label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={openingCount}
                    onChange={(e) => setOpeningCount(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                  {createFieldErrors.openingCount && <p className="text-xs text-error mt-1">{createFieldErrors.openingCount}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Target Day</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    required
                    value={targetHarvestDay}
                    onChange={(e) => setTargetHarvestDay(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Initial Status</label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as 'planned' | 'active')}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                >
                  <option value="active">Active (placed on farm)</option>
                  <option value="planned">Planned (upcoming placement)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Notes (optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {createSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Batch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Detail / Edit / Transition Modal */}
      {selectedBatch && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-xl w-full shadow-xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <div>
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <span>{selectedBatch.code}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${STATUS_BADGE[selectedBatch.status]}`}>
                    {selectedBatch.status}
                  </span>
                </h2>
                <p className="text-xs text-on-surface-variant">{selectedBatch.shedName} · Placed {selectedBatch.placementDate}</p>
              </div>
              <button type="button" onClick={() => setSelectedBatch(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              {detailError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-error-container/70 text-on-error-container text-xs">
                  {detailError}
                </div>
              )}

              {/* Data Completeness Banner (FR-BATCH-03) */}
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-on-surface flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-primary" />
                    Data Completeness
                  </span>
                  <span className={`px-2 py-0.5 rounded font-semibold ${COMPLETENESS_BADGE[selectedBatch.completeness.dataStatus].className}`}>
                    {COMPLETENESS_BADGE[selectedBatch.completeness.dataStatus].label}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div>Recorded: <strong>{selectedBatch.completeness.daysRecorded}</strong></div>
                  <div>Expected: <strong>{selectedBatch.completeness.daysExpected}</strong></div>
                  <div>Missing: <strong>{selectedBatch.completeness.missingDays}</strong></div>
                </div>
                {selectedBatch.completeness.missingDataNote && (
                  <p className="text-[11px] text-on-surface-variant">{selectedBatch.completeness.missingDataNote}</p>
                )}
                {selectedBatch.closingCount !== null && (
                  <p className="text-[11px] text-primary font-semibold">
                    Closing count: {selectedBatch.closingCount.toLocaleString('en-IN')} birds
                  </p>
                )}
                {selectedBatch.closingExceptionNote && (
                  <p className="text-[11px] text-on-surface-variant">
                    Exception note: {selectedBatch.closingExceptionNote}
                  </p>
                )}
              </div>

              {/* Edit Form */}
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Batch Code</label>
                    <input
                      type="text"
                      value={editCode}
                      disabled={!isSelectedEditable}
                      onChange={(e) => setEditCode(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Breed</label>
                    <input
                      type="text"
                      value={editBreed}
                      disabled={!isSelectedEditable}
                      onChange={(e) => setEditBreed(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Shed</label>
                    <select
                      value={editShedId}
                      disabled={!isSelectedEditable}
                      onChange={(e) => setEditShedId(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-2 py-2 text-xs disabled:opacity-60"
                    >
                      {sheds.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Opening Count</label>
                    <input
                      type="number"
                      min={1}
                      value={editOpeningCount}
                      disabled={!isSelectedEditable}
                      onChange={(e) => setEditOpeningCount(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-xs font-mono disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Target Day</label>
                    <input
                      type="number"
                      min={1}
                      value={editTargetDay}
                      disabled={!isSelectedEditable}
                      onChange={(e) => setEditTargetDay(e.target.value)}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-xs font-mono disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={editNotes}
                    disabled={!isSelectedEditable}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                  />
                </div>
                {isSelectedEditable && (
                  <button
                    type="submit"
                    disabled={detailSaving}
                    className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold disabled:opacity-60"
                  >
                    Save Changes
                  </button>
                )}
              </form>

              {/* Lifecycle Transitions (FR-BATCH-02, FR-BATCH-05) */}
              {canTransition && selectedBatch.allowedNextStatuses.length > 0 && (
                <div className="pt-4 border-t border-outline-variant/60 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                    Lifecycle Actions
                  </h3>

                  {completingBatch && (
                    <div className="p-4 rounded-xl bg-surface-container-low border border-primary/30 space-y-3 text-xs">
                      <p className="font-semibold text-on-surface">
                        Completing a batch requires a closing bird count OR a documented exception reason.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="number"
                          min={0}
                          value={closingCount}
                          onChange={(e) => setClosingCount(e.target.value)}
                          placeholder="Closing bird count"
                          className="bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                        />
                        <input
                          type="text"
                          value={closingExceptionNote}
                          onChange={(e) => setClosingExceptionNote(e.target.value)}
                          placeholder="Or exception reason..."
                          className="bg-surface border border-outline-variant rounded-lg px-3 py-2"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleTransition('completed')}
                          disabled={detailSaving}
                          className="px-3.5 py-2 rounded-lg bg-primary text-on-primary font-bold"
                        >
                          Confirm Complete Batch
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompletingBatch(false)}
                          className="px-3.5 py-2 rounded-lg border border-outline-variant font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {selectedBatch.allowedNextStatuses.includes('active') && (
                      <button
                        type="button"
                        onClick={() => void handleTransition('active')}
                        disabled={detailSaving}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
                      >
                        <PlayCircle className="w-4 h-4" /> Activate Batch
                      </button>
                    )}
                    {selectedBatch.allowedNextStatuses.includes('completed') && !completingBatch && (
                      <button
                        type="button"
                        onClick={() => void handleTransition('completed')}
                        disabled={detailSaving}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Complete Batch
                      </button>
                    )}
                    {selectedBatch.allowedNextStatuses.includes('archived') && canArchive && (
                      <button
                        type="button"
                        onClick={() => void handleTransition('archived')}
                        disabled={detailSaving}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant text-on-surface text-xs font-bold hover:bg-surface-container-low"
                      >
                        <Archive className="w-4 h-4" /> Archive Batch
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
