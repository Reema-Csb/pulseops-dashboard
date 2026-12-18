import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Check, ChevronDown, CircleAlert, Clock3, Database, RefreshCw, Server, ShieldCheck, TriangleAlert } from 'lucide-react';
import { aggregateDaily, calculateKpis, searchAlert, type DailyTrendPoint, type QualityIssue, type UsageRecord } from './analytics';

type Payload = { records: UsageRecord[]; sourceRecordCount: number; duplicateCount: number; dates: string[]; services: string[]; regions: string[]; quality: QualityIssue[]; error?: string };
const fmt = new Intl.NumberFormat('en-US');
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const prettyDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function App() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [service, setService] = useState('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = () => {
    setLoading(true); setError('');
    fetch('/api/usage').then(async response => { if (!response.ok) throw new Error((await response.json()).error ?? 'Could not load usage data.'); return response.json(); })
      .then(setPayload).catch(reason => setError(reason instanceof Error ? reason.message : 'Could not load usage data.')).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => (payload?.records ?? []).filter(row => service === 'all' || row.service === service).sort((a, b) => a.date.localeCompare(b.date)), [payload, service]);
  const kpis = calculateKpis(filtered);
  const alert = useMemo(() => searchAlert(payload?.records ?? []), [payload]);
  const latestDate = payload?.dates.at(-1);
  const firstDate = payload?.dates[0];
  const serviceLabel = service === 'all' ? 'All services' : service;

  return <main className="app-shell">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark"><Activity size={19} strokeWidth={2.5} /></span><span>pulse<span className="brand-light">ops</span></span></a><div className="top-meta"><span className="live-dot" /> DAILY BRIEFING <span className="top-divider" /> ID8NXT ENGINEERING</div></header>
    <section className="intro" id="top">
      <div><div className="eyebrow"><span className="eyebrow-line" /> OPERATIONS BRIEFING <span className="eyebrow-date">· OCTOBER 2026</span></div><h1>Know what needs<br className="mobile-break" /> attention.</h1><p className="intro-copy">A clear read on service health, traffic, and the signals behind them.</p></div>
      <div className="range-card"><div className="range-icon"><Clock3 size={16} /></div><div><span className="micro-label">REPORTING WINDOW</span><strong>{firstDate && latestDate ? `${prettyDate(firstDate)} — ${prettyDate(latestDate)}, 2026` : 'Loading date range'}</strong></div><span className="range-period">30 DAYS</span></div>
    </section>

    {loading && <div className="state-card"><RefreshCw size={17} className="spin" /> Loading service data…</div>}
    {!loading && error && <div className="state-card state-error"><CircleAlert size={18} /><div><strong>Briefing unavailable</strong><span>{error}</span></div><button className="retry-button" onClick={load}>Retry</button></div>}
    {!loading && payload && <>
      <section className="section-heading"><div><span className="section-index">01</span><h2>At a glance</h2></div><label className="filter-wrap"><span>VIEWING</span><span className="select-control"><Server size={15} /><select aria-label="Filter by service" value={service} onChange={e => setService(e.target.value)}><option value="all">All services</option>{payload.services.map(name => <option key={name} value={name}>{name}</option>)}</select><ChevronDown size={14} /></span></label></section>
      <section className="kpi-grid" aria-label="Service health KPIs">
        <KpiCard icon={<Activity size={17} />} label="Total requests" value={fmt.format(kpis.requests)} detail={`${filtered.length} daily service records`} accent="blue" />
        <KpiCard icon={<ShieldCheck size={17} />} label="Weighted error rate" value={pct(kpis.errorRate)} detail={`${fmt.format(kpis.errors)} errors ÷ ${fmt.format(kpis.requests)} requests`} accent={kpis.errorRate > 0.01 ? 'amber' : 'green'} />
        <KpiCard icon={<Clock3 size={17} />} label="p95 latency · per service" value={service === 'all' ? '—' : kpis.p95 == null ? '—' : `${Math.round(kpis.p95)} ms`} detail={service === 'all' ? 'Select one service to compare latency' : `${kpis.p95Samples} valid daily readings · period mean`} accent="violet" />
      </section>

      <section className="content-grid">
        <div className="panel trend-panel"><div className="panel-heading"><div><div className="panel-kicker">TRAFFIC & RELIABILITY</div><h2>Daily trend</h2><p>{serviceLabel} · {firstDate && latestDate ? `${prettyDate(firstDate)} – ${prettyDate(latestDate)}` : ''}</p></div><div className="trend-legend"><span><i className="legend-swatch requests-swatch" /> Requests</span><span><i className="legend-swatch rate-swatch" /> Error rate</span></div></div>
          <TrendChart points={aggregateDaily(filtered, payload.dates)} />
          <div className="chart-foot"><span><span className="foot-dot" /> Daily totals</span><span>Daily error rate = total errors ÷ total requests</span></div>
        </div>
        <aside className={`panel alert-panel ${alert ? 'alert-active' : 'alert-clear'}`}><div className="alert-top"><span className="alert-icon">{alert ? <TriangleAlert size={18} /> : <Check size={18} />}</span><span className="alert-state">{alert ? 'ACTION RECOMMENDED' : 'WITHIN BASELINE'}</span><span className="alert-date">{alert ? prettyDate(alert.latest.date) : 'SEARCH'}</span></div><h2>{alert ? 'Search is degrading' : 'Search is stable'}</h2><p className="alert-copy">{alert ? 'Latency and errors are both elevated against the prior 20-observation Search baseline.' : 'Latest Search observation does not exceed the incident thresholds against its prior 20 observations.'}</p>
          {alert ? <div className="alert-metrics"><div className="alert-metric"><span>Latest p95</span><strong>{fmt.format(alert.latest.p95_ms!)} <small>ms</small></strong><em><ArrowUpRight size={13} /> {alert.latencyMultiple.toFixed(1)}× baseline</em></div><div className="alert-metric"><span>Latest errors</span><strong>{fmt.format(alert.latest.errors)}</strong><em><ArrowUpRight size={13} /> {alert.errorMultiple.toFixed(1)}× baseline</em></div><div className="baseline-note">20-observation baseline: {Math.round(alert.baselineLatency)} ms p95 · {Math.round(alert.baselineErrors).toLocaleString()} errors / day</div></div> : <div className="baseline-note">Alert threshold: latest p95 and errors must each exceed 1.5× the prior 20-observation average.</div>}
          <div className="alert-rule"><span>DETECTION RULE</span><p>Latest p95 &amp; errors &gt; 1.5× the prior 20-observation mean. The reference window avoids absorbing a multi-day incident.</p></div>
        </aside>
      </section>

      <section className="panel quality-panel"><div className="quality-heading"><div className="quality-title-icon"><Database size={17} /></div><div><div className="panel-kicker">TRUST THE SIGNAL</div><h2>Data quality</h2></div><span className="issue-count">{payload.quality.length} FLAGS</span></div><div className="quality-list">{payload.quality.map(issue => <QualityRow key={issue.id} issue={issue} />)}</div><footer className="quality-footer"><span>Analysis view deduplicates identical date + service + region rows. Source file remains unchanged.</span><span>{payload.sourceRecordCount} source rows · {payload.duplicateCount} exact duplicate excluded</span></footer></section>
      <footer className="page-footer"><span>PULSEOPS <span className="footer-separator">/</span> THE 10-MINUTE OPERATIONS BRIEFING</span><button onClick={load}><RefreshCw size={13} /> Refresh data</button><span>DATA WINDOW · OCT 01—30, 2026</span></footer>
    </>}
  </main>;
}

