import { useLocalSearchParams } from 'expo-router';
import { ClinicPublicLocations } from '@/components/ClinicPublicSite';

export default function ClinicLocationsScreen() {
  const { siteSlug } = useLocalSearchParams<{ siteSlug: string | string[] }>();
  const slug = Array.isArray(siteSlug) ? siteSlug[0] : siteSlug;
  return <ClinicPublicLocations siteSlug={slug ?? ''} />;
}
