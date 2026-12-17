import { useLocalSearchParams } from 'expo-router';
import { ClinicPublicHome } from '@/components/ClinicPublicSite';

export default function ClinicSiteScreen() {
  const { siteSlug } = useLocalSearchParams<{ siteSlug: string | string[] }>();
  const slug = Array.isArray(siteSlug) ? siteSlug[0] : siteSlug;
  return <ClinicPublicHome siteSlug={slug ?? ''} />;
}
