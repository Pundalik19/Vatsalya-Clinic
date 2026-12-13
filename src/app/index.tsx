import { TenantPublicHome } from '@/components/TenantPublicPages';
import { DrTanviPublicHome } from '@/components/DrTanviPublicPages';
import { clinicBrand } from '@/constants/clinic-brand';

export default function HomeScreen() {
  return clinicBrand.id === 'dr-tanvi' ? <DrTanviPublicHome /> : <TenantPublicHome />;
}
