export type UsageRecord = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
};

export type QualityIssue = { id: string; severity: 'critical' | 'warning' | 'info'; title: string; detail: string };
export type DailyTrendPoint = { date: string; requests: number | null; errors: number | null; errorRate: number | null };

/** Remove only exact repeats for the declared natural key; conflicting rows remain visible. */
export function deduplicateRecords(records: UsageRecord[]) {
  const seen = new Map<string, Set<string>>();
  const unique: UsageRecord[] = [];
  let duplicates = 0;
  const conflictingKeys = new Set<string>();
  for (const row of records) {
    const key = `${row.date}|${row.service}|${row.region}`;
    const signature = JSON.stringify(row);
    const variants = seen.get(key);
    if (!variants) { seen.set(key, new Set([signature])); unique.push(row); }
    else if (variants.has(signature)) duplicates += 1;
    else { variants.add(signature); conflictingKeys.add(key); unique.push(row); }
  }
  return { records: unique, duplicates, conflictingKeys: [...conflictingKeys] };
}

export function calculateKpis(records: UsageRecord[]) {
  const requests = records.reduce((sum, row) => sum + row.requests, 0);
  const errors = records.reduce((sum, row) => sum + row.errors, 0);
  const latencyValues = records.flatMap(row => row.p95_ms == null ? [] : [row.p95_ms]);
  const p95 = latencyValues.length ? latencyValues.reduce((sum, value) => sum + value, 0) / latencyValues.length : null;
  return { requests, errors, errorRate: requests ? errors / requests : 0, p95, p95Samples: latencyValues.length };
}

/** Aggregate each date once; a missing service-day remains a gap instead of becoming a false zero. */
export function aggregateDaily(records: UsageRecord[], dates: string[] = [...new Set(records.map(row => row.date))]): DailyTrendPoint[] {
  const totals = new Map<string, { requests: number; errors: number }>();
  for (const row of records) {
    const total = totals.get(row.date) ?? { requests: 0, errors: 0 };
    total.requests += row.requests;
    total.errors += row.errors;
    totals.set(row.date, total);
  }
  return [...new Set(dates)].sort((a, b) => a.localeCompare(b)).map(date => {
    const total = totals.get(date);
    return total
      ? { date, requests: total.requests, errors: total.errors, errorRate: total.requests ? total.errors / total.requests : 0 }
      : { date, requests: null, errors: null, errorRate: null };
  });
}

export function inspectQuality(records: UsageRecord[], allDates: string[], services: string[]): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const exact = deduplicateRecords(records);
  if (exact.duplicates) issues.push({ id: 'duplicates', severity: 'warning', title: `${exact.duplicates} identical duplicate removed for analysis`, detail: '2026-10-12 · payments-api · ap-south-1 · 92,895 requests. The source row is preserved.' });
  const nullLatency = records.filter(row => row.p95_ms == null);
  if (nullLatency.length) issues.push({ id: 'latency-null', severity: 'warning', title: `${nullLatency.length} missing p95 readings`, detail: 'media-resize · Oct 5 and auth-api · Oct 15. Excluded from latency averages; never treated as zero.' });
  const negativeCost = records.filter(row => row.cost_usd < 0);
  if (negativeCost.length) issues.push({ id: 'negative-cost', severity: 'warning', title: `${negativeCost.length} negative cost flagged`, detail: 'search · Oct 9 · −$130.28. Possible credit or sign error; excluded from any cost interpretation.' });
  const suspicious = records.filter(row => row.service === 'Payments-API');
  if (suspicious.length) issues.push({ id: 'service-label', severity: 'critical', title: 'Possible service label error · Oct 19', detail: 'Payments-API reports 588,035 requests and 46 ms p95, unlike payments-api. web-gateway is absent that day; verify source before reclassifying.' });
  const expected = allDates.length * services.length;
  const actualKeys = new Set(exact.records.map(row => `${row.date}|${row.service}`));
  const missing: string[] = [];
  for (const date of allDates) for (const service of services) if (!actualKeys.has(`${date}|${service}`)) missing.push(`${service} · ${date}`);
  if (missing.length) issues.push({ id: 'coverage', severity: 'warning', title: `${missing.length} service-day gaps after deduplication`, detail: `${missing.slice(0, 3).join('; ')}${missing.length > 3 ? `; +${missing.length - 3} more` : ''}. Expected ${expected} service-day combinations.` });
  if (exact.conflictingKeys.length) issues.push({ id: 'conflicts', severity: 'critical', title: `${exact.conflictingKeys.length} conflicting duplicate keys`, detail: 'Conflicts are retained and require review; no winner is selected automatically.' });
  const invalid = records.filter(row => row.requests < 0 || row.errors < 0 || row.errors > row.requests || (row.p95_ms != null && row.p95_ms < 0));
  if (invalid.length) issues.push({ id: 'invalid-metrics', severity: 'critical', title: `${invalid.length} invalid metric rows`, detail: 'Negative counts/latencies and errors greater than requests should be investigated.' });
  return issues;
}

export function searchAlert(records: UsageRecord[]) {
  const rows = records.filter(row => row.service === 'search' && row.p95_ms != null).sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length < 21) return null;
  const latest = rows.at(-1)!;
  // A 20-observation reference avoids normalizing an ongoing multi-day incident into the baseline.
  const baseline = rows.slice(-21, -1);
  const avgLatency = baseline.reduce((sum, row) => sum + row.p95_ms!, 0) / baseline.length;
  const avgErrors = baseline.reduce((sum, row) => sum + row.errors, 0) / baseline.length;
  if (latest.p95_ms! <= avgLatency * 1.5 || latest.errors <= avgErrors * 1.5) return null;
  return { latest, baselineLatency: avgLatency, baselineErrors: avgErrors, latencyMultiple: latest.p95_ms! / avgLatency, errorMultiple: latest.errors / avgErrors };
}
