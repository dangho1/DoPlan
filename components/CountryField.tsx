import { AppText, Field, Sheet } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { COUNTRIES } from "@/lib/countries";
import { findCountries } from "@/lib/country";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

/** Chooses the country of an account. */
export function CountryField({
  value,
  onChange,
  error,
}: {
  value: string | null;
  onChange: (code: string) => void;
  error?: string | null;
}) {
  const { t, language } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const name = value ? COUNTRIES[value]?.[language] : undefined;
  const matches = open ? findCountries(query, language) : [];
  // The one that is chosen comes first, so it does not have to be looked for.
  const found = query.trim()
    ? matches
    : [...matches].sort((a, b) => Number(b.code === value) - Number(a.code === value));

  return (
    <View style={{ marginBottom: spacing.lg }}>
      <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
        {t("country.label")}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[t("country.label"), name].filter(Boolean).join(", ")}
        onPress={() => {
          setQuery("");
          setOpen(true);
        }}
        style={{
          minHeight: 50,
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          borderRadius: radius.md,
          borderWidth: 1.5,
          borderColor: error ? colors.danger : colors.line,
          backgroundColor: colors.surface,
        }}
      >
        <AppText variant="body" tone={name ? "default" : "muted"} style={{ flex: 1 }}>
          {name ?? t("country.choose")}
        </AppText>
        <Ionicons name="chevron-down" size={16} color={colors.inkTertiary} />
      </Pressable>
      <AppText
        variant="caption"
        tone={error ? "danger" : "muted"}
        style={{ marginTop: 6 }}
      >
        {error ?? t("country.hint")}
      </AppText>

      <Sheet visible={open} onClose={() => setOpen(false)} title={t("country.label")}>
        <Field
          label=""
          accessibilityLabel={t("country.search")}
          placeholder={t("country.search")}
          icon="search-outline"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
        {/* The same height for every search, so that the sheet stays still. */}
        <View style={{ minHeight: height * 0.6 }}>
          {found.map(({ code, name: label }) => (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityState={{ selected: code === value }}
              onPress={() => {
                onChange(code);
                setOpen(false);
              }}
              style={({ pressed }) => ({
                minHeight: 46,
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <AppText
                variant="callout"
                weight={code === value ? "600" : undefined}
                style={{ flex: 1 }}
              >
                {label}
              </AppText>
              {code === value ? (
                <Ionicons name="checkmark" size={20} color={colors.primary} />
              ) : null}
            </Pressable>
          ))}
          {found.length === 0 ? (
            <AppText variant="footnote" tone="secondary">
              {t("country.none")}
            </AppText>
          ) : null}
        </View>
      </Sheet>
    </View>
  );
}
