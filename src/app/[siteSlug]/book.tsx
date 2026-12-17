import { useLocalSearchParams } from 'expo-router';
import { ClinicPublicBooking } from '@/components/ClinicPublicSite';

export default function ClinicBookScreen() {
  const { siteSlug, clinic } = useLocalSearchParams<{
    siteSlug: string | string[];
    clinic?: string | string[];
  }>();
  const slug = Array.isArray(siteSlug) ? siteSlug[0] : siteSlug;
  const clinicSlug = Array.isArray(clinic) ? clinic[0] : clinic;
  return <ClinicPublicBooking siteSlug={slug ?? ''} initialClinicSlug={clinicSlug} />;
}
