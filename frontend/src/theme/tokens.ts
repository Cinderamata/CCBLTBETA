/**
 * CircleUp design tokens — single source of truth.
 * Diturunkan dari /app/design_guidelines.json.
 */

export const colors = {
  surface: "#FDFBF7",
  onSurface: "#2B2927",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#2B2927",
  surfaceTertiary: "#F3EFEA",
  onSurfaceTertiary: "#4A4643",
  surfaceInverse: "#2B2927",
  onSurfaceInverse: "#FDFBF7",

  brand: "#C25E4A",
  brandPrimary: "#C25E4A",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#D88C7D",
  onBrandSecondary: "#2B2927",
  brandTertiary: "#F4E3DF",
  onBrandTertiary: "#8A3D2D",

  success: "#446C56",
  onSuccess: "#FFFFFF",
  warning: "#C78B38",
  onWarning: "#FFFFFF",
  error: "#A13B3B",
  onError: "#FFFFFF",
  info: "#4A687A",
  onInfo: "#FFFFFF",

  border: "#E8E3DD",
  borderStrong: "#C2BDB6",
  divider: "#E8E3DD",

  // sub-tones
  muted: "#7A746E",
  mutedSoft: "#A39C95",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
} as const;

export const fonts = {
  display: "InstrumentSerif-Regular",
  regular: "PlusJakartaSans-Regular",
  medium: "PlusJakartaSans-Medium",
  semibold: "PlusJakartaSans-SemiBold",
  bold: "PlusJakartaSans-Bold",
} as const;

export const text = {
  // ukuran teks; gunakan dengan `fontFamily: fonts.x`
  display1: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42 },
  display2: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34 },
  h1: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28 },
  h2: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24 },
  bodyLg: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  bodyMed: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  smallMed: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  label: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.4 },
} as const;

// Chip token (sesuai DEVELOPMENT_CRITICAL_RULES)
export const chip = {
  height: 36,
  rowHeight: 56,
} as const;

export const haptics = {
  tabPress: "light",
  chipSelect: "light",
  joinPress: "medium",
  toggle: "light",
  sheetOpen: "light",
} as const;
