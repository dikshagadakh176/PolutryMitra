import {
  Batch,
  DailyOperationalLog,
  ExpenseRecord,
  SaleRecord,
  WeightSample,
} from '../types/poultry';

export interface BatchComputedMetrics {
  totalMortality: number;
  totalCulls: number;
  estimatedLiveCount: number;
  mortalityRatePct: number | null;
  mortalityFormulaNote: string;
  totalFeedKg: number;
  latestWeightSample: WeightSample | null;
  avgWeightGrams: number | null;
  fcrValue: number | null;
  fcrStatus: 'valid' | 'insufficient_data';
  fcrFormulaNote: string;
  completenessPct: number;
  missingMetricDays: { day: number; date: string; missingFields: string[] }[];
  recordedExpensesInr: number;
  recordedRevenueInr: number;
  projectedLiveRevenueInr: number;
  effectiveRevenueInr: number;
  estimatedGrossResultInr: number;
  grossMarginPct: number;
  includedCostCategories: string[];
  missingCostCategories: string[];
}

export function computeBatchMetrics(
  batch: Batch,
  logs: DailyOperationalLog[],
  samples: WeightSample[],
  expenses: ExpenseRecord[],
  sales: SaleRecord[],
  marketRatePerKg: number
): BatchComputedMetrics {
  const batchLogs = logs
    .filter((l) => l.batchId === batch.id)
    .sort((a, b) => a.dayNumber - b.dayNumber);
  const batchSamples = samples
    .filter((s) => s.batchId === batch.id)
    .sort((a, b) => b.dayNumber - a.dayNumber);
  const batchExpenses = expenses.filter((e) => e.batchId === batch.id);
  const batchSales = sales.filter((s) => s.batchId === batch.id);

  const totalMortality = batchLogs.reduce((sum, l) => sum + l.mortalityCount, 0);
  const totalCulls = batchLogs.reduce((sum, l) => sum + l.cullCount, 0);
  const estimatedLiveCount = Math.max(0, batch.openingCount - totalMortality - totalCulls);

  // FR-MET-01: Mortality % = (Total mortality + culls or period losses) / Opening count * 100
  const mortalityRatePct =
    batch.openingCount > 0
      ? Number((((totalMortality + totalCulls) / batch.openingCount) * 100).toFixed(2))
      : null;

  const mortalityFormulaNote = `Denominator rule: (${totalMortality} mortality + ${totalCulls} culls) ÷ ${batch.openingCount.toLocaleString('en-IN')} initial placed birds × 100`;

  const totalFeedKg = Number(
    batchLogs.reduce((sum, l) => sum + l.feedKg, 0).toFixed(1)
  );

  // FR-MET-02: Average sampled weight traceable to sample records
  const validSamples = batchSamples.filter((s) => s.sampleSize > 0 && s.avgWeightGrams > 0);
  const latestWeightSample = validSamples.length > 0 ? validSamples[0] : null;
  const avgWeightGrams = latestWeightSample ? latestWeightSample.avgWeightGrams : null;

  // FR-MET-03: FCR only calculated when required feed and live-weight gain are available
  // Opening chick weight assumed 42g per chick if sample exists
  let fcrValue: number | null = null;
  let fcrStatus: 'valid' | 'insufficient_data' = 'insufficient_data';
  let fcrFormulaNote =
    'Insufficient data: requires both recorded feed consumption and at least one valid bird weight sample.';

  if (totalFeedKg > 0 && avgWeightGrams !== null && estimatedLiveCount > 0) {
    const openingWeightKg = (batch.openingCount * 42) / 1000;
    const currentBiomassKg = (estimatedLiveCount * avgWeightGrams) / 1000;
    const netLiveWeightGainKg = currentBiomassKg - openingWeightKg;

    if (netLiveWeightGainKg > 0) {
      fcrValue = Number((totalFeedKg / netLiveWeightGainKg).toFixed(2));
      fcrStatus = 'valid';
      fcrFormulaNote = `FCR = ${totalFeedKg.toLocaleString('en-IN')} kg feed ÷ ${Math.round(
        netLiveWeightGainKg
      ).toLocaleString('en-IN')} kg net live-weight gain`;
    }
  }

  // FR-OPS-08: Missing daily entries & data completeness (never treat missing as zero)
  const expectedDays = Math.max(1, batch.currentDay);
  const missingMetricDays: { day: number; date: string; missingFields: string[] }[] = [];
  let capturedWaterDays = 0;

  for (const log of batchLogs) {
    const missingFields: string[] = [];
    if (log.waterLiters === null || log.waterLiters === undefined) {
      missingFields.push('Water (L)');
    } else {
      capturedWaterDays += 1;
    }
    if (missingFields.length > 0) {
      missingMetricDays.push({
        day: log.dayNumber,
        date: log.date,
        missingFields,
      });
    }
  }

  const loggedDayCount = batchLogs.length;
  const totalSlots = expectedDays * 3; // feed, mortality, water
  const filledSlots = loggedDayCount * 2 + capturedWaterDays;
  const completenessPct = Math.min(100, Math.round((filledSlots / totalSlots) * 100));

  // FR-FIN-03: Financials - distinguish recorded costs & projected/recorded revenue
  const recordedExpensesInr = batchExpenses.reduce((sum, e) => sum + e.amountInr, 0);
  const recordedRevenueInr = batchSales.reduce((sum, s) => sum + s.totalAmountInr, 0);

  const projectedLiveWeightKg =
    avgWeightGrams !== null ? (estimatedLiveCount * avgWeightGrams) / 1000 : 0;
  const projectedLiveRevenueInr =
    recordedRevenueInr > 0
      ? recordedRevenueInr
      : Math.round(projectedLiveWeightKg * marketRatePerKg);

  const effectiveRevenueInr =
    recordedRevenueInr > 0 ? recordedRevenueInr : projectedLiveRevenueInr;
  const estimatedGrossResultInr = effectiveRevenueInr - recordedExpensesInr;
  const grossMarginPct =
    effectiveRevenueInr > 0
      ? Number(((estimatedGrossResultInr / effectiveRevenueInr) * 100).toFixed(1))
      : 0;

  const allCategories = ['Chick Placement', 'Feed', 'Medicine & Vaccines', 'Utilities'];
  const includedCostCategories = Array.from(new Set(batchExpenses.map((e) => e.category)));
  const missingCostCategories = allCategories.filter(
    (c) => !includedCostCategories.includes(c as ExpenseRecord['category'])
  );

  return {
    totalMortality,
    totalCulls,
    estimatedLiveCount,
    mortalityRatePct,
    mortalityFormulaNote,
    totalFeedKg,
    latestWeightSample,
    avgWeightGrams,
    fcrValue,
    fcrStatus,
    fcrFormulaNote,
    completenessPct,
    missingMetricDays,
    recordedExpensesInr,
    recordedRevenueInr,
    projectedLiveRevenueInr,
    effectiveRevenueInr,
    estimatedGrossResultInr,
    grossMarginPct,
    includedCostCategories,
    missingCostCategories,
  };
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(2)} Lakh`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export function downloadCsvReport(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
