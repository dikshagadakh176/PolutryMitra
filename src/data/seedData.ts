import {
  AuditEvent,
  Batch,
  BatchAllocation,
  DailyOperationalLog,
  DisinfectantItem,
  ExpenseRecord,
  ExplainableAlert,
  FarmProfile,
  FeedStockItem,
  HealthEvent,
  MedicalStockItem,
  NotificationSettings,
  PurchaseOrder,
  SaleRecord,
  SanitationTask,
  Shed,
  Supplier,
  TeamMember,
  VaccinationLog,
  VisitorLog,
  WeightSample,
} from '../types/poultry';

export const INITIAL_FARM_PROFILE: FarmProfile = {
  id: 'farm-gv-402',
  farmIdCode: 'GV-402',
  name: 'GreenValley Poultry',
  location: 'Sangamner & Pune Rural, Maharashtra, India',
  timezone: '(GMT+05:30) India Standard Time (IST)',
  totalCapacity: '45,000 Broilers',
  marketRatePerKg: 115,
  acceptedTermsVersion: 'Enterprise Data Policy v4.2',
  acceptedTermsAt: '2026-11-15 09:30 IST',
};

export const INITIAL_SHEDS: Shed[] = [
  { id: 'shed-1', name: 'House #1', capacity: 12000, status: 'active', tempC: 26.2, humidityPct: 60, ventilationMode: 'Optimal (Auto)' },
  { id: 'shed-2', name: 'House #2', capacity: 12000, status: 'active', tempC: 27.1, humidityPct: 64, ventilationMode: 'High Fan Alert' },
  { id: 'shed-3', name: 'House #3', capacity: 10500, status: 'active', tempC: 26.5, humidityPct: 62, ventilationMode: 'Optimal (Auto)' },
  { id: 'shed-4', name: 'House #4', capacity: 10500, status: 'active', tempC: 31.2, humidityPct: 58, ventilationMode: 'Cooling Pads Advised' },
];

export const INITIAL_BATCHES: Batch[] = [
  {
    id: 'batch-402',
    code: 'Batch #402',
    shedId: 'shed-3',
    shedName: 'House #3',
    birdType: 'Broiler',
    breed: 'Cobb 500',
    placementDate: '2026-11-23',
    targetHarvestDay: 42,
    openingCount: 4600,
    status: 'active',
    phase: 'Grower',
    currentDay: 24,
    tempC: 26.5,
    humidityPct: 62,
    ventilationStatus: 'Optimal (Auto)',
  },
  {
    id: 'batch-401',
    code: 'Batch #401',
    shedId: 'shed-1',
    shedName: 'House #1',
    birdType: 'Broiler',
    breed: 'Cobb 500',
    placementDate: '2026-09-25',
    targetHarvestDay: 42,
    openingCount: 4400,
    closingCount: 4312,
    status: 'completed',
    phase: 'Finisher',
    currentDay: 42,
    tempC: 25.8,
    humidityPct: 59,
    ventilationStatus: 'Completed',
  },
];

