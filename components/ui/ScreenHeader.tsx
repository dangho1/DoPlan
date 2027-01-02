import React from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { OfflineBar } from "@/components/OfflineBar";
import { CountBadge } from "@/components/CountBadge";
import { NotificationBell } from "@/components/NotificationBell";
import { AppText } from "./AppText";
import { goBack } from "@/lib/goBack";
import { useLanguage } from "@/lib/i18n";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Makes the title a button, e.g. to pick another month (DOP-185). */
  onTitlePress?: () => void;
  titleHint?: string;
  onBack?: () => void;
  showBack?: boolean;
  /**
   * Where the back button goes when there is nothing to pop — e.g. the chat
   * was opened straight from a notification and the list screen was never
   * mounted underneath it (DOP-157).
   */
  backFallback?: string;
  right?: React.ReactNode;
  /** Every page has the bell, except its own and what opens on top of a page. */
  hideBell?: boolean;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one header used across screens. It owns safe spacing, the 44pt back
 * target and the title scale so navigation feels the same everywhere.
 */
export function ScreenHeader({
  title,
  subtitle,
  onTitlePress,
  titleHint,
  onBack,
  showBack = false,
  backFallback,
  right,
  hideBell = false,
  large = false,
  style,
}: ScreenHeaderProps) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();

  const handleBack = () => {
    if (onBack) return onBack();
    // A screen opened straight from a notification can sit alone in its stack.
    // canGoBack() is still true there, because it also asks the tabs around the
    // stack, and goBack() then switches tab instead of leaving the screen. So
    // look at this stack's own position first (DOP-157).
    if (backFallback && navigation.getState()?.index === 0) {
      router.replace(backFallback as never);
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    goBack();
  };

  return (
    <>
      <View
        style={[
          {
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: spacing.md,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            backgroundColor: colors.canvas,
          },
          style,
        ]}
      >
        {showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.goBack")}
            onPress={handleBack}
            hitSlop={12}
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              marginLeft: -8,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? colors.surfaceSunken : "transparent",
            })}
          >
            <Ionicons name="chevron-back" size={24} color={colors.ink} />
          </Pressable>
        ) : null}

        <Pressable
          style={{ flex: 1 }}
          disabled={!onTitlePress}
          accessible={!!onTitlePress}
          accessibilityRole={onTitlePress ? "button" : undefined}
          accessibilityLabel={onTitlePress ? [title, subtitle].filter(Boolean).join(", ") : undefined}
          accessibilityHint={titleHint}
          onPress={onTitlePress}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
            <AppText
              variant={large ? "title" : "headline"}
              numberOfLines={1}
              // "September 2027" next to the buttons on a small phone, or with large text.
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={{ flexShrink: 1 }}
            >
              {title}
            </AppText>
            {onTitlePress ? (
              <Ionicons name="chevron-down" size={18} color={colors.inkSecondary} />
            ) : null}
          </View>
          {subtitle ? (
            <AppText variant="footnote" tone="secondary" maxFontSizeMultiplier={1.5} numberOfLines={2} style={{ marginTop: 2 }}>
              {subtitle}
            </AppText>
          ) : null}
        </Pressable>

        {right || !hideBell ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
            {right}
            {hideBell ? null : <NotificationBell />}
          </View>
        ) : null}
      </View>
      {hideBell ? null : <OfflineBar />}
    </>
  );
}

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  tint?: string;
  filled?: boolean;
  size?: number;
  disabled?: boolean;
  /** How many wait for an answer; none shows nothing. */
  badge?: number;
}

export function IconButton({
  icon,
  onPress,
  label,
  tint,
  filled = false,
  size = 20,
  disabled = false,
  badge = 0,
}: IconButtonProps) {
  const { colors } = useTheme();
  const color = tint ?? (filled ? colors.onPrimary : colors.ink);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled ? colors.primary : pressed ? colors.surfaceSunken : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Ionicons name={icon} size={size} color={color} />
      {badge > 0 ? <CountBadge count={badge} /> : null}
    </Pressable>
  );
}
