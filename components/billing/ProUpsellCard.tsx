import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { View } from "react-native";
import { AppText, Button, Card } from "../ui";
import { useTheme } from "@/hooks/useTheme";
import { getCountry } from "@/lib/country";
import { useLanguage } from "@/lib/i18n";
import { usesSwish } from "@/lib/paymentMethod";

/**
 * Quiet upsell shown where a Pro feature lives. It never blocks existing data:
 * the screen keeps rendering, only the write actions open the paywall.
 */
export function ProUpsellCard({ compact = false }: { compact?: boolean }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();

  return (
    <Card
      style={{
        borderColor: colors.primarySoft,
        backgroundColor: colors.surface,
        marginBottom: spacing.lg,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primarySoft,
          }}
        >
          <Ionicons name="sparkles" size={17} color={colors.primary} />
        </View>
        <AppText variant="subhead" style={{ flex: 1 }}>
          {t("settings.pro")}
        </AppText>
      </View>

      {compact ? null : (
        <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
          {usesSwish(getCountry()) ? `${t("pro.swish")}. ` : ""}
          {t("pro.receipts")}. {t("pro.recurring")}.
        </AppText>
      )}

      <Button
        label={t("settings.proFree")}
        icon="arrow-forward"
        iconPosition="right"
        size="sm"
        onPress={() => router.push("/paywall")}
        style={{ marginTop: spacing.md, alignSelf: "flex-start" }}
        fullWidth={false}
      />
    </Card>
  );
}
