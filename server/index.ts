import express from 'express';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deduplicateRecords, inspectQuality, type UsageRecord } from '../src/analytics';

const app = express();
const port = Number(process.env.PORT ?? 3001);
const datasetPath = resolve(process.cwd(), 'data/service-usage.json');

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/usage', async (_req, res) => {
  try {
    const source = JSON.parse(await readFile(datasetPath, 'utf8')) as UsageRecord[];
    const { records, duplicates, conflictingKeys } = deduplicateRecords(source);
    const dates = [...new Set(source.map(row => row.date))].sort();
    const services = [...new Set(source.map(row => row.service))].sort();
    const expectedServices = services.filter(name => name !== 'Payments-API');
    res.json({ records, sourceRecordCount: source.length, duplicateCount: duplicates, conflictingKeys, dates, services, regions: [...new Set(source.map(row => row.region))].sort(), quality: inspectQuality(source, dates, expectedServices) });
  } catch (error) {
    console.error('Could not read usage dataset:', error);
    res.status(500).json({ error: 'Usage data is temporarily unavailable.' });
  }
});

app.listen(port, () => console.log(`PulseOps API listening on http://localhost:${port}`));
