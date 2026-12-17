import { apiGet } from '@/lib/api';

export type PublicClinicSchedule = {
  day_of_week: number;
  session_number?: number;
  opens_at: string;
  closes_at: string;
  is_active: boolean;
};

export type PublicClinic = {
  id: string;
  slug: string;
  name: string;
  address: string;
  phone: string;
  map_url: string;
  slot_duration_minutes?: number;
  appointments_per_slot?: number;
  schedules: PublicClinicSchedule[];
};

export type PublicSiteChoice = {
  value: string;
  label: string;
  description?: string;
};

export type PublicSiteProfile = {
  brand_name: string;
  brand_caption: string;
  clinic_name: string;
  hero_eyebrow?: string;
  headline: string;
  description: string;
  doctor_name?: string;
  doctor_role?: string;
  credentials?: string[];
  registration?: string;
  experience?: string;
  phone?: string;
  email?: string;
  specialties: PublicSiteChoice[];
  services: PublicSiteChoice[];
  service_highlights?: string[];
};

export type PublicTenantContext = {
  tenant: { id: string; slug: string; name: string } | null;
  site: {
    path_slug: string;
    template_key: string;
    profile: PublicSiteProfile;
  } | null;
  clinics: PublicClinic[];
};

export function getPublicTenantContext(siteSlug: string) {
  return apiGet<PublicTenantContext>('tenant-context', { site_slug: siteSlug });
}

export function getClinicDays(clinic: PublicClinic) {
  const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const days = clinic.schedules
    .filter((schedule) => schedule.is_active)
    .map((schedule) => names[schedule.day_of_week - 1])
    .filter((day): day is string => Boolean(day));
  return Array.from(new Set(days));
}

export function getClinicHours(clinic: PublicClinic) {
  const hours = clinic.schedules
    .filter((schedule) => schedule.is_active)
    .map((schedule) => `${formatClinicTime(schedule.opens_at)} – ${formatClinicTime(schedule.closes_at)}`);
  return Array.from(new Set(hours)).join(' · ');
}

function formatClinicTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours >= 12 ? 'pm' : 'am'}`;
}

export function clinicDateToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}