// Generate realistic 24-day series for Batch #402 so totals align closely with Stitch figures:
// Total mortality = 76, Total culls = 24 -> 100 losses (2.17% of 4600, 4500 live)
// Total feed = ~7,634 kg -> FCR ~ 1.42 with avg weight 1,240g -> biomass ~5580kg - 193kg opening = ~5387kg gain
export const INITIAL_DAILY_LOGS: DailyOperationalLog[] = (() => {
  const logs: DailyOperationalLog[] = [];
  const startDate = new Date('2026-11-23');
  const feedSchedule = [
    95, 110, 128, 145, 165, 185, 205,
    225, 245, 265, 285, 305, 325, 345,
    360, 375, 390, 405, 420, 435, 450,
    465, 479, 485,
  ];
  const mortSchedule = [
    4, 3, 2, 3, 2, 2, 3,
    4, 3, 2, 4, 3, 2, 3,
    4, 3, 4, 5, 3, 4, 4,
    3, 4, 2,
  ]; // sum = 76
  const cullSchedule = [
    1, 1, 0, 1, 1, 0, 1,
    1, 1, 1, 1, 0, 1, 1,
    1, 1, 2, 1, 1, 2, 1,
    1, 2, 1,
  ]; // sum = 24

  for (let i = 0; i < 24; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const iso = d.toISOString().split('T')[0];
    const dayNum = i + 1;
    // Leave Day 19 water null deliberately so PRD FR-OPS-08 missing-data rule is visibly demonstrated!
    const waterLiters = dayNum === 19 ? null : Math.round(feedSchedule[i] * 2.1 + 120);
    logs.push({
      id: `log-402-${dayNum}`,
      idempotencyKey: `seed-402-day-${dayNum}`,
      batchId: 'batch-402',
      dayNumber: dayNum,
      date: iso,
      mortalityCount: mortSchedule[i],
      cullCount: cullSchedule[i],
      feedKg: feedSchedule[i],
      feedBags: Math.round((feedSchedule[i] / 50) * 10) / 10,
      waterLiters,
      notes:
        dayNum === 24
          ? 'पक्षी सक्रिय आहेत. दाणा आणि पाणी वेळच्या वेळी घेतले.'
          : 'Routine shed inspection completed. Feed and water intake normal.',
      createdBy: 'Rajesh Patil (Manager)',
      createdAt: `${iso} 08:15 IST`,
      corrections: [],
    });
  }

  // Batch #401 summary log entries for fair comparison
  const b401Days = [7, 14, 21, 28, 35, 42];
  const b401Feeds = [1250, 1840, 2420, 3150, 3680, 4120];
  const b401Morts = [18, 16, 15, 14, 13, 12]; // sum = 88 -> 4312 live
  b401Days.forEach((dayNum, idx) => {
    logs.push({
      id: `log-401-${dayNum}`,
      idempotencyKey: `seed-401-day-${dayNum}`,
      batchId: 'batch-401',
      dayNumber: dayNum,
      date: `2026-10-${String(dayNum).padStart(2, '0')}`,
      mortalityCount: b401Morts[idx],
      cullCount: 0,
      feedKg: b401Feeds[idx],
      feedBags: Math.round(b401Feeds[idx] / 50),
      waterLiters: b401Feeds[idx] * 2,
      notes: 'Historical archived weekly summary entry.',
      createdBy: 'Anant Shinde (Owner)',
      createdAt: '2026-11-06 18:00 IST',
      corrections: [],
    });
  });

  return logs;
})();

export const INITIAL_WEIGHT_SAMPLES: WeightSample[] = [
  { id: 'ws-402-24', batchId: 'batch-402', dayNumber: 24, date: '2026-12-17', time: '07:00 AM', sampleSize: 150, avgWeightGrams: 1240, method: 'Digital Hanging Scale (3 Zones)', recordedBy: 'Rajesh Patil' },
  { id: 'ws-402-21', batchId: 'batch-402', dayNumber: 21, date: '2026-12-14', time: '07:10 AM', sampleSize: 120, avgWeightGrams: 985, method: 'Digital Hanging Scale', recordedBy: 'Rajesh Patil' },
  { id: 'ws-402-14', batchId: 'batch-402', dayNumber: 14, date: '2026-12-07', time: '07:05 AM', sampleSize: 120, avgWeightGrams: 495, method: 'Digital Hanging Scale', recordedBy: 'Rajesh Patil' },
  { id: 'ws-402-7', batchId: 'batch-402', dayNumber: 7, date: '2026-11-30', time: '07:00 AM', sampleSize: 100, avgWeightGrams: 185, method: 'Tray Scale', recordedBy: 'Santosh Kale' },
  { id: 'ws-401-42', batchId: 'batch-401', dayNumber: 42, date: '2026-11-06', time: '06:45 AM', sampleSize: 200, avgWeightGrams: 2620, method: 'Dispatch Weighbridge', recordedBy: 'Anant Shinde' },
];

