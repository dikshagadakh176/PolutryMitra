export type NavTab = 'dashboard' | 'analytics' | 'biosecurity' | 'inventory' | 'settings';

export type Language = 'en' | 'mr';

export type RoleType = 'Owner' | 'Manager' | 'Worker' | 'Advisor';

export type BatchStatus = 'planned' | 'active' | 'completed' | 'archived';

export type AlertStatus = 'open' | 'acknowledged' | 'actioned' | 'dismissed';

export type AlertSeverity = 'high' | 'medium' | 'low';

export interface FarmProfile {
  id: string;
  farmIdCode: string;
  name: string;
  location: string;
  timezone: string;
  totalCapacity: string;
  marketRatePerKg: number;
  acceptedTermsVersion: string;
  acceptedTermsAt: string;
}

export interface Shed {
  id: string;
  name: string;
  capacity: number;
  status: 'active' | 'inactive';
  tempC: number;
  humidityPct: number;
  ventilationMode: string;
}

export interface Batch {
  id: string;
  code: string;
  shedId: string;
  shedName: string;
  birdType: 'Broiler' | 'Layer';
  breed: string;
  placementDate: string;
  targetHarvestDay: number;
  openingCount: number;
  closingCount?: number;
  closingExceptionNote?: string;
  status: BatchStatus;
  phase: 'Starter' | 'Grower' | 'Finisher';
  currentDay: number;
  tempC: number;
  humidityPct: number;
  ventilationStatus: string;
}

export interface RecordCorrection {
  id: string;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  actor: string;
  timestamp: string;
}

export interface DailyOperationalLog {
  id: string;
  idempotencyKey: string;
  batchId: string;
  dayNumber: number;
  date: string;
  mortalityCount: number;
  cullCount: number;
  feedKg: number;
  feedBags: number;
  waterLiters?: number | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  corrections: RecordCorrection[];
}

export interface WeightSample {
  id: string;
  batchId: string;
  dayNumber: number;
  date: string;
  time: string;
  sampleSize: number;
  avgWeightGrams: number;
  method: string;
  recordedBy: string;
}

export interface ExplainableAlert {
  id: string;
  batchId: string;
  shedName: string;
  title: string;
  titleMr: string;
  severity: AlertSeverity;
  observedValue: string;
  thresholdRule: string;
  ruleVersion: string;
  comparisonPeriod: string;
  dataConfidence: 'verified' | 'low_confidence';
  missingDataReason?: string;
  advisoryNextStep: string;
  advisoryNextStepMr: string;
  triggeredAt: string;
  status: AlertStatus;
  actionedBy?: string;
  actionedAt?: string;
  actionNote?: string;
}

export interface ExpenseRecord {
  id: string;
  batchId: string;
  category: 'Chick Placement' | 'Feed' | 'Medicine & Vaccines' | 'Utilities' | 'Other';
  description: string;
  amountInr: number;
  date: string;
  createdBy: string;
  includedInGross: boolean;
}

export interface SaleRecord {
  id: string;
  batchId: string;
  buyerName: string;
  quantityBirds: number;
  totalWeightKg: number;
  unitPriceInr: number;
  totalAmountInr: number;
  date: string;
  isPartial: boolean;
  createdBy: string;
}

export interface VaccinationLog {
  id: string;
  batchId: string;
  shedLabel: string;
  productName: string;
  scheduledDate: string;
  status: 'Completed' | 'Upcoming' | 'In Progress';
  responsiblePerson: string;
  notes: string;
}

export interface SanitationTask {
  id: string;
  title: string;
  scheduleNote: string;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
}

export interface VisitorLog {
  id: string;
  name: string;
  roleOrCompany: string;
  vehicleNumber: string;
  checkedInAt: string;
  checkedOutAt?: string;
  status: 'On Site' | 'Departed';
  sanitized: boolean;
}

export interface HealthEvent {
  id: string;
  batchId: string;
  shedLabel: string;
  category: 'Mortality' | 'Behavior' | 'Environment' | 'Bio-Security';
  severity: 'High' | 'Medium' | 'Low';
  summary: string;
  details: string;
  recordedBy: string;
  timestamp: string;
}

export interface FeedStockItem {
  id: string;
  name: string;
  subLabel: string;
  bagsRemaining: number;
  bagCapacityMax: number;
  reorderThresholdPct: number;
  batchTag: string;
  siloName: string;
}

export interface MedicalStockItem {
  id: string;
  name: string;
  category: string;
  stockDisplay: string;
  status: 'Safe (Cold Storage)' | 'Optimal' | 'Low Stock';
}

export interface DisinfectantItem {
  id: string;
  name: string;
  concentration: string;
  availableVolume: string;
  status: 'Optimal' | 'Re-order';
}

export interface PurchaseOrder {
  id: string;
  supplierName: string;
  itemSummary: string;
  quantityDisplay: string;
  orderDate: string;
  status: 'Delivered' | 'In Transit' | 'Ordered';
}

export interface Supplier {
  id: string;
  name: string;
  specialty: string;
  slaNote: string;
  verified: boolean;
  logoType: 'feed' | 'vax' | 'clean';
}

export interface BatchAllocation {
  id: string;
  houseLabel: string;
  batchCode: string;
  assignedFeed: string;
  rateNote: string;
  status: 'Active' | 'Paused';
}

export interface TeamMember {
  id: string;
  name: string;
  initials: string;
  email: string;
  role: RoleType;
  assignedModule: string;
  status: 'Active' | 'Deactivated';
  advisorExpiry?: string;
}

export interface NotificationSettings {
  criticalBioSecurity: boolean; // Locked true per PRD FR-NOT-02
  feedWaterThresholds: boolean;
  aiHealthPredictions: boolean; // Feature-flagged off by default per PRD FR-ALERT-06
}

export interface AuditEvent {
  id: string;
  actor: string;
  actorRole: RoleType;
  action: string;
  targetEntity: string;
  oldValue?: string;
  newValue?: string;
  reason?: string;
  timestamp: string;
}
