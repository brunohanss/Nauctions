import { describe, expect, it, vi } from 'vitest';
import { chartHistory, loadHistory, type HistoryReply, type Range } from './itemHistory';
import type { Item } from './api';

const now = Date.UTC(2026, 11, 12, 12);
const day = 86400000;
const empty: HistoryReply = { points: [], daily_imports: [] };
const summary = (days: number, hours = 0) => {
  const at = now - days * day + hours * 3600000;
  return { utc_day: Math.floor(at / day), point: { observed_at: at / 1000,
    min_unit_copper: '120', median_unit_copper: 140, average_quantity: 9 } };
};
const scan = (days: number) => ({ observed_at: new Date(now - days * day).toISOString(),
  min_buyout: { numerator: 100, denominator: 1 }, source_kind: 'full_scan' } as Item);

describe('price history after a scan gap', () => {
  it('expands to the first range with a price and stops', async () => {
    const fetch = vi.fn(async (range: Range) => range === '30d' ? { ...empty, points: [scan(8)] } : empty);
    const history = await loadHistory(fetch, null, now, () => true);
    expect(fetch.mock.calls.flat()).toEqual(['24h', '7d', '30d']);
    expect(history?.last).toEqual(scan(8));
  });

  it('keeps a manual range even when empty', async () => {
    const fetch = vi.fn(async () => empty);
    expect((await loadHistory(fetch, '24h', now, () => true))?.range).toBe('24h');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('checks all history before reporting no data', async () => {
    expect(await loadHistory(async () => empty, null, now, () => true)).toMatchObject({ range: 'all', points: [] });
  });

  it('uses the last scan time, daily prices and average units without duplicating scan days', () => {
    const reply = { points: [scan(8)], daily_imports: [summary(8), summary(9), summary(9, 1)] };
    const history = chartHistory(reply, '30d', now);
    expect(history.daily).toBe(1);
    expect(history.points[0]).toMatchObject({ source_kind: 'ahdb_daily', total_units: 9,
      observed_at: new Date(now - 9 * day + 3600000).toISOString(),
      min_buyout: { numerator: '120', denominator: 1 }, median_buyout: { numerator: 140, denominator: 1 } });
    expect(history.last).toEqual(scan(8));
  });

  it('expands past a partial UTC day and ignores unpriced scans', async () => {
    const reply = { points: [{ ...scan(0), min_buyout: null }], daily_imports: [summary(1, -1)] };
    expect(await loadHistory(async () => reply, null, now, () => true)).toMatchObject({
      range: '7d', last: { source_kind: 'ahdb_daily' } });
  });

  it('stops when the item changes', async () => {
    const fetch = vi.fn(async () => empty);
    expect(await loadHistory(fetch, null, now, () => false)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
