import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AlertStatus,
  AuditEvent,
  Batch,
  BatchAllocation,
  BatchStatus,
  DailyOperationalLog,
  DisinfectantItem,
  ExpenseRecord,
  ExplainableAlert,
  FarmProfile,
  FeedStockItem,
  HealthEvent,
  Language,
  MedicalStockItem,
  NotificationSettings,
  PurchaseOrder,
  RoleType,
  SaleRecord,
  SanitationTask,
  Shed,
  Supplier,
  TeamMember,
  VaccinationLog,
  VisitorLog,
  WeightSample,
} from '../types/poultry';
import {
  INITIAL_ALLOCATIONS,
  INITIAL_ALERTS,
  INITIAL_AUDIT_EVENTS,
  INITIAL_BATCHES,
  INITIAL_DAILY_LOGS,
  INITIAL_DISINFECTANTS,
  INITIAL_EXPENSES,
  INITIAL_FARM_PROFILE,
  INITIAL_FEED_STOCK,
  INITIAL_HEALTH_EVENTS,
  INITIAL_MEDICAL_STOCK,
  INITIAL_NOTIFICATIONS,
  INITIAL_PURCHASE_ORDERS,
  INITIAL_SALES,
  INITIAL_SANITATION,
  INITIAL_SHEDS,
  INITIAL_SUPPLIERS,
  INITIAL_TEAM,
  INITIAL_VACCINATIONS,
  INITIAL_VISITORS,
  INITIAL_WEIGHT_SAMPLES,
} from '../data/seedData';
import { BatchComputedMetrics, computeBatchMetrics } from '../utils/calculations';
import { TRANSLATIONS } from '../i18n/translations';

const STORAGE_KEY = 'poultrymitra_workspace_v1';

interface StoredState {
  language: Language;
  activeRole: RoleType;
  selectedBatchId: string;
  farmProfile: FarmProfile;
  sheds: Shed[];
  batches: Batch[];
  dailyLogs: DailyOperationalLog[];
  weightSamples: WeightSample[];
  alerts: ExplainableAlert[];
  expenses: ExpenseRecord[];
  sales: SaleRecord[];
  vaccinations: VaccinationLog[];
  sanitationTasks: SanitationTask[];
  visitors: VisitorLog[];
  healthEvents: HealthEvent[];
  feedStock: FeedStockItem[];
  medicalStock: MedicalStockItem[];
  disinfectants: DisinfectantItem[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  allocations: BatchAllocation[];
  teamMembers: TeamMember[];
  notifications: NotificationSettings;
  auditEvents: AuditEvent[];
}

const DEFAULT_STATE: StoredState = {
  language: 'en',
  activeRole: 'Owner',
  selectedBatchId: 'batch-402',
  farmProfile: INITIAL_FARM_PROFILE,
  sheds: INITIAL_SHEDS,
  batches: INITIAL_BATCHES,
  dailyLogs: INITIAL_DAILY_LOGS,
  weightSamples: INITIAL_WEIGHT_SAMPLES,
  alerts: INITIAL_ALERTS,
  expenses: INITIAL_EXPENSES,
  sales: INITIAL_SALES,
  vaccinations: INITIAL_VACCINATIONS,
  sanitationTasks: INITIAL_SANITATION,
  visitors: INITIAL_VISITORS,
  healthEvents: INITIAL_HEALTH_EVENTS,
  feedStock: INITIAL_FEED_STOCK,
  medicalStock: INITIAL_MEDICAL_STOCK,
  disinfectants: INITIAL_DISINFECTANTS,
  purchaseOrders: INITIAL_PURCHASE_ORDERS,
  suppliers: INITIAL_SUPPLIERS,
  allocations: INITIAL_ALLOCATIONS,
  teamMembers: INITIAL_TEAM,
  notifications: INITIAL_NOTIFICATIONS,
  auditEvents: INITIAL_AUDIT_EVENTS,
};

function loadInitialState(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return DEFAULT_STATE;
  }
}

