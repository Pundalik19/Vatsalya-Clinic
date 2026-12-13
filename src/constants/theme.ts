import { clinicBrand } from '@/constants/clinic-brand';

export const theme = {
  color: clinicBrand.colors,
  radius: {
    sm: 12,
    md: 20,
    lg: 30,
    pill: 999,
  },
  shadow: {
    card: {
      shadowColor: '#272541',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.06,
      shadowRadius: 20,
      elevation: 3,
    },
  },
} as const;
