export const theme = {
  color: {
    ink: '#24352F',
    inkSoft: '#53645D',
    muted: '#7D8B84',
    paper: '#FAF7F0',
    white: '#FFFEFB',
    mint: '#E8F1EB',
    mintDark: '#C8D9CC',
    coral: '#AD496E',
    coralSoft: '#F8E8EF',
    gold: '#B58A4E',
    line: '#E7E1D6',
    green: '#17645B',
    danger: '#A73D53',
    navy: '#203E3A',
    adminBackground: '#F1F4EF',
  },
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
