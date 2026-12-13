import { goaDateInput, goaDateIso } from '@/lib/dates';

export type ReportingPeriod = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'custom' | 'all';

export type ReportingRange = {
  from?: string;
  to?: string;
};

function toIsoDate(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

export function getReportingRange(
  period: ReportingPeriod,
  customFrom: string,
  customTo: string,
  now = new Date(),
): ReportingRange | null {
  if (period === 'all') return {};
  if (period === 'custom') {
    const from = goaDateIso(customFrom);
    const to = goaDateIso(customTo);
    return from && to && from <= to ? { from, to } : null;
  }

  const today = goaDateIso(goaDateInput(now));
  if (!today) return null;
  if (period === 'today') return { from: today, to: today };
  if (period === 'yesterday') {
    const yesterday = shiftDate(today, -1);
    return { from: yesterday, to: yesterday };
  }
  if (period === 'week') return { from: shiftDate(today, -6), to: today };
  if (period === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}
