import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Easing,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { AppText } from "./AppText";

const HOLD_MS = 900;

/**
 * For what should be close at hand but never happen by mistake: it fills up while
 * it is held, and a tap only says to hold it.
 */
export function HoldButton({
  label,
  icon,
  onHeld,
  style,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onHeld: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const [tapped, setTapped] = useState(false);
  const filled = useRef(new Animated.Value(0)).current;
  const fillTo = (toValue: number, duration: number) =>
    Animated.timing(filled, {
      toValue,
      duration,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();

  const onTap = async () => {
    // A screen reader cannot hold, so it is asked instead.
    if (await AccessibilityInfo.isScreenReaderEnabled()) {
      Alert.alert(label, undefined, [
        { text: t("common.cancel"), style: "cancel" },
        { text: label, style: "destructive", onPress: onHeld },
      ]);
    } else setTapped(true);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      delayLongPress={HOLD_MS}
      onPressIn={() => fillTo(1, HOLD_MS)}
      onPressOut={() => fillTo(0, 150)}
      onPress={() => void onTap()}
      onLongPress={() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onHeld();
      }}
      style={[
        {
          minHeight: 48,
          borderRadius: radius.md,
          paddingHorizontal: spacing.sm,
          backgroundColor: colors.dangerSoft,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.sm,
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: filled.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
          backgroundColor: colors.danger,
          opacity: 0.3,
        }}
      />
      <Ionicons name={icon} size={19} color={colors.danger} />
      <AppText variant="callout" weight="600" tone="danger" style={{ flexShrink: 1 }}>
        {tapped ? t("common.holdIt") : label}
      </AppText>
    </Pressable>
  );
}
