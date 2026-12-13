import { clinicBrand } from '@/constants/clinic-brand';

export const appointmentServices = clinicBrand.appointmentServices;

export type AppointmentService = (typeof appointmentServices)[number]['value'];

export function getAppointmentServiceLabel(value: string | null | undefined) {
  const serviceCode = value?.trim();
  if (!serviceCode) return 'Consultation';
  return appointmentServices.find((service) => service.value === serviceCode)?.label
    ?? serviceCode.replace(/_/g, ' ');
}
