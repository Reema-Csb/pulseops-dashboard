import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { aggregateDaily, calculateKpis, deduplicateRecords, inspectQuality, searchAlert, type UsageRecord } from '../src/analytics';

const row = (overrides: Partial<UsageRecord> = {}): UsageRecord => ({ date: '2026-10-01', service: 'search', region: 'ap-southeast-1', requests: 100, errors: 10, p95_ms: 100, cost_usd: 2, ...overrides });

describe('data cleaning and KPI calculations', () => {
  it('removes identical repeats but retains conflicting natural keys', () => {
    const { records, duplicates, conflictingKeys } = deduplicateRecords([row(), row(), row({ errors: 12 })]);
    expect(duplicates).toBe(1);
    expect(records).toHaveLength(2);
    expect(conflictingKeys).toEqual(['2026-10-01|search|ap-southeast-1']);
  });
  it('calculates weighted error rate from sums and excludes null latency', () => {
    const kpis = calculateKpis([row({ requests: 100, errors: 1, p95_ms: 100 }), row({ requests: 900, errors: 90, p95_ms: null })]);
    expect(kpis).toEqual({ requests: 1000, errors: 91, errorRate: 0.091, p95: 100, p95Samples: 1 });
  });
  it('aggregates all services to one chronological daily point with a weighted error rate', () => {
    const records = [
      row({ date: '2026-10-02', requests: 900, errors: 9 }),
      row({ date: '2026-10-01', requests: 100, errors: 10 }),
    ];
    const daily = aggregateDaily(records, ['2026-10-02', '2026-10-01']);
    expect(daily).toHaveLength(2);
    expect(daily.map(point => point.date)).toEqual(['2026-10-01', '2026-10-02']);
    expect(daily[1]).toEqual({ date: '2026-10-02', requests: 900, errors: 9, errorRate: 0.01 });
    const combined = aggregateDaily([
      row({ date: '2026-10-01', requests: 100, errors: 10 }),
      row({ date: '2026-10-01', service: 'auth-api', requests: 900, errors: 9 }),
    ], ['2026-10-01'])[0];
    expect(combined).toEqual({ date: '2026-10-01', requests: 1000, errors: 19, errorRate: 0.019 });
  });
  it('preserves a missing service date as a chart gap instead of a zero', () => {
    expect(aggregateDaily([row()], ['2026-10-01', '2026-10-02'])).toEqual([
      { date: '2026-10-01', requests: 100, errors: 10, errorRate: 0.1 },
      { date: '2026-10-02', requests: null, errors: null, errorRate: null },
    ]);
  });
  it('flags negative cost, suspicious label, and service-day coverage', () => {
    const issues = inspectQuality([row({ cost_usd: -1 }), row({ service: 'Payments-API' })], ['2026-10-01'], ['search', 'web-gateway']);
    expect(issues.map(issue => issue.id)).toEqual(expect.arrayContaining(['negative-cost', 'service-label', 'coverage']));
  });
  it('explains a Search incident against the prior 20-observation baseline', () => {
    const days = Array.from({ length: 21 }, (_, i) => row({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, p95_ms: i === 20 ? 500 : 100, errors: i === 20 ? 500 : 100 }));
    expect(searchAlert(days)?.latencyMultiple).toBe(5);
  });
  it('finds the verified quality flags and Search incident in the supplied dataset', () => {
    const source = JSON.parse(readFileSync(resolve(process.cwd(), 'data/service-usage.json'), 'utf8')) as UsageRecord[];
    const dates = [...new Set(source.map(item => item.date))].sort();
    const services = [...new Set(source.map(item => item.service).filter(name => name !== 'Payments-API'))].sort();
    const quality = inspectQuality(source, dates, services);
    expect(source).toHaveLength(241);
    expect(deduplicateRecords(source).duplicates).toBe(1);
    const analysisRows = deduplicateRecords(source).records;
    const allServicesDaily = aggregateDaily(analysisRows, dates);
    expect(allServicesDaily).toHaveLength(30);
    expect(new Set(allServicesDaily.map(point => point.date)).size).toBe(30);
    const firstDayRows = analysisRows.filter(item => item.date === '2026-10-01');
    expect(allServicesDaily[0].requests).toBe(firstDayRows.reduce((sum, item) => sum + item.requests, 0));
    expect(allServicesDaily[0].errorRate).toBe(firstDayRows.reduce((sum, item) => sum + item.errors, 0) / firstDayRows.reduce((sum, item) => sum + item.requests, 0));
    expect(quality.map(issue => issue.id)).toEqual(expect.arrayContaining(['duplicates', 'latency-null', 'negative-cost', 'service-label', 'coverage']));
    expect(searchAlert(source)?.latest.p95_ms).toBe(1389);
    expect(searchAlert(source)?.latest.errors).toBe(9911);
  });
});
