import React, { forwardRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/hooks/useTheme";
import { translate } from "@/lib/i18n";
import { AppText } from "./AppText";

interface FieldProps extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string | null;
  icon?: keyof typeof Ionicons.glyphMap;
  secure?: boolean;
  /** A cross that empties the field, for searches. */
  clearable?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Labelled input with inline error text. Errors belong next to the field, not
 * in a system alert the person has to dismiss before fixing the value.
 */
export const Field = forwardRef<TextInput, FieldProps>(function Field(
  { label, hint, error, icon, secure = false, clearable = false, containerStyle, style, onFocus, onBlur, ...rest },
  ref,
) {
  const { colors, radius, spacing } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const borderColor = error ? colors.danger : focused ? colors.primary : colors.line;

  return (
    <View style={[{ marginBottom: spacing.sm }, containerStyle]}>
      {label ? (
        <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
          {label}
        </AppText>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: rest.multiline ? "flex-start" : "center",
          backgroundColor: colors.surface,
          borderWidth: 1.5,
          borderColor,
          borderRadius: radius.md,
          paddingHorizontal: spacing.md,
          minHeight: rest.multiline ? 96 : 50,
        }}
      >
        {icon ? (
          <Ionicons
            name={icon}
            size={18}
            color={focused ? colors.primary : colors.inkTertiary}
            style={{ marginRight: spacing.sm, marginTop: rest.multiline ? 14 : 0 }}
          />
        ) : null}
        <TextInput
          ref={ref}
          maxFontSizeMultiplier={1.5}
          {...rest}
          secureTextEntry={secure && !revealed}
          placeholderTextColor={colors.inkTertiary}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            {
              color: colors.ink,
              paddingTop: rest.multiline ? 14 : 0,
              paddingBottom: rest.multiline ? 14 : 0,
              minHeight: rest.multiline ? 92 : 48,
              textAlignVertical: rest.multiline ? "top" : "center",
            },
            style,
          ]}
        />
        {clearable && rest.value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate("common.clear")}
            onPress={() => rest.onChangeText?.("")}
            hitSlop={12}
            style={{ padding: 4, marginLeft: spacing.xs }}
          >
            <Ionicons name="close-circle" size={19} color={colors.inkTertiary} />
          </Pressable>
        ) : null}
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? translate("auth.hidePassword") : translate("auth.showPassword")}
            onPress={() => setRevealed((current) => !current)}
            hitSlop={8}
            style={{ padding: 4, marginLeft: spacing.xs }}
          >
            <Ionicons
              name={revealed ? "eye-off-outline" : "eye-outline"}
              size={19}
              color={colors.inkTertiary}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" style={{ marginTop: 5 }}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted" style={{ marginTop: 5 }}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
  },
});
