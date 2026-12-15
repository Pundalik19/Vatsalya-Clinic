export type ClinicScheduleEntry = {
  day_of_week: number;
  session_number?: number;
  opens_at: string;
  closes_at: string;
  is_active: boolean;
};

export type PublicClinicSchedule = {
  slug: string;
  name?: string;
  slot_duration_minutes?: number;
  appointments_per_slot?: number;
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

export function scheduleWeekLines(schedule: ClinicScheduleEntry[]) {
  return weekdayNames.map((day, index) => {
    const sessions = schedule
      .filter((entry) => entry.day_of_week === index + 1 && entry.is_active)
      .sort((first, second) => (first.session_number ?? 0) - (second.session_number ?? 0));
    const hours = sessions
      .map((entry) => `${formatTime(entry.opens_at)}–${formatTime(entry.closes_at)}`)
      .join(' · ');
    return `${day}  ${hours || 'Closed'}`;
  });
}

export function formatTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? 'pm' : 'am'}`;
}