export const INITIAL_ALERTS: ExplainableAlert[] = [
  {
    id: 'alert-ammonia-402',
    batchId: 'batch-402',
    shedName: 'Shed 3 / House #2',
    title: 'Rule Triggered: Ammonia Level Spike',
    titleMr: 'नियम सूचना: अमोनिया पातळीत वाढ',
    severity: 'high',
    observedValue: '24.5 ppm (recorded at 04:30 AM)',
    thresholdRule: 'Ammonia > 20.0 ppm sustained for > 30 mins during Grower phase',
    ruleVersion: 'Rule Engine v1.4 (Non-Diagnostic Advisory)',
    comparisonPeriod: 'Trailing 48-hour shed baseline (avg 11.2 ppm)',
    dataConfidence: 'verified',
    advisoryNextStep:
      'Safe veterinary escalation advised: Inspect exhaust ventilation fans, check drinker lines for leaks, and assess litter moisture immediately. Do not administer medication without qualified veterinary consultation.',
    advisoryNextStepMr:
      'सल्ला: वेंटिलेशन पंखे तपासा, पिण्याच्या पाण्याची गळती पहा आणि तज्ज्ञ पशुवैद्यकीय डॉक्टरांशी संपर्क साधा.',
    triggeredAt: 'Today, 04:30 AM IST',
    status: 'open',
  },
  {
    id: 'alert-thermal-402',
    batchId: 'batch-402',
    shedName: 'House #4',
    title: 'Thermal Fluctuation Warning',
    titleMr: 'तापमान चढ-उतार इशारा',
    severity: 'medium',
    observedValue: '31.2°C (Day 24 Grower target: 25.0–27.5°C)',
    thresholdRule: 'Shed temperature > +1.5°C above age-adjusted target range',
    ruleVersion: 'Rule Engine v1.4 (Non-Diagnostic Advisory)',
    comparisonPeriod: 'Previous 7-day daytime peak (28.1°C)',
    dataConfidence: 'verified',
    advisoryNextStep:
      'Inspect evaporative cooling pads and verify water circulation pump status. Contact farm supervisor or veterinary advisor if panting behavior is observed.',
    advisoryNextStepMr:
      'कूलिंग पॅड आणि पाण्याचा पंप तपासा. पक्ष्यांना उष्णतेचा त्रास जाणवल्यास डॉक्टरांचा सल्ला घ्या.',
    triggeredAt: 'Today, 11:15 AM IST',
    status: 'open',
  },
];

export const INITIAL_EXPENSES: ExpenseRecord[] = [
  { id: 'exp-1', batchId: 'batch-402', category: 'Chick Placement', description: '4,600 Cobb 500 Day-Old Chicks @ ₹40', amountInr: 184000, date: '2026-11-23', createdBy: 'Anant Shinde', includedInGross: true },
  { id: 'exp-2', batchId: 'batch-402', category: 'Feed', description: 'Starter & Grower Feed Cumulative Allocation', amountInr: 412000, date: '2026-12-15', createdBy: 'Rajesh Patil', includedInGross: true },
  { id: 'exp-3', batchId: 'batch-402', category: 'Medicine & Vaccines', description: 'ND (B1), IB Vaccines & Vitamin Prophylaxis', amountInr: 32500, date: '2026-12-10', createdBy: 'Rajesh Patil', includedInGross: true },
  { id: 'exp-4', batchId: 'batch-402', category: 'Utilities', description: 'Brooding Gas, Electricity & Litter Husk', amountInr: 28000, date: '2026-12-14', createdBy: 'Anant Shinde', includedInGross: true },
  { id: 'exp-401-1', batchId: 'batch-401', category: 'Chick Placement', description: '4,400 Cobb 500 Chicks', amountInr: 171600, date: '2026-09-25', createdBy: 'Anant Shinde', includedInGross: true },
  { id: 'exp-401-2', batchId: 'batch-401', category: 'Feed', description: 'Full Cycle Feed (Starter + Grower + Finisher)', amountInr: 720000, date: '2026-11-05', createdBy: 'Anant Shinde', includedInGross: true },
];

export const INITIAL_SALES: SaleRecord[] = [
  { id: 'sale-401-1', batchId: 'batch-401', buyerName: 'Sahyadri Poultry Traders (Pune)', quantityBirds: 4312, totalWeightKg: 11297, unitPriceInr: 112, totalAmountInr: 1265264, date: '2026-11-06', isPartial: false, createdBy: 'Anant Shinde' },
];