export type PermissionResource =
  | 'finance_view'
  | 'finance_write'
  | 'settings_edit'
  | 'team_manage'
  | 'batch_manage'
  | 'daily_log_write'
  | 'daily_log_correct'
  | 'alert_action'
  | 'export_data';

export function hasPermission(role: RoleType, resource: PermissionResource): boolean {
  switch (role) {
    case 'Owner':
      return true;
    case 'Manager':
      return resource !== 'team_manage' && resource !== 'settings_edit';
    case 'Worker':
      return resource === 'daily_log_write';
    case 'Advisor':
      return false; // Read-only scoped view + advisory comments
    default:
      return false;
  }
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface FarmContextValue extends StoredState {
  t: (key: string) => string;
  activeBatch: Batch;
  activeMetrics: BatchComputedMetrics;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  can: (resource: PermissionResource) => boolean;
  setLanguage: (lang: Language) => void;
  setActiveRole: (role: RoleType) => void;
  setSelectedBatchId: (batchId: string) => void;
  submitDailyLog: (payload: {
    idempotencyKey: string;
    batchId: string;
    mortalityCount: number;
    cullCount: number;
    feedKg: number;
    waterLiters: number | null;
    notes: string;
    sampleWeightGrams?: number | null;
    sampleSize?: number | null;
  }) => { ok: boolean; duplicate?: boolean; error?: string };
  correctDailyLog: (payload: {
    logId: string;
    mortalityCount: number;
    cullCount: number;
    feedKg: number;
    waterLiters: number | null;
    reason: string;
  }) => { ok: boolean; error?: string };
  updateAlertStatus: (alertId: string, status: AlertStatus, note?: string) => void;
  addExpense: (expense: Omit<ExpenseRecord, 'id' | 'createdBy' | 'includedInGross'>) => void;
  addSale: (sale: Omit<SaleRecord, 'id' | 'createdBy' | 'totalAmountInr'>) => void;
  createShed: (name: string, capacity: number) => { ok: boolean; error?: string };
  createBatch: (payload: {
    code: string;
    shedId: string;
    birdType: 'Broiler' | 'Layer';
    breed: string;
    placementDate: string;
    openingCount: number;
    targetHarvestDay: number;
  }) => { ok: boolean; error?: string };
  transitionBatchStatus: (batchId: string, nextStatus: BatchStatus, closingCount?: number, exceptionNote?: string) => { ok: boolean; error?: string };
  addVaccinationLog: (log: Omit<VaccinationLog, 'id'>) => void;
  toggleSanitationTask: (taskId: string) => void;
  addVisitor: (visitor: Omit<VisitorLog, 'id' | 'checkedInAt' | 'status'>) => void;
  checkoutVisitor: (visitorId: string) => void;
  addHealthEvent: (event: Omit<HealthEvent, 'id' | 'timestamp' | 'recordedBy'>) => void;
  createPurchaseOrder: (order: Omit<PurchaseOrder, 'id' | 'orderDate' | 'status'> & { restockFeedId?: string; addBags?: number }) => void;
  addSupplier: (supplier: Omit<Supplier, 'id' | 'verified'>) => void;
  updateFarmProfile: (profile: Partial<FarmProfile>) => void;
  updateNotifications: (prefs: Partial<NotificationSettings>) => void;
  inviteMember: (member: Omit<TeamMember, 'id' | 'initials' | 'status'>) => void;
  updateMemberRole: (memberId: string, newRole: RoleType, assignedModule: string, status: 'Active' | 'Deactivated', advisorExpiry?: string) => void;
  resetDemoWorkspace: () => void;
}

const FarmContext = createContext<FarmContextValue | null>(null);

export const FarmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<StoredState>(loadInitialState);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const pushToast = (text: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  };

  const actorName = useMemo(() => {
    const member = state.teamMembers.find((m) => m.role === state.activeRole && m.status === 'Active');
    return member ? `${member.name}` : state.activeRole;
  }, [state.teamMembers, state.activeRole]);

  const appendAudit = (
    prev: StoredState,
    action: string,
    targetEntity: string,
    oldValue?: string,
    newValue?: string,
    reason?: string
  ): AuditEvent[] => {
    const evt: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      actor: actorName,
      actorRole: prev.activeRole,
      action,
      targetEntity,
      oldValue,
      newValue,
      reason,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' IST',
    };
    return [evt, ...prev.auditEvents];
  };

  const activeBatch = useMemo(() => {
    return state.batches.find((b) => b.id === state.selectedBatchId) || state.batches[0];
  }, [state.batches, state.selectedBatchId]);

  const activeMetrics = useMemo(() => {
    return computeBatchMetrics(
      activeBatch,
      state.dailyLogs,
      state.weightSamples,
      state.expenses,
      state.sales,
      state.farmProfile.marketRatePerKg
    );
  }, [activeBatch, state.dailyLogs, state.weightSamples, state.expenses, state.sales, state.farmProfile.marketRatePerKg]);

  const t = (key: string) => TRANSLATIONS[state.language][key] || TRANSLATIONS.en[key] || key;

  const can = (resource: PermissionResource) => hasPermission(state.activeRole, resource);

  const setLanguage = (language: Language) => {
    setState((prev) => ({ ...prev, language }));
  };

  const setActiveRole = (activeRole: RoleType) => {
    setState((prev) => ({
      ...prev,
      activeRole,
      auditEvents: [
        {
          id: `aud-${Date.now()}`,
          actor: activeRole,
          actorRole: activeRole,
          action: `Session switched to ${activeRole}`,
          targetEntity: 'RBAC Context',
          timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' IST',
        },
        ...prev.auditEvents,
      ],
    }));
    pushToast(`Switched active session role to ${activeRole}`, 'info');
  };

  const setSelectedBatchId = (selectedBatchId: string) => {
    setState((prev) => ({ ...prev, selectedBatchId }));
  };

  const submitDailyLog: FarmContextValue['submitDailyLog'] = (payload) => {
    if (!can('daily_log_write')) {
      return { ok: false, error: 'Unauthorized: Current role cannot record daily operational entries.' };
    }
    const existingDup = state.dailyLogs.find((l) => l.idempotencyKey === payload.idempotencyKey);
    if (existingDup) {
      return { ok: true, duplicate: true };
    }
    const batch = state.batches.find((b) => b.id === payload.batchId);
    if (!batch) return { ok: false, error: 'Batch not found.' };
    if (batch.status === 'archived' || batch.status === 'completed') {
      return { ok: false, error: 'Completed or archived batches are read-only.' };
    }

    const currentMetrics = computeBatchMetrics(
      batch,
      state.dailyLogs,
      state.weightSamples,
      state.expenses,
      state.sales,
      state.farmProfile.marketRatePerKg
    );

    if (payload.mortalityCount < 0 || payload.cullCount < 0 || payload.feedKg < 0) {
      return { ok: false, error: 'Counts and feed quantities must be non-negative.' };
    }
    if (payload.mortalityCount + payload.cullCount > currentMetrics.estimatedLiveCount) {
      return {
        ok: false,
        error: `Mortality + cull (${payload.mortalityCount + payload.cullCount}) exceeds estimated live birds (${currentMetrics.estimatedLiveCount}). Use authorized correction workflow.`,
      };
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const nextDay = batch.currentDay + 1;
    const newLog: DailyOperationalLog = {
      id: `log-${Date.now()}`,
      idempotencyKey: payload.idempotencyKey,
      batchId: batch.id,
      dayNumber: nextDay,
      date: todayStr,
      mortalityCount: payload.mortalityCount,
      cullCount: payload.cullCount,
      feedKg: payload.feedKg,
      feedBags: Number((payload.feedKg / 50).toFixed(1)),
      waterLiters: payload.waterLiters,
      notes: payload.notes.trim() || 'Routine daily round completed.',
      createdBy: `${actorName} (${state.activeRole})`,
      createdAt: `${todayStr} ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} IST`,
      corrections: [],
    };

    const newWeightSample: WeightSample | null =
      payload.sampleWeightGrams && payload.sampleWeightGrams > 0 && payload.sampleSize && payload.sampleSize > 0
        ? {
            id: `ws-${Date.now()}`,
            batchId: batch.id,
            dayNumber: nextDay,
            date: todayStr,
            time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
            sampleSize: payload.sampleSize,
            avgWeightGrams: payload.sampleWeightGrams,
            method: 'Manual Sample Scale',
            recordedBy: actorName,
          }
        : null;

    setState((prev) => ({
      ...prev,
      batches: prev.batches.map((b) => (b.id === batch.id ? { ...b, currentDay: nextDay } : b)),
      dailyLogs: [...prev.dailyLogs, newLog],
      weightSamples: newWeightSample ? [newWeightSample, ...prev.weightSamples] : prev.weightSamples,
      auditEvents: appendAudit(
        prev,
        `Daily log recorded (${batch.code}, Day ${nextDay})`,
        'Daily Operational Record',
        undefined,
        `Feed ${payload.feedKg} kg · Mortality ${payload.mortalityCount} · Culls ${payload.cullCount}`
      ),
    }));

    pushToast(`Saved Day ${nextDay} operational log for ${batch.code}.`);
    return { ok: true };
  };

  const correctDailyLog: FarmContextValue['correctDailyLog'] = ({
    logId,
    mortalityCount,
    cullCount,
    feedKg,
    waterLiters,
    reason,
  }) => {
    if (!can('daily_log_correct')) {
      return { ok: false, error: 'Only Owner or Manager can correct existing operational records.' };
    }
    if (!reason.trim()) {
      return { ok: false, error: 'A written correction reason is mandatory for the audit trail.' };
    }

    const target = state.dailyLogs.find((l) => l.id === logId);
    if (!target) return { ok: false, error: 'Record not found.' };

    const oldSummary = `Mort:${target.mortalityCount}, Cull:${target.cullCount}, Feed:${target.feedKg}kg`;
    const newSummary = `Mort:${mortalityCount}, Cull:${cullCount}, Feed:${feedKg}kg`;
    const nowStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' IST';

    setState((prev) => ({
      ...prev,
      dailyLogs: prev.dailyLogs.map((l) =>
        l.id === logId
          ? {
              ...l,
              mortalityCount,
              cullCount,
              feedKg,
              feedBags: Number((feedKg / 50).toFixed(1)),
              waterLiters,
              corrections: [
                ...l.corrections,
                {
                  id: `corr-${Date.now()}`,
                  field: 'Daily Entry',
                  oldValue: oldSummary,
                  newValue: newSummary,
                  reason: reason.trim(),
                  actor: actorName,
                  timestamp: nowStr,
                },
              ],
            }
          : l
      ),
      auditEvents: appendAudit(
        prev,
        `Operational record corrected (Day ${target.dayNumber})`,
        `Daily Log ${target.date}`,
        oldSummary,
        newSummary,
        reason.trim()
      ),
    }));

    pushToast(`Day ${target.dayNumber} record corrected and logged to audit trail.`);
    return { ok: true };
  };

  const updateAlertStatus = (alertId: string, status: AlertStatus, note?: string) => {
    if (!can('alert_action')) {
      pushToast('Current role has read-only access to alerts.', 'error');
      return;
    }
    const nowStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' IST';
    setState((prev) => {
      const target = prev.alerts.find((a) => a.id === alertId);
      return {
        ...prev,
        alerts: prev.alerts.map((a) =>
          a.id === alertId
            ? { ...a, status, actionedBy: actorName, actionedAt: nowStr, actionNote: note }
            : a
        ),
        auditEvents: appendAudit(
          prev,
          `Alert ${status}: ${target?.title || alertId}`,
          'Rule Alert',
          target?.status,
          status,
          note || 'Reviewed by farm operator'
        ),
      };
    });
    pushToast(`Alert marked as ${status}.`);
  };

  const addExpense: FarmContextValue['addExpense'] = (expense) => {
    if (!can('finance_write')) {
      pushToast('Unauthorized: Only Owner or authorized Manager can record expenses.', 'error');
      return;
    }
    const newExp: ExpenseRecord = {
      ...expense,
      id: `exp-${Date.now()}`,
      createdBy: actorName,
      includedInGross: true,
    };
    setState((prev) => ({
      ...prev,
      expenses: [newExp, ...prev.expenses],
      auditEvents: appendAudit(
        prev,
        `Expense recorded (${expense.category})`,
        'Batch Finance',
        undefined,
        `₹${expense.amountInr.toLocaleString('en-IN')}`
      ),
    }));
    pushToast('Batch expense added.');
  };

  const addSale: FarmContextValue['addSale'] = (sale) => {
    if (!can('finance_write')) {
      pushToast('Unauthorized: Only Owner or authorized Manager can record sales.', 'error');
      return;
    }
    const totalAmountInr = Math.round(sale.totalWeightKg * sale.unitPriceInr);
    const newSale: SaleRecord = {
      ...sale,
      id: `sale-${Date.now()}`,
      totalAmountInr,
      createdBy: actorName,
    };
    setState((prev) => ({
      ...prev,
      sales: [newSale, ...prev.sales],
      auditEvents: appendAudit(
        prev,
        `Sale dispatch recorded (${sale.buyerName})`,
        'Batch Sales',
        undefined,
        `${sale.quantityBirds} birds · ₹${totalAmountInr.toLocaleString('en-IN')}`
      ),
    }));
    pushToast('Sale dispatch recorded.');
  };

  const createShed: FarmContextValue['createShed'] = (name, capacity) => {
    if (!can('batch_manage')) return { ok: false, error: 'Only Owner/Manager can add sheds.' };
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: 'Shed name is required.' };
    if (state.sheds.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: false, error: 'Shed name must be unique within the farm.' };
    }
    const shed: Shed = {
      id: `shed-${Date.now()}`,
      name: trimmed,
      capacity,
      status: 'active',
      tempC: 26.0,
      humidityPct: 60,
      ventilationMode: 'Manual Baseline',
    };
    setState((prev) => ({
      ...prev,
      sheds: [...prev.sheds, shed],
      auditEvents: appendAudit(prev, `Shed created: ${trimmed}`, 'Shed', undefined, `Capacity ${capacity}`),
    }));
    pushToast(`Added ${trimmed}.`);
    return { ok: true };
  };

  const createBatch: FarmContextValue['createBatch'] = (payload) => {
    if (!can('batch_manage')) return { ok: false, error: 'Only Owner/Manager can create batches.' };
    if (!Number.isInteger(payload.openingCount) || payload.openingCount <= 0) {
      return { ok: false, error: 'Opening bird count must be a positive integer.' };
    }
    const shed = state.sheds.find((s) => s.id === payload.shedId);
    if (!shed) return { ok: false, error: 'Selected shed does not belong to this farm.' };
    const newBatch: Batch = {
      id: `batch-${Date.now()}`,
      code: payload.code.trim(),
      shedId: shed.id,
      shedName: shed.name,
      birdType: payload.birdType,
      breed: payload.breed.trim() || 'Cobb 500',
      placementDate: payload.placementDate,
      targetHarvestDay: payload.targetHarvestDay || 42,
      openingCount: payload.openingCount,
      status: 'active',
      phase: 'Starter',
      currentDay: 1,
      tempC: shed.tempC,
      humidityPct: shed.humidityPct,
      ventilationStatus: shed.ventilationMode,
    };
    setState((prev) => ({
      ...prev,
      batches: [newBatch, ...prev.batches],
      selectedBatchId: newBatch.id,
      auditEvents: appendAudit(
        prev,
        `Batch created: ${newBatch.code}`,
        'Batch Lifecycle',
        undefined,
        `${newBatch.openingCount} ${newBatch.birdType} in ${shed.name}`
      ),
    }));
    pushToast(`${newBatch.code} created and activated.`);
    return { ok: true };
  };

  const transitionBatchStatus: FarmContextValue['transitionBatchStatus'] = (
    batchId,
    nextStatus,
    closingCount,
    exceptionNote
  ) => {
    if (!can('batch_manage')) return { ok: false, error: 'Unauthorized lifecycle change.' };
    const batch = state.batches.find((b) => b.id === batchId);
    if (!batch) return { ok: false, error: 'Batch not found.' };
    if (nextStatus === 'completed' && (closingCount === undefined || closingCount < 0) && !exceptionNote?.trim()) {
      return { ok: false, error: 'Completing a batch requires a closing count or documented exception reason.' };
    }

    setState((prev) => ({
      ...prev,
      batches: prev.batches.map((b) =>
        b.id === batchId
          ? {
              ...b,
              status: nextStatus,
              closingCount: closingCount ?? b.closingCount,
              closingExceptionNote: exceptionNote || b.closingExceptionNote,
            }
          : b
      ),
      auditEvents: appendAudit(
        prev,
        `Batch lifecycle changed: ${batch.code}`,
        'Batch Lifecycle',
        batch.status,
        nextStatus,
        exceptionNote || `Closing count: ${closingCount ?? 'N/A'}`
      ),
    }));
    pushToast(`${batch.code} transitioned to ${nextStatus}.`);
    return { ok: true };
  };

  const addVaccinationLog: FarmContextValue['addVaccinationLog'] = (log) => {
    setState((prev) => ({
      ...prev,
      vaccinations: [{ ...log, id: `vax-${Date.now()}` }, ...prev.vaccinations],
      auditEvents: appendAudit(prev, `Vaccination record added: ${log.productName}`, 'Health History'),
    }));
    pushToast('Vaccination/medication historical record saved.');
  };

  const toggleSanitationTask = (taskId: string) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setState((prev) => ({
      ...prev,
      sanitationTasks: prev.sanitationTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              completed: !task.completed,
              completedAt: !task.completed ? nowTime : undefined,
              completedBy: !task.completed ? actorName : undefined,
              scheduleNote: !task.completed
                ? `Completed at ${nowTime} by ${actorName}`
                : 'Pending daily sign-off',
            }
          : task
      ),
    }));
  };

  const addVisitor: FarmContextValue['addVisitor'] = (visitor) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setState((prev) => ({
      ...prev,
      visitors: [
        { ...visitor, id: `vis-${Date.now()}`, checkedInAt: nowTime, status: 'On Site' },
        ...prev.visitors,
      ],
    }));
    pushToast(`Visitor ${visitor.name} checked in.`);
  };

  const checkoutVisitor = (visitorId: string) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setState((prev) => ({
      ...prev,
      visitors: prev.visitors.map((v) =>
        v.id === visitorId ? { ...v, status: 'Departed', checkedOutAt: nowTime, sanitized: true } : v
      ),
    }));
    pushToast('Visitor marked as departed & sanitized.');
  };

  const addHealthEvent: FarmContextValue['addHealthEvent'] = (event) => {
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    setState((prev) => ({
      ...prev,
      healthEvents: [
        { ...event, id: `he-${Date.now()}`, recordedBy: actorName, timestamp: `Today, ${nowTime}` },
        ...prev.healthEvents,
      ],
      auditEvents: appendAudit(prev, `Health event logged: ${event.summary}`, 'Health Event'),
    }));
    pushToast('Health observation recorded (non-diagnostic).');
  };

  const createPurchaseOrder: FarmContextValue['createPurchaseOrder'] = (order) => {
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    setState((prev) => ({
      ...prev,
      purchaseOrders: [
        {
          id: `po-${Date.now()}`,
          supplierName: order.supplierName,
          itemSummary: order.itemSummary,
          quantityDisplay: order.quantityDisplay,
          orderDate: todayLabel,
          status: 'Ordered',
        },
        ...prev.purchaseOrders,
      ],
      feedStock: order.restockFeedId && order.addBags
        ? prev.feedStock.map((fs) =>
            fs.id === order.restockFeedId
              ? { ...fs, bagsRemaining: Math.min(fs.bagCapacityMax, fs.bagsRemaining + (order.addBags || 0)) }
              : fs
          )
        : prev.feedStock,
      auditEvents: appendAudit(
        prev,
        `Purchase order placed: ${order.itemSummary}`,
        'Inventory Re-order',
        undefined,
        `${order.quantityDisplay} via ${order.supplierName}`
      ),
    }));
    pushToast(`Purchase order submitted to ${order.supplierName}.`);
  };

  const addSupplier: FarmContextValue['addSupplier'] = (supplier) => {
    setState((prev) => ({
      ...prev,
      suppliers: [...prev.suppliers, { ...supplier, id: `sup-${Date.now()}`, verified: true }],
    }));
    pushToast(`Supplier ${supplier.name} added.`);
  };

  const updateFarmProfile = (profile: Partial<FarmProfile>) => {
    if (!can('settings_edit')) {
      pushToast('Only Farm Owner can modify farm profile details.', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      farmProfile: { ...prev.farmProfile, ...profile },
      auditEvents: appendAudit(prev, 'Farm profile updated', 'Farm Settings', prev.farmProfile.name, profile.name || prev.farmProfile.name),
    }));
    pushToast('Farm profile & preferences saved.');
  };

  const updateNotifications = (prefs: Partial<NotificationSettings>) => {
    setState((prev) => ({
      ...prev,
      notifications: {
        ...prev.notifications,
        ...prefs,
        criticalBioSecurity: true, // PRD FR-NOT-02: Critical security notices cannot be disabled
      },
    }));
  };

  const inviteMember: FarmContextValue['inviteMember'] = (member) => {
    if (!can('team_manage')) {
      pushToast('Only Owner can invite team members.', 'error');
      return;
    }
    const initials = member.name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    setState((prev) => ({
      ...prev,
      teamMembers: [
        ...prev.teamMembers,
        { ...member, id: `usr-${Date.now()}`, initials, status: 'Active' },
      ],
      auditEvents: appendAudit(
        prev,
        `Team invite sent: ${member.name}`,
        'Farm Membership',
        undefined,
        `${member.role}${member.advisorExpiry ? ` (Expires ${member.advisorExpiry})` : ''}`
      ),
    }));
    pushToast(`Invited ${member.name} as ${member.role}.`);
  };

  const updateMemberRole: FarmContextValue['updateMemberRole'] = (
    memberId,
    newRole,
    assignedModule,
    status,
    advisorExpiry
  ) => {
    if (!can('team_manage')) {
      pushToast('Only Owner can modify roles or deactivate members.', 'error');
      return;
    }
    const existing = state.teamMembers.find((m) => m.id === memberId);
    if (!existing) return;

    setState((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m) =>
        m.id === memberId ? { ...m, role: newRole, assignedModule, status, advisorExpiry } : m
      ),
      auditEvents: appendAudit(
        prev,
        `Membership updated: ${existing.name}`,
        'RBAC Policy',
        `${existing.role} (${existing.status})`,
        `${newRole} (${status})`
      ),
    }));
    pushToast(`Updated access for ${existing.name}.`);
  };

  const resetDemoWorkspace = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(DEFAULT_STATE);
    pushToast('Workspace restored to initial baseline.', 'info');
  };

  return (
    <FarmContext.Provider
      value={{
        ...state,
        t,
        activeBatch,
        activeMetrics,
        toasts,
        dismissToast,
        pushToast,
        can,
        setLanguage,
        setActiveRole,
        setSelectedBatchId,
        submitDailyLog,
        correctDailyLog,
        updateAlertStatus,
        addExpense,
        addSale,
        createShed,
        createBatch,
        transitionBatchStatus,
        addVaccinationLog,
        toggleSanitationTask,
        addVisitor,
        checkoutVisitor,
        addHealthEvent,
        createPurchaseOrder,
        addSupplier,
        updateFarmProfile,
        updateNotifications,
        inviteMember,
        updateMemberRole,
        resetDemoWorkspace,
      }}
    >
      {children}
    </FarmContext.Provider>
  );
};

export function useFarm() {
  const ctx = useContext(FarmContext);
  if (!ctx) throw new Error('useFarm must be used inside FarmProvider');
  return ctx;
}
