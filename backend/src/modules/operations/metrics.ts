import type { BatchMetricsDto, AlertSeverity } from './operations.types.js';

export interface MetricsInputLog {
  logDate: string;
  feedKg: number;
  waterLiters: number | null;
  mortalityCount: number;
  cullCount: number;
}

export interface MetricsInputWeight {
  sampleDate: string;
  sampleSize: number;
  avgWeightGrams: number;
  method: string;
}

export interface EvaluatedAlert {
  ruleKey: string;
  ruleVersion: string;
  dedupKey: string;
  title: string;
  titleMr: string;
  severity: AlertSeverity;
  observedValue: string;
  thresholdRule: string;
  comparisonPeriod: string;
  dataConfidence: 'verified' | 'low_confidence';
  missingDataReason: string | null;
  advisoryNextStep: string;
  advisoryNextStepMr: string;
}

export function computeDaysExpected(
  placementDate: string,
  status: 'planned' | 'active' | 'completed' | 'archived',
  completedAt: string | null,
): number {
  if (status === 'planned') return 0;
  const startMs = Date.parse(`${placementDate}T00:00:00Z`);
  if (Number.isNaN(startMs)) return 0;
  const endRef = status === 'completed' || status === 'archived'
    ? (completedAt ? new Date(completedAt) : new Date())
    : new Date();
  const endDayMs = Date.UTC(endRef.getUTCFullYear(), endRef.getUTCMonth(), endRef.getUTCDate());
  if (endDayMs < startMs) return 0;
  return Math.floor((endDayMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

export function computeBatchMetrics(params: {
  openingCount: number;
  closingCount: number | null;
  placementDate: string;
  status: 'planned' | 'active' | 'completed' | 'archived';
  completedAt: string | null;
  logs: MetricsInputLog[];
  weights: MetricsInputWeight[];
}): BatchMetricsDto {
  const { openingCount, closingCount, placementDate, status, completedAt, logs, weights } = params;
  const hasLogs = logs.length > 0;
  const daysExpected = computeDaysExpected(placementDate, status, completedAt);
  const daysRecorded = new Set(logs.map((l) => l.logDate)).size;
  const missingDays = Math.max(0, daysExpected - daysRecorded);
  const lastLogDate = hasLogs ? logs[0]!.logDate : null;

  const dataStatus: BatchMetricsDto['completeness']['dataStatus'] =
    status === 'planned' || daysExpected === 0
      ? 'not_started'
      : !hasLogs
      ? 'no_data'
      : missingDays === 0
      ? 'complete'
      : 'partial';

  const totalMortality = hasLogs ? logs.reduce((s, l) => s + l.mortalityCount, 0) : null;
  const totalCulls = hasLogs ? logs.reduce((s, l) => s + l.cullCount, 0) : null;
  const totalFeedKg = hasLogs ? Number(logs.reduce((s, l) => s + l.feedKg, 0).toFixed(2)) : null;

  const waterLogs = logs.filter((l) => l.waterLiters !== null);
  const avgWaterLitersPerDay =
    waterLogs.length > 0
      ? Number((waterLogs.reduce((s, l) => s + (l.waterLiters ?? 0), 0) / waterLogs.length).toFixed(1))
      : null;

  const estimatedLiveCount =
    status === 'completed' || status === 'archived'
      ? closingCount
      : hasLogs
      ? Math.max(0, openingCount - (totalMortality ?? 0) - (totalCulls ?? 0))
      : openingCount;

  const mortalityPct =
    hasLogs && openingCount > 0
      ? Number((((totalMortality ?? 0) / openingCount) * 100).toFixed(2))
      : null;

  const latestWeight = weights.length > 0
    ? {
        avgWeightGrams: weights[0]!.avgWeightGrams,
        sampleSize: weights[0]!.sampleSize,
        sampleDate: weights[0]!.sampleDate,
        method: weights[0]!.method,
      }
    : null;

  const fcrFormula = 'Total Feed Consumed (kg) ÷ Total Estimated Live Biomass (kg)';
  let fcrValue: number | null = null;
  let fcrStatus: 'calculated' | 'insufficient_data' = 'insufficient_data';
  let fcrReason: string | null = null;

  if (!hasLogs || totalFeedKg === null || totalFeedKg <= 0) {
    fcrReason = 'Missing daily feed consumption records.';
  } else if (!latestWeight || latestWeight.avgWeightGrams <= 0) {
    fcrReason = 'Missing valid bird weight sample.';
  } else if (!estimatedLiveCount || estimatedLiveCount <= 0) {
    fcrReason = 'Estimated live bird count is zero or unavailable.';
  } else {
    const liveBiomassKg = (estimatedLiveCount * latestWeight.avgWeightGrams) / 1000;
    fcrValue = Number((totalFeedKg / liveBiomassKg).toFixed(2));
    fcrStatus = 'calculated';
  }

  return {
    openingCount,
    estimatedLiveCount,
    totalMortality,
    totalCulls,
    mortalityPct,
    mortalityFormula: '(Recorded Cumulative Mortality ÷ Opening Bird Count) × 100',
    totalFeedKg,
    avgWaterLitersPerDay,
    latestWeight,
    fcr: {
      value: fcrValue,
      status: fcrStatus,
      formula: fcrFormula,
      reason: fcrReason,
    },
    completeness: {
      hasDailyLogs: hasLogs,
      daysExpected,
      daysRecorded,
      missingDays,
      lastLogDate,
      dataStatus,
    },
  };
}

/**
 * Explainable, strictly non-diagnostic rule engine (PRD FR-ALERT-01..03).
 * Never diagnoses disease or prescribes medicines/dosages.
 */
export function evaluateBatchAlertRules(params: {
  batchId: string;
  openingCount: number;
  status: 'planned' | 'active' | 'completed' | 'archived';
  logs: MetricsInputLog[];
  missingDays: number;
}): EvaluatedAlert[] {
  const { batchId, openingCount, status, logs, missingDays } = params;
  if (status !== 'active' || openingCount <= 0) return [];

  const alerts: EvaluatedAlert[] = [];
  const sortedLogs = [...logs].sort((a, b) => b.logDate.localeCompare(a.logDate));
  const latest = sortedLogs[0];

  if (latest) {
    const dailyMortalityPct = (latest.mortalityCount / openingCount) * 100;
    if (dailyMortalityPct > 1.5) {
      alerts.push({
        ruleKey: 'HIGH_DAILY_MORTALITY',
        ruleVersion: 'v1.0',
        dedupKey: `HIGH_DAILY_MORTALITY:${batchId}:${latest.logDate}`,
        title: 'Elevated Daily Mortality Observation',
        titleMr: 'वाढत्या दैनिक मरतूकीची नोंद',
        severity: 'high',
        observedValue: `${latest.mortalityCount} birds (${dailyMortalityPct.toFixed(2)}% of opening flock)`,
        thresholdRule: 'Daily mortality > 1.5% of opening count (rule v1.0)',
        comparisonPeriod: latest.logDate,
        dataConfidence: 'verified',
        missingDataReason: null,
        advisoryNextStep:
          'Verify the recorded count, inspect shed ventilation, water supply, and litter condition, and consult a qualified poultry veterinarian if elevated losses continue. This alert is advisory and not a diagnosis.',
        advisoryNextStepMr:
          'नोंदवलेली संख्या तपासा, शेडमधील हवा खेळती आहे का, पाणी व लिटरची स्थिती पहा आणि मरतूक सुरू राहिल्यास पात्र पशुवैद्यकीय डॉक्टरांचा सल्ला घ्या. ही केवळ सल्लागार सूचना आहे, रोगनिदान नाही.',
      });
    }

    const totalMortality = sortedLogs.reduce((s, l) => s + l.mortalityCount, 0);
    const cumulativePct = (totalMortality / openingCount) * 100;
    if (cumulativePct > 5) {
      alerts.push({
        ruleKey: 'HIGH_CUMULATIVE_MORTALITY',
        ruleVersion: 'v1.0',
        dedupKey: `HIGH_CUMULATIVE_MORTALITY:${batchId}`,
        title: 'Cumulative Mortality Threshold Exceeded',
        titleMr: 'एकूण मरतूक मर्यादा ओलांडली',
        severity: 'high',
        observedValue: `${totalMortality} birds (${cumulativePct.toFixed(2)}% cumulative)`,
        thresholdRule: 'Cumulative mortality > 5.0% of opening count (rule v1.0)',
        comparisonPeriod: `${sortedLogs.length} recorded day(s)`,
        dataConfidence: missingDays > 0 ? 'low_confidence' : 'verified',
        missingDataReason: missingDays > 0 ? `${missingDays} expected day(s) have no recorded log.` : null,
        advisoryNextStep:
          'Review historical logs for data-entry accuracy, check bio-security and shed conditions, and share batch history with a qualified veterinarian for professional review.',
        advisoryNextStepMr:
          'जुनी नोंदणी तपासा, जैव-सुरक्षा व शेडची स्थिती पहा आणि पात्र पशुवैद्यकीय तज्ज्ञांशी बॅच इतिहास सामायिक करा.',
      });
    }

    if (sortedLogs.length >= 2) {
      const priorLogs = sortedLogs.slice(1, 4);
      const priorAvg = priorLogs.reduce((s, l) => s + l.feedKg, 0) / priorLogs.length;
      if (priorAvg > 0 && latest.feedKg <= priorAvg * 0.75) {
        const dropPct = ((priorAvg - latest.feedKg) / priorAvg) * 100;
        const lowConf = priorLogs.length < 3;
        alerts.push({
          ruleKey: 'LOW_FEED_INTAKE_DROP',
          ruleVersion: 'v1.0',
          dedupKey: `LOW_FEED_INTAKE_DROP:${batchId}:${latest.logDate}`,
          title: 'Noticeable Drop in Daily Feed Intake',
          titleMr: 'दैनिक खाद्य वापरात घट',
          severity: 'medium',
          observedValue: `${latest.feedKg.toFixed(1)} kg vs ${priorAvg.toFixed(1)} kg prior avg (-${dropPct.toFixed(1)}%)`,
          thresholdRule: 'Daily feed intake drop >= 25% vs prior 3-day average (rule v1.0)',
          comparisonPeriod: `Prior ${priorLogs.length} recorded day(s)`,
          dataConfidence: lowConf ? 'low_confidence' : 'verified',
          missingDataReason: lowConf
            ? `Only ${priorLogs.length} prior day(s) available instead of 3-day baseline.`
            : null,
          advisoryNextStep:
            'Confirm feeder availability, water flow, and scale entry accuracy. Contact a poultry advisor or veterinarian if reduced intake persists.',
          advisoryNextStepMr:
            'फीडरमधील खाद्य, पाण्याचा प्रवाह व वजन नोंदणी अचूक आहे का ते तपासा. घट सुरू राहिल्यास तज्ज्ञांचा सल्ला घ्या.',
        });
      }
    }
  }

  if (missingDays >= 2) {
    alerts.push({
      ruleKey: 'MISSING_DAILY_LOGS',
      ruleVersion: 'v1.0',
      dedupKey: `MISSING_DAILY_LOGS:${batchId}`,
      title: 'Missing Daily Operational Records',
      titleMr: 'दैनिक नोंदी अपूर्ण आहेत',
      severity: 'low',
      observedValue: `${missingDays} day(s) missing`,
      thresholdRule: 'Active batch missing >= 2 daily records (rule v1.0)',
      comparisonPeriod: 'Active batch timeline',
      dataConfidence: 'verified',
      missingDataReason: `${missingDays} expected day(s) without feed/mortality entries.`,
      advisoryNextStep:
        'Record missing daily feed and mortality entries so FCR and health trend indicators remain accurate.',
      advisoryNextStepMr:
        'FCR आणि वाढीचे निर्देशक अचूक राहण्यासाठी अपूर्ण दैनिक खाद्य व मरतूक नोंदी पूर्ण करा.',
    });
  }

  return alerts;
}

export function isWeightOutlier(avgWeightGrams: number, existingWeights: MetricsInputWeight[]): boolean {
  if (existingWeights.length === 0) {
    return avgWeightGrams < 25 || avgWeightGrams > 6000;
  }
  const latestAvg = existingWeights[0]!.avgWeightGrams;
  if (latestAvg <= 0) return false;
  return avgWeightGrams > latestAvg * 2.5 || avgWeightGrams < latestAvg * 0.4;
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