export const INITIAL_VACCINATIONS: VaccinationLog[] = [
  { id: 'vax-1', batchId: 'batch-402', shedLabel: 'House #1', productName: 'Newcastle Disease (B1)', scheduledDate: '2026-11-30', status: 'Completed', responsiblePerson: 'Rajesh Patil', notes: 'Eye drop administration logged; cold-chain verified.' },
  { id: 'vax-2', batchId: 'batch-402', shedLabel: 'House #2', productName: 'Infectious Bronchitis', scheduledDate: '2026-12-20', status: 'Upcoming', responsiblePerson: 'Dr. Ramesh Deshmukh', notes: 'Scheduled morning drinking water administration.' },
  { id: 'vax-3', batchId: 'batch-402', shedLabel: 'House #3 & #4', productName: 'Vitamin Complex Prophylaxis', scheduledDate: 'Today', status: 'In Progress', responsiblePerson: 'Santosh Kale', notes: 'Historical supplementation record only.' },
];

export const INITIAL_SANITATION: SanitationTask[] = [
  { id: 'san-1', title: 'Footbath disinfection & replenishment at Gate A', scheduleNote: 'Completed at 06:00 AM by Farm Crew', completed: true, completedAt: '06:00 AM', completedBy: 'Santosh Kale' },
  { id: 'san-2', title: 'Perimeter wild bird netting inspection', scheduleNote: 'Completed at 07:30 AM', completed: true, completedAt: '07:30 AM', completedBy: 'Rajesh Patil' },
  { id: 'san-3', title: 'UV Sterilization cycle for feed delivery lock', scheduleNote: 'Scheduled for 02:00 PM', completed: false },
];

export const INITIAL_VISITORS: VisitorLog[] = [
  { id: 'vis-1', name: 'Mark R.', roleOrCompany: 'Feed Delivery Driver', vehicleNumber: 'MH-17-KA-8821', checkedInAt: '09:15 AM', status: 'On Site', sanitized: true },
  { id: 'vis-2', name: 'ElectroCorp Maintenance Team', roleOrCompany: 'Ventilation Service', vehicleNumber: 'MH-12-EQ-4109', checkedInAt: '10:00 AM', checkedOutAt: '11:30 AM', status: 'Departed', sanitized: true },
];

export const INITIAL_HEALTH_EVENTS: HealthEvent[] = [
  { id: 'he-1', batchId: 'batch-402', shedLabel: 'House #2', category: 'Mortality', severity: 'Medium', summary: 'House #2 — Daily Count: 4 birds', details: 'Logged by Supervisor · Non-diagnostic natural culling', recordedBy: 'Rajesh Patil', timestamp: 'Yesterday, 08:00 AM' },
  { id: 'he-2', batchId: 'batch-402', shedLabel: 'House #1', category: 'Mortality', severity: 'Low', summary: 'House #1 — Daily Count: 1 bird', details: 'Logged by Supervisor · Normal baseline', recordedBy: 'Santosh Kale', timestamp: 'Dec 15, 08:00 AM' },
];

export const INITIAL_FEED_STOCK: FeedStockItem[] = [
  { id: 'fs-1', name: 'Starter Feed (Crumbles)', subLabel: 'Silo Compartment A1', bagsRemaining: 142, bagCapacityMax: 167, reorderThresholdPct: 20, batchTag: 'Batch #S-08', siloName: 'Silo A' },
  { id: 'fs-2', name: 'Grower Feed (Pellets)', subLabel: 'Silo Compartment B2', bagsRemaining: 18, bagCapacityMax: 128, reorderThresholdPct: 20, batchTag: 'Batch #B-12', siloName: 'Silo B' },
  { id: 'fs-3', name: 'Finisher Feed (High Energy)', subLabel: 'Silo Compartment C1', bagsRemaining: 94, bagCapacityMax: 138, reorderThresholdPct: 20, batchTag: 'Batch #F-04', siloName: 'Silo C' },
];

export const INITIAL_MEDICAL_STOCK: MedicalStockItem[] = [
  { id: 'med-1', name: 'Newcastle Disease Vaccine', category: 'Live Virus', stockDisplay: '450 Doses', status: 'Safe (Cold Storage)' },
  { id: 'med-2', name: 'Enrofloxacin Oral Solution', category: 'Veterinary Stock', stockDisplay: '12 Liters', status: 'Optimal' },
  { id: 'med-3', name: 'Vitamin B-Complex + Electrolytes', category: 'Supplement', stockDisplay: '8 Packets', status: 'Low Stock' },
];

