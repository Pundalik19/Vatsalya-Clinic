import { useLocalSearchParams } from 'expo-router';
import { ClinicPublicBooking } from '@/components/ClinicPublicSite';

export default function BookScreen() {
  const { clinic } = useLocalSearchParams<{ clinic?: string | string[] }>();
  const clinicSlug = Array.isArray(clinic) ? clinic[0] : clinic;
  return <ClinicPublicBooking siteSlug="vatsalya" initialClinicSlug={clinicSlug} />;
}
