import { TenantPublicContact } from '@/components/TenantPublicPages';
import { DrTanviPublicContact } from '@/components/DrTanviPublicPages';
import { clinicBrand } from '@/constants/clinic-brand';

export default function AppointmentsScreen() {
  return clinicBrand.id === 'dr-tanvi' ? <DrTanviPublicContact /> : <TenantPublicContact />;
}
