export type ClinicScheduleEntry = {
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_active: boolean;
};

export type PublicClinicSchedule = {
  slug: string;
  schedules: ClinicScheduleEntry[];
};

export const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function scheduleDays(schedule: ClinicScheduleEntry[]) {
  return schedule.filter((entry) => entry.is_active).map((entry) => weekdayNames[entry.day_of_week - 1]).filter(Boolean);
}

export function scheduleHours(schedule: ClinicScheduleEntry[]) {
  const active = schedule.filter((entry) => entry.is_active);
  const ranges = Array.from(new Set(active.map((entry) => `${formatTime(entry.opens_at)} – ${formatTime(entry.closes_at)}`)));
  return ranges.join(' · ');
}

export function formatTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? 'pm' : 'am'}`;
}
