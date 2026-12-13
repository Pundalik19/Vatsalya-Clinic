import { TenantPublicSeminar } from '@/components/TenantPublicPages';
import { DrTanviPublicSeminar } from '@/components/DrTanviPublicPages';
import { clinicBrand } from '@/constants/clinic-brand';

export default function SeminarScreen() {
  return clinicBrand.id === 'dr-tanvi' ? <DrTanviPublicSeminar /> : <TenantPublicSeminar />;
}
