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

export const clinicWeekdays: Record<string, number[]> = {
  'vatsalya-mapusa': [1, 2, 3, 4, 5, 6],
};

export function clinicHasDate(clinicId: string, date: Date) {
  return clinicWeekdays[clinicId]?.includes(date.getDay()) ?? false;
}

export const clinics: Clinic[] = [
  {
    id: 'vatsalya-mapusa',
    name: 'Vatsalya Mother and Child Care Clinic',
    address: 'Office 10, Third Floor, Buildmore Business Park, Ximer, near Navtara, Khorlim, Mapusa, Goa 403507',
    phone: '+91 98344 60085',
    days: 'Monday – Saturday',
    hours: 'Morning and evening sessions; see daily timings',
    mapUrl: 'https://maps.google.com/?q=Office+10+Buildmore+Business+Park+Mapusa+Goa',
    tint: '#F3E9DF',
  },
];
