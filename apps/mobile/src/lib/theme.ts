/** Mirrors packages/ui/src/tokens.css; test/theme.test.ts keeps them equal. */
export const colors = {
  ink: "#090b0f",
  graphite: "#15171c",
  paper: "#ffffff",
  pearl: "#f8f9fb",
  mist: "#eff1f5",
  titanium: "#c7ccd4",
  line: "#e4e7ec",
  "control-border": "#747b87",
  secondary: "#596170",
  danger: "#b42318",
  "danger-surface": "#fef3f2",
  success: "#067647",
} as const;

export const radius = { card: 20, field: 14, pill: 999 } as const;

export const fonts = {
  body: "Inter_400Regular",
  bold: "Inter_600SemiBold",
  display: "Manrope_600SemiBold",
  displayBold: "Manrope_700Bold",
  displayLight: "Manrope_300Light",
} as const;
