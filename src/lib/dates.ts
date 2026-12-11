export function goaDateInput(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('day')}/${value('month')}/${value('year')}`;
}

export function goaDateIso(dateText: string) {
  const displayMatch = dateText.trim().match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  const isoMatch = dateText.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const day = Number(displayMatch?.[1] ?? isoMatch?.[3]);
  const month = Number(displayMatch?.[2] ?? isoMatch?.[2]);
  const year = Number(displayMatch?.[3] ?? isoMatch?.[1]);
  if (!day || !month || !year) return null;

  const clinicDate = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    clinicDate.getUTCFullYear() !== year
    || clinicDate.getUTCMonth() !== month - 1
    || clinicDate.getUTCDate() !== day
  ) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDateDisplay(value: string | Date | null | undefined) {
  if (!value) return '—';
  if (typeof value === 'string') {
    const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    const display = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (display) return value;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')}`;
}

export function formatDateTimeDisplay(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return `${formatDateDisplay(date)} · ${formatTimeDisplay(date)}`;
}

export function formatTimeDisplay(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function goaNoonIso(dateText: string) {
  const value = goaDateIso(dateText);
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 6, 30)).toISOString();
}

export function goaAppointmentIso(dateText: string, timeText: string) {
  const dateIso = goaDateIso(dateText);
  const timeMatch = timeText.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!dateIso || !timeMatch) return null;

  const [year, month, day] = dateIso.split('-').map(Number);
  const inputHour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (inputHour < 1 || inputHour > 12 || minute > 59) return null;

  let hour = inputHour % 12;
  if (timeMatch[3] === 'PM') hour += 12;
  const clinicDate = new Date(Date.UTC(year, month - 1, day, hour));

  if (
    clinicDate.getUTCFullYear() !== year
    || clinicDate.getUTCMonth() !== month - 1
    || clinicDate.getUTCDate() !== day
    || hour > 23
  ) return null;

  return new Date(Date.UTC(year, month - 1, day, hour - 5, minute - 30)).toISOString();
}
