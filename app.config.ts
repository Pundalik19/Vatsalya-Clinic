import type { ConfigContext, ExpoConfig } from 'expo/config';

const requestedBrand = process.env.EXPO_PUBLIC_CLINIC_BRAND?.trim() || 'vatsalya';
if (requestedBrand !== 'vatsalya' && requestedBrand !== 'dr-tanvi') {
  throw new Error(`Unknown clinic brand "${requestedBrand}". Use "vatsalya" or "dr-tanvi".`);
}

const tanviBrand = requestedBrand === 'dr-tanvi';
const appIdentity = tanviBrand
  ? {
    name: 'DR.TANVIS_EYECARE',
    slug: 'dr-tanvis-eye-care',
    scheme: 'drtanviseyecare',
    packageId: 'in.drtanviseyecare.app',
  }
  : {
    name: 'Vatsalya Clinic',
    slug: 'vatsalya-clinic',
    scheme: 'vatsalyaclinic',
    packageId: 'in.vatsalyaclinic.app',
  };

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appIdentity.name,
  slug: appIdentity.slug,
  scheme: appIdentity.scheme,
  icon: tanviBrand ? './assets/dr-tanvi-eye-care-icon.png' : config.icon,
  ios: {
    ...config.ios,
    bundleIdentifier: appIdentity.packageId,
  },
  android: {
    ...config.android,
    package: appIdentity.packageId,
    adaptiveIcon: tanviBrand
      ? {
        backgroundColor: '#FFFFFF',
        foregroundImage: './assets/dr-tanvi-eye-care-icon.png',
      }
      : config.android?.adaptiveIcon,
  },
  web: {
    ...config.web,
    favicon: tanviBrand ? './assets/dr-tanvi-eye-care-icon.png' : config.web?.favicon,
  },
  experiments: {
    ...config.experiments,
    baseUrl: tanviBrand ? '/drtanvi' : config.experiments?.baseUrl,
  },
  extra: {
    ...config.extra,
    clinicBrand: requestedBrand,
  },
});
