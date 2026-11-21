import React from "react";
import { ScrollView, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/hooks/useTheme";

interface ScreenProps {
  children: React.ReactNode;
  /** Add the top safe-area inset. Headers that draw their own usually want this. */
  topInset?: boolean;
  /** Add the bottom safe-area inset plus breathing room above the tab bar. */
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Screen({ children, topInset = true, bottomInset = false, style }: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: colors.canvas,
          paddingTop: topInset ? insets.top : 0,
          paddingBottom: bottomInset ? insets.bottom + 16 : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

interface ScreenScrollProps {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  topInset?: boolean;
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A vertical scroll view that keeps taps working while the keyboard is up. */
export function ScreenScroll({
  children,
  contentContainerStyle,
  topInset = true,
  bottomInset = true,
  style,
}: ScreenScrollProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={[{ flex: 1, backgroundColor: colors.canvas }, style]}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[
        {
          paddingTop: topInset ? insets.top : 0,
          paddingBottom: bottomInset ? insets.bottom + 24 : 0,
        },
        contentContainerStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}
