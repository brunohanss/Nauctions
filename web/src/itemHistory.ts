import type { Item, Price } from './api';
import { observedPoints, type ChartPoint } from './Detail.helpers';

export const ranges = ['24h', '7d', '30d', 'all'] as const;
export type Range = typeof ranges[number];
export type HistoryReply = {
  points: Item[];
  daily_imports: { utc_day: number; point: {
    observed_at: number;
    min_unit_copper: number | string | null;
    median_unit_copper: number | string | null;
    average_quantity: number;
  } }[];
  seven_day?: { minimum: Price | null; maximum: Price | null; observation_count: number };
};

const copper = (value: number | string | null): Price | null =>
  value != null && Number(value) > 0 ? { numerator: value, denominator: 1 } : null;
const priced = (point: ChartPoint) => !!(point.min_buyout || point.median_buyout);
const day = 86400000;

export function chartHistory(reply: HistoryReply, range: Range, now: number) {
  const scans = observedPoints(reply.points);
  const scanDays = new Set(scans.filter(priced).map(p => Math.floor(Date.parse(p.observed_at) / day)));
  const summaries = new Map<number, ChartPoint>();
  const start = range === 'all' ? 0 : now - day * ({ '24h': 1, '7d': 7, '30d': 30 }[range]);
  // The API selects summaries by UTC day. Check the actual last scan time at the range boundary.
  for (const { utc_day, point } of reply.daily_imports ?? []) {
    const timestamp = point.observed_at * 1000;
    if (scanDays.has(utc_day) || !Number.isFinite(timestamp) || timestamp < start || timestamp > now) continue;
    const summary = {
      observed_at: new Date(timestamp).toISOString(),
      min_buyout: copper(point.min_unit_copper),
      median_buyout: copper(point.median_unit_copper),
      total_units: point.average_quantity,
      source_kind: 'ahdb_daily',
      quality: 'Daily summary',
    };
    const previous = summaries.get(utc_day);
    if (priced(summary) && (!previous || previous.observed_at < summary.observed_at)) summaries.set(utc_day, summary);
  }
  const points = observedPoints([...scans, ...summaries.values()]);
  return { range, points, last: points.filter(priced).at(-1), daily: summaries.size, seven_day: reply.seven_day };
}

export async function loadHistory(fetchRange: (range: Range) => Promise<HistoryReply>,
  selection: Range | null, now: number, active: () => boolean) {
  for (const range of selection ? [selection] : ranges) {
    const reply = await fetchRange(range);
    if (!active()) return;
    const history = chartHistory(reply, range, now);
    if (selection || history.last || range === 'all') return history;
  }
}