export const INITIAL_DISINFECTANTS: DisinfectantItem[] = [
  { id: 'dis-1', name: 'Chlorine Dioxide Solution', concentration: '10% Stabilized', availableVolume: '35 Liters', status: 'Optimal' },
  { id: 'dis-2', name: 'Hydrogen Peroxide Sanitizer', concentration: '35% Food Grade', availableVolume: '18 Liters', status: 'Optimal' },
  { id: 'dis-3', name: 'Iodophor Sanitizing Agent', concentration: '1.75% Iodine', availableVolume: '4 Liters', status: 'Re-order' },
];

export const INITIAL_PURCHASE_ORDERS: PurchaseOrder[] = [
  { id: 'po-1', supplierName: 'AgriFeed Corp', itemSummary: '50x Finisher Bags', quantityDisplay: '2,500 kg', orderDate: 'Dec 12', status: 'Delivered' },
  { id: 'po-2', supplierName: 'VaxCare Labs', itemSummary: 'ND+IB Live Vaccine', quantityDisplay: '5,000 Doses', orderDate: 'Dec 14', status: 'In Transit' },
  { id: 'po-3', supplierName: 'BioClean Solutions', itemSummary: 'Quaternary Disinfectant', quantityDisplay: '40 Liters', orderDate: 'Dec 08', status: 'Delivered' },
];

export const INITIAL_SUPPLIERS: Supplier[] = [
  { id: 'sup-1', name: 'AgriFeed Corp', specialty: 'Primary Feed Supplier', slaNote: '99% On-time', verified: true, logoType: 'feed' },
  { id: 'sup-2', name: 'VaxCare Labs', specialty: 'Cold-Chain Vaccines', slaNote: '24h SLA', verified: true, logoType: 'vax' },
];

export const INITIAL_ALLOCATIONS: BatchAllocation[] = [
  { id: 'alloc-1', houseLabel: 'House #3 — Broiler Batch #402', batchCode: 'Batch #402', assignedFeed: 'Grower Pellets', rateNote: '10 bags/day', status: 'Active' },
  { id: 'alloc-2', houseLabel: 'House #1 — Broiler Batch #401', batchCode: 'Batch #401', assignedFeed: 'Finisher High Energy', rateNote: 'Archived Cycle', status: 'Paused' },
];

export const INITIAL_TEAM: TeamMember[] = [
  { id: 'usr-1', name: 'Anant Shinde', initials: 'AS', email: 'anant@greenvalley.ag', role: 'Owner', assignedModule: 'Full Ecosystem Access', status: 'Active' },
  { id: 'usr-2', name: 'Rajesh Patil', initials: 'RP', email: 'rajesh@greenvalley.ag', role: 'Manager', assignedModule: 'Analytics, Daily Ops & Inventory', status: 'Active' },
  { id: 'usr-3', name: 'Santosh Kale', initials: 'SK', email: 'santosh@greenvalley.ag', role: 'Worker', assignedModule: 'Assigned Bio-Security & Feeding Logs', status: 'Active' },
  { id: 'usr-4', name: 'Dr. Ramesh Deshmukh', initials: 'DR', email: 'dr.ramesh@vetcare.in', role: 'Advisor', assignedModule: 'Scoped Health Telemetry & Audit Logs', status: 'Active', advisorExpiry: '2027-01-31' },
];

export const INITIAL_NOTIFICATIONS: NotificationSettings = {
  criticalBioSecurity: true,
  feedWaterThresholds: true,
  aiHealthPredictions: false, // Gated per PRD FR-ALERT-06
};

export const INITIAL_AUDIT_EVENTS: AuditEvent[] = [
  {
    id: 'aud-1',
    actor: 'Anant Shinde',
    actorRole: 'Owner',
    action: 'Role updated: Santosh Kale',
    targetEntity: 'Farm Membership',
    oldValue: 'Pending Invite',
    newValue: 'Worker (Assigned Forms)',
    reason: 'New shed operator onboarding',
    timestamp: '2 hours ago',
  },
  {
    id: 'aud-2',
    actor: 'Rajesh Patil',
    actorRole: 'Manager',
    action: 'Batch #402 Threshold Modified',
    targetEntity: 'Alert Rules v1.4',
    oldValue: 'Temp > 30°C',
    newValue: 'Temp > 29.5°C',
    reason: 'Grower phase heat-stress safety margin',
    timestamp: 'Yesterday, 06:40 PM',
  },
];
