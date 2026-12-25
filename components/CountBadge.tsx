import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/hooks/useTheme";
import React from "react";
import { View } from "react-native";

/** The red number in the corner of an icon in a header. */
export function CountBadge({ count }: { count: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        position: "absolute",
        top: 1,
        right: 0,
        minWidth: 18,
        height: 18,
        paddingHorizontal: 4,
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.danger,
      }}
    >
      <AppText style={{ fontSize: 11, lineHeight: 14, fontWeight: "700", color: "#FFFFFF" }}>
        {count > 99 ? "99+" : count}
      </AppText>
    </View>
  );
}
