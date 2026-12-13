import { clinicBrand } from '@/constants/clinic-brand';

export type Clinic = {
  id: string;
  name: string;
  address: string;
  phone: string;
  days: string;
  hours: string;
  mapUrl: string;
  tint: string;
};

const dayLabels = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const formatTime = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'pm' : 'am'}`;
};

export const clinicWeekdays: Record<string, number[]> = Object.fromEntries(
  clinicBrand.locations.map((location) => [
    location.slug,
    Array.from(new Set(location.schedules.filter((schedule) => schedule.is_active).map((schedule) => (
      schedule.day_of_week % 7
    )))),
  ]),
);

export function clinicHasDate(clinicId: string, date: Date) {
  return clinicWeekdays[clinicId]?.includes(date.getDay()) ?? false;
}

export const clinics: Clinic[] = clinicBrand.locations.map((location) => {
  const activeSchedules = location.schedules.filter((schedule) => schedule.is_active);
  const days = Array.from(new Set(activeSchedules.map((schedule) => dayLabels[schedule.day_of_week - 1])));
  const hours = Array.from(new Set(activeSchedules.map((schedule) => (
    `${formatTime(schedule.opens_at)}–${formatTime(schedule.closes_at)}`
  ))));
  return {
    id: location.slug,
    name: location.name,
    address: location.address,
    phone: location.phone,
    days: days.join(' – '),
    hours: hours.join(' · '),
    mapUrl: location.mapUrl,
    tint: clinicBrand.colors.mint,
  };
});
