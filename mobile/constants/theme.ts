export const LIGHT_COLORS = {
  primary: '#6366F1',
  primaryDark: '#4F46E5',
  primarySoft: '#EEF2FF',
  secondary: '#8B5CF6',
  secondarySoft: '#F3E8FF',
  accent: '#14B8A6',
  accentSoft: '#CCFBF1',
  background: '#F8F9FC',
  card: '#FFFFFF',
  elevated: '#F1F5F9',
  textPrimary: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#F59E0B',
  warningSoft: '#FEF3C7',
  error: '#EF4444',
  errorSoft: '#FEE2E2',
  white: '#FFFFFF',
  overlay: 'rgba(15, 23, 42, 0.5)',
} as const;

export const DARK_COLORS = {
  primary: '#6366F1',
  primaryDark: '#4F46E5',
  primarySoft: '#1E1B4B',
  secondary: '#8B5CF6',
  secondarySoft: '#2E1065',
  accent: '#14B8A6',
  accentSoft: '#134E4A',
  background: '#0B1120',
  card: '#111827',
  elevated: '#1E293B',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#1E293B',
  success: '#16A34A',
  successSoft: '#14532D',
  warning: '#F59E0B',
  warningSoft: '#451A03',
  error: '#EF4444',
  errorSoft: '#450A0A',
  white: '#FFFFFF',
  overlay: 'rgba(0, 0, 0, 0.7)',
} as const;

export type ThemeColors = {
  [K in keyof typeof LIGHT_COLORS]: string;
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const TYPOGRAPHY = {
  fontFamily: {
    regular: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semibold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
  },
  size: {
    xs: 12,
    sm: 13,
    md: 15,
    lg: 17,
    xl: 20,
    xxl: 24,
    xxxl: 30,
  },
} as const;
