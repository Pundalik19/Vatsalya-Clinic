export const appointmentServices = [
  { value: 'OPD', label: 'OPD' },
  { value: 'ENDOSCOPY', label: 'Endoscopy' },
  { value: 'MINOR_S1', label: 'Procedures' },
  { value: 'MAJOR_S2', label: 'Surgeries' },
] as const;

export type AppointmentService = (typeof appointmentServices)[number]['value'];

export function getAppointmentServiceLabel(value: string | null | undefined) {
  const serviceCode = value?.trim();
  if (!serviceCode) return 'Consultation';
  return appointmentServices.find((service) => service.value === serviceCode)?.label
    ?? serviceCode.replace(/_/g, ' ');
}
