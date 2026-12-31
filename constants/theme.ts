/**
 * DoPlan design tokens.
 *
 * The app is a shared family planner: used in a hurry, often one-handed, and
 * full of colourful schedule data. Chrome therefore stays quiet and neutral so
 * that the child / guardian colours carry the meaning. One deep spruce accent
 * marks interactive things; everything else is ink on soft paper.
 */

export type ColorSchemeName = "light" | "dark";

export const palette = {
  light: {
    // Surfaces
    canvas: "#F4F6F3",
    surface: "#FFFFFF",
    surfaceSunken: "#EAEEE8",
    /** The chosen part of a segmented control, raised from surfaceSunken. */
    segmentOn: "#FFFFFF",
    surfaceOverlay: "rgba(22, 32, 27, 0.42)",

    // Ink
    ink: "#16201B",
    inkSecondary: "#5A675F",
    inkTertiary: "#8A968E",
    inkInverse: "#FFFFFF",

    // Lines
    line: "#DFE5DD",
    lineStrong: "#C9D1C8",

    // Brand
    primary: "#2E6B55",
    primaryPressed: "#245644",
    primarySoft: "#E1EDE6",
    onPrimary: "#FFFFFF",

    // Status
    danger: "#B5483A",
    dangerSoft: "#FBECE9",
    success: "#2F7D5C",
    successSoft: "#E4F2EB",
    warning: "#A87324",
    warningSoft: "#FBF1DF",

    // Legacy aliases used by older screens
    text: "#16201B",
    textSecondary: "#5A675F",
    textLight: "#8A968E",
    background: "#F4F6F3",
    tint: "#2E6B55",
    icon: "#5A675F",
    tabIconDefault: "#8A968E",
    tabIconSelected: "#2E6B55",
    secondary: "#2E6B55",
    accent: "#B5483A",
    cardBackground: "#FFFFFF",
    inputBackground: "#EAEEE8",
    buttonBackground: "#2E6B55",
    buttonText: "#FFFFFF",
    calendarSelectedText: "#FFFFFF",
    border: "#DFE5DD",
    googleButton: "#FFFFFF",
    appleButton: "#000000",
    facebookButton: "#1877F2",
  },
  dark: {
    canvas: "#0E1411",
    surface: "#161E1A",
    surfaceSunken: "#1D2721",
    segmentOn: "#3B4F45",
    surfaceOverlay: "rgba(0, 0, 0, 0.62)",

    ink: "#EEF2EE",
    inkSecondary: "#A4B1A9",
    inkTertiary: "#74827A",
    inkInverse: "#0E1411",

    line: "#28342D",
    lineStrong: "#36453C",

    primary: "#7FC7A8",
    primaryPressed: "#6AB392",
    primarySoft: "#1D2E26",
    onPrimary: "#0E1411",

    danger: "#E08373",
    dangerSoft: "#33201C",
    success: "#7FC7A8",
    successSoft: "#16281F",
    warning: "#E0B072",
    warningSoft: "#2C2417",

    text: "#EEF2EE",
    textSecondary: "#A4B1A9",
    textLight: "#74827A",
    background: "#0E1411",
    tint: "#7FC7A8",
    icon: "#A4B1A9",
    tabIconDefault: "#74827A",
    tabIconSelected: "#7FC7A8",
    secondary: "#7FC7A8",
    accent: "#E08373",
    cardBackground: "#161E1A",
    inputBackground: "#1D2721",
    buttonBackground: "#7FC7A8",
    buttonText: "#0E1411",
    calendarSelectedText: "#0E1411",
    border: "#28342D",
    googleButton: "#1D2721",
    appleButton: "#000000",
    facebookButton: "#1877F2",
  },
} as const;

export type ThemeColors = {
  [Key in keyof typeof palette.light]: string;
};

export const spacing = {
  /** From the edge of the screen to the cards. Text outside a card gets `lg`. */
  page: 8,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: "700", letterSpacing: -0.8 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.5 },
  headline: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.3 },
  subhead: { fontSize: 17, lineHeight: 24, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 23, fontWeight: "400" },
  callout: { fontSize: 15, lineHeight: 21, fontWeight: "400" },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: "400" },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  label: { fontSize: 13, lineHeight: 16, fontWeight: "600" },
} as const;

/** A single soft elevation used only for floating elements (FAB, sheets). */
export const elevation = {
  floating: {
    shadowColor: "#0E1411",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  card: {
    shadowColor: "#0E1411",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
} as const;

/** How strong something is shown that is only kept to be looked at. */
export const FADED = 0.6;
