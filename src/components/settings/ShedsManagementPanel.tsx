import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Loader2, Plus, Trash2, Warehouse, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ApiError, apiRequest } from '../../lib/api';
import type { ShedDto } from '../../types/tenant';

export const ShedsManagementPanel: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const { hasPermission, activeTenantId } = useAuth();
  const canWrite = hasPermission('shed:write');
  const canDelete = hasPermission('shed:delete');

  const [sheds, setSheds] = useState<ShedDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingShed, setEditingShed] = useState<ShedDto | null>(null);
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('5000');
  const [ventilationMode, setVentilationMode] = useState('Manual Baseline');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const loadSheds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ sheds: ShedDto[] }>('/sheds');
      setSheds(data.sheds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load sheds.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSheds();
  }, [loadSheds, activeTenantId]);

  const openCreate = () => {
    setEditingShed(null);
    setName('');
    setCapacity('5000');
    setVentilationMode('Manual Baseline');
    setStatus('active');
    setNotes('');
    setFieldErrors({});
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (shed: ShedDto) => {
    setEditingShed(shed);
    setName(shed.name);
    setCapacity(String(shed.capacity));
    setVentilationMode(shed.ventilationMode);
    setStatus(shed.status);
    setNotes(shed.notes ?? '');
    setFieldErrors({});
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setError(null);
    setFeedback(null);

    try {
      if (editingShed) {
        await apiRequest(`/sheds/${encodeURIComponent(editingShed.id)}`, {
          method: 'PATCH',
          body: {
            name,
            capacity: Number(capacity),
            ventilationMode,
            status,
            notes: notes.trim() || null,
          },
        });
        setFeedback(`Updated ${name}.`);
      } else {
        await apiRequest('/sheds', {
          method: 'POST',
          body: {
            name,
            capacity: Number(capacity),
            ventilationMode,
            notes: notes.trim() || null,
          },
        });
        setFeedback(`Created ${name}.`);
      }
      setModalOpen(false);
      await loadSheds();
      onChanged?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fields);
        setError(err.message);
      } else {
        setError('Failed to save shed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (shed: ShedDto) => {
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/sheds/${encodeURIComponent(shed.id)}`, { method: 'DELETE' });
      setFeedback(`Deleted ${shed.name}.`);
      await loadSheds();
      onChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete shed.');
    }
  };

  const totalActiveCapacity = sheds
    .filter((s) => s.status === 'active')
    .reduce((sum, s) => sum + s.capacity, 0);

  return (
    <section className="bg-surface-container-lowest rounded-xl p-6 border border-outline-variant/80 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-outline-variant/60 gap-4">
        <div className="flex items-center gap-3">
          <Warehouse className="w-5 h-5 text-primary" />
          <div>
            <h2 className="font-display text-lg font-bold text-on-surface">Sheds & Houses</h2>
            <p className="text-xs text-on-surface-variant">
              Tenant-isolated shed management (FR-FARM-02) · Active capacity:{' '}
              <span className="font-mono font-semibold text-on-surface">
                {totalActiveCapacity.toLocaleString('en-IN')} birds
              </span>
            </p>
          </div>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-semibold hover:bg-primary/90 flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Shed</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="px-3.5 py-2.5 rounded-lg bg-primary-fixed/40 border border-primary/30 text-xs font-medium text-on-primary-fixed-variant">
          {feedback}
        </div>
      )}
      {error && !modalOpen && (
        <div className="px-3.5 py-2.5 rounded-lg bg-error-container/70 border border-error/30 text-xs font-medium text-on-error-container">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-on-surface-variant py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading sheds...
        </div>
      ) : sheds.length === 0 ? (
        <div className="py-6 text-center text-xs text-on-surface-variant border border-dashed border-outline-variant rounded-xl">
          No sheds recorded for this farm yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sheds.map((shed) => (
            <div
              key={shed.id}
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-sm text-on-surface truncate">{shed.name}</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      shed.status === 'active'
                        ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                        : 'bg-surface-variant text-on-surface-variant'
                    }`}
                  >
                    {shed.status}
                  </span>
                </div>
                <p className="text-xs font-mono font-semibold text-primary">
                  Capacity: {shed.capacity.toLocaleString('en-IN')} birds
                </p>
                <p className="text-[11px] text-on-surface-variant">{shed.ventilationMode}</p>
                {shed.notes && <p className="text-[11px] text-on-surface-variant italic">{shed.notes}</p>}
              </div>

              {(canWrite || canDelete) && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/50">
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openEdit(shed)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-on-surface hover:bg-surface-variant"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(shed)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-error hover:bg-error-container/60"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-on-surface/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant">
              <h3 className="font-display text-base font-bold">{editingShed ? 'Edit Shed' : 'Add New Shed'}</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-error-container/70 text-on-error-container text-xs">{error}</div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">Shed Name / Code</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
                {fieldErrors.name && <p className="text-xs text-error mt-1">{fieldErrors.name}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Capacity (birds)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2 font-mono"
                  />
                  {fieldErrors.capacity && <p className="text-xs text-error mt-1">{fieldErrors.capacity}</p>}
                </div>
                {editingShed && (
                  <div>
                    <label className="block text-xs font-semibold mb-1">Status</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                      className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ventilation Mode</label>
                <input
                  type="text"
                  value={ventilationMode}
                  onChange={(e) => setVentilationMode(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-lg px-3 py-2"
                />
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
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Shed</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