function KpiCard({ icon, label, value, detail, accent }: { icon: React.ReactNode; label: string; value: string; detail: string; accent: string }) {
  return <article className={`kpi-card kpi-${accent}`}><div className="kpi-label"><span className="kpi-icon">{icon}</span>{label}</div><div className="kpi-value">{value}</div><div className="kpi-detail">{detail}</div><span className="kpi-edge" /></article>;
}

function TrendChart({ points }: { points: DailyTrendPoint[] }) {
  const width = 760, height = 242, left = 48, right = 16, top = 14, bottom = 31;
  const maxRequests = Math.max(...points.flatMap(p => p.requests == null ? [] : [p.requests]), 1) * 1.12;
  const maxRate = Math.max(...points.flatMap(p => p.errorRate == null ? [] : [p.errorRate * 100]), 0.1) * 1.2;
  const x = (i: number) => left + (points.length <= 1 ? 0 : i * (width - left - right) / (points.length - 1));
  const yReq = (v: number) => top + (height - top - bottom) * (1 - v / maxRequests);
  const yRate = (v: number) => top + (height - top - bottom) * (1 - v / maxRate);
  const lineSegments: string[] = [];
  let segment = '';
  points.forEach((point, i) => {
    if (point.errorRate == null) { if (segment) lineSegments.push(segment); segment = ''; return; }
    segment += `${segment ? ' L' : 'M'} ${x(i)} ${yRate(point.errorRate * 100)}`;
  });
  if (segment) lineSegments.push(segment);
  const labelIndices = new Set([0, Math.round((points.length - 1) * 0.25), Math.round((points.length - 1) * 0.5), Math.round((points.length - 1) * 0.75), points.length - 1]);
  const ticks = [0, 1, 2, 3];
  if (!points.length) return <div className="empty-chart">No records for this service.</div>;
  return <div className="chart-wrap"><svg className="trend-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Daily requests and weighted error rate trend across ${points.length} dates`}>
    {ticks.map(t => { const ratio = t / 3; return <g key={t}><line x1={left} x2={width - right} y1={top + ratio * (height - top - bottom)} y2={top + ratio * (height - top - bottom)} className="grid-line" /><text x={left - 9} y={top + ratio * (height - top - bottom) + 4} textAnchor="end" className="axis-label">{Math.round(maxRequests * (1 - ratio) / 1000)}k</text></g>; })}
    {points.map((p, i) => <g key={p.date}>{p.requests != null && <rect x={x(i) - Math.max(2, Math.min(7, (width - left - right) / points.length / 3))} y={yReq(p.requests)} width={Math.max(4, Math.min(14, (width - left - right) / points.length / 1.8))} height={Math.max(0, top + (height - top - bottom) - yReq(p.requests))} rx="2" className="request-bar"><title>{p.date}: {fmt.format(p.requests)} requests</title></rect>}{labelIndices.has(i) && <text x={x(i)} y={height - 8} textAnchor="middle" className="axis-label">{prettyDate(p.date)}</text>}</g>)}
    {lineSegments.map((path, i) => <path key={i} d={path} className="rate-line" />)}{points.map((p, i) => p.errorRate == null ? null : <circle key={`rate-${p.date}`} cx={x(i)} cy={yRate(p.errorRate * 100)} r="2.6" className="rate-point"><title>{p.date}: {(p.errorRate * 100).toFixed(2)}% daily error rate</title></circle>)}
  </svg><div className="axis-right-label">ERROR RATE</div></div>;
}

function QualityRow({ issue }: { issue: QualityIssue }) {
  const Icon = issue.severity === 'critical' ? CircleAlert : issue.severity === 'warning' ? AlertTriangle : ArrowDownRight;
  return <article className={`quality-row severity-${issue.severity}`}><span className="quality-icon"><Icon size={16} /></span><div><div className="quality-row-title">{issue.title}</div><p>{issue.detail}</p></div><span className={`severity-pill ${issue.severity}`}>{issue.severity}</span></article>;
}
