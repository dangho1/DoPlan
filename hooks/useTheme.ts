import { Colors, type AppColors } from "@/constants/Colors";
import { elevation, radius, spacing, type } from "@/constants/theme";
import { useColorScheme } from "./useColorScheme";

export function useTheme() {
  const scheme = useColorScheme() ?? "light";
  const colors: AppColors = Colors[scheme];

  return { scheme, colors, spacing, radius, type, elevation, isDark: scheme === "dark" };
}
