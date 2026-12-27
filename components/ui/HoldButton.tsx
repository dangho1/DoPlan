import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { AccessibilityInfo, Alert, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { AppText } from "./AppText";
import { useHold } from "./useHold";

/**
 * For what should be close at hand but never happen by mistake: a tap only says
 * to hold it.
 */
export function HoldButton({
  label,
  icon,
  tone,
  onHeld,
  style,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: "danger" | "primary";
  onHeld: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();
  const [tapped, setTapped] = useState(false);
  const color = colors[tone];
  const { pressProps, fill } = useHold({ label, color, onHeld });

  const onTap = async () => {
    if (await AccessibilityInfo.isScreenReaderEnabled()) {
      Alert.alert(label, undefined, [
        { text: t("common.cancel"), style: "cancel" },
        { text: label, onPress: onHeld },
      ]);
    } else setTapped(true);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...pressProps}
      onPress={() => void onTap()}
      style={[
        {
          minHeight: 48,
          borderRadius: radius.md,
          paddingHorizontal: spacing.sm,
          backgroundColor: tone === "danger" ? colors.dangerSoft : colors.primarySoft,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.sm,
          overflow: "hidden",
        },
        style,
      ]}
    >
      {fill}
      <Ionicons name={icon} size={19} color={color} />
      <AppText variant="callout" weight="600" tone={tone} style={{ flexShrink: 1 }}>
        {tapped ? t("common.holdIt") : label}
      </AppText>
    </Pressable>
  );
}
