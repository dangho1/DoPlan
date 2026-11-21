/**
 * Backwards-compatible colour export.
 *
 * Screens import `Colors` directly; the values now come from the shared design
 * tokens in `constants/theme.ts` so the whole app can be restyled in one place.
 */
import { palette, type ColorSchemeName, type ThemeColors } from "./theme";

export type AppColors = ThemeColors;

export const Colors: Record<ColorSchemeName, AppColors> = {
  light: palette.light,
  dark: palette.dark,
};
