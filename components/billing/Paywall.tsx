import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  IconButton,
  LogoMark,
  Screen,
} from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { proPitch, type ProReason } from "@/lib/proReasons";
import { PRIVACY_URL, TERMS_URL } from "@/lib/appLinks";
import {
  billingMessageKeyForKind,
  planCadence,
  perLabel,
  trialText,
  type BillingErrorKind,
  type PlanCadence,
} from "@/lib/billing";
import { fetchTrialProductIds } from "@/lib/purchases";
import { useTrialEnding } from "@/hooks/useTrialEnding";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getCountry } from "@/lib/country";
import { usesSwish } from "@/lib/paymentMethod";
import { useSubscription } from "@/lib/subscription";
import type { PurchasesPackage } from "react-native-purchases";

const ICONS: Record<ProReason, React.ComponentProps<typeof Ionicons>["name"]> = {
  receipts: "receipt-outline",
  recurring: "repeat-outline",
  swish: "phone-portrait-outline",
  adults: "person-add-outline",
  groups: "chatbubbles-outline",
  import: "download-outline",
};

const CADENCE_ORDER: PlanCadence[] = ["yearly", "monthly", "weekly", "other"];

function cadenceOf(pkg: PurchasesPackage): PlanCadence {
  return planCadence(pkg.packageType, pkg.product.subscriptionPeriod);
}

function cadenceLabel(cadence: PlanCadence): "paywall.yearly" | "paywall.monthly" | "paywall.weekly" {
  if (cadence === "yearly") return "paywall.yearly";
  if (cadence === "weekly") return "paywall.weekly";
  return "paywall.monthly";
}

/** What Pro is and costs. `reason` is what somebody just tried to do. */
export function Paywall({ reason, onClose }: { reason?: string; onClose: () => void }) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const {
    isLoading,
    isPro,
    isOwnPro,
    coveredBy,
    proStatus,
    expiresAt,
    packages,
    canPurchase,
    billingConfigured,
    purchase,
    restore,
    manage,
    refresh,
  } = useSubscription();

  const trialEnding = useTrialEnding();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { title, rest } = proPitch(reason, usesSwish(getCountry()));

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const sortedPackages = useMemo(
    () =>
      [...packages].sort(
        (a, b) => CADENCE_ORDER.indexOf(cadenceOf(a)) - CADENCE_ORDER.indexOf(cadenceOf(b)),
      ),
    [packages],
  );

  // Re-read offerings each time the paywall opens: store products can become
  // available (or recover from a network error) while the app stays running.
  useEffect(() => {
    if (billingConfigured) void refresh();
  }, [billingConfigured, refresh]);

  useEffect(() => {
    if (selectedId && sortedPackages.some((pkg) => pkg.identifier === selectedId)) return;
    if (sortedPackages.length === 0) return;
    const annual = sortedPackages.find((pkg) => cadenceOf(pkg) === "yearly");
    setSelectedId((annual ?? sortedPackages[0]).identifier);
  }, [sortedPackages, selectedId]);

  const selected = useMemo(
    () => sortedPackages.find((pkg) => pkg.identifier === selectedId) ?? sortedPackages[0] ?? null,
    [sortedPackages, selectedId],
  );

  const [trialIds, setTrialIds] = useState<string[]>([]);
  useEffect(() => {
    if (sortedPackages.length === 0) return;
    let isGone = false;
    fetchTrialProductIds(sortedPackages.map((pkg) => pkg.product.identifier))
      .then((ids) => {
        if (!isGone) setTrialIds(ids);
      })
      // Not known: then nothing free is promised.
      .catch(() => {});
    return () => {
      isGone = true;
    };
  }, [sortedPackages]);

  const trialOf = (pkg: PurchasesPackage) => {
    const trial = trialIds.includes(pkg.product.identifier)
      ? trialText(pkg.product.introPrice)
      : null;
    return trial && t(trial.key, { count: String(trial.count) });
  };
  const selectedTrial = selected && trialOf(selected);

  const errorMessageFor = (error: BillingErrorKind | "unavailable" | undefined) => {
    if (!error) return t("paywall.retry");
    if (error === "unavailable") return t("paywall.unavailableBody");
    return t(billingMessageKeyForKind(error) ?? "paywall.retry");
  };

  const handlePurchase = async () => {
    if (!selected || buying) return;
    setBuying(true);
    const result = await purchase(selected);
    setBuying(false);

    if (result.ok) {
      if (result.entitled === false) {
        // Ask to Buy / SCA: the store accepted the purchase but has not
        // confirmed it yet. Do not claim Pro is active.
        Alert.alert(
          t("paywall.errorTitle"),
          t(billingMessageKeyForKind("pending") ?? "paywall.retry"),
        );
        return;
      }
      Alert.alert(t("paywall.alreadyProTitle"), t("paywall.alreadyProBody"), [
        { text: t("paywall.close"), onPress: onClose },
      ]);
      return;
    }
    if (result.cancelled) return;

    Alert.alert(t("paywall.errorTitle"), errorMessageFor(result.error));
  };

  const handleRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    const result = await restore();
    setRestoring(false);

    if (result.ok) {
      Alert.alert(
        result.restored ? t("paywall.restoredTitle") : t("paywall.errorTitle"),
        result.restored ? t("paywall.restoredBody") : t("paywall.restoreNothing"),
      );
      return;
    }
    if (result.cancelled) return;
    Alert.alert(t("paywall.errorTitle"), errorMessageFor(result.error));
  };

  const ctaLabel = selectedTrial ? t("paywall.ctaTrial") : t("paywall.ctaSubscribe");
  const unavailable = !canPurchase;

  return (
    // On iOS it is a card that starts below the clock already.
    <Screen topInset={Platform.OS !== "ios"}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.lg,
        }}
      >
        <LogoMark size={36} />
        <IconButton icon="close" label={t("paywall.close")} onPress={onClose} />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.lg,
          paddingBottom: insets.bottom + spacing.xxxl,
          maxWidth: 640,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        {title ? (
          <AppText variant="label" tone="primary">
            {t("paywall.title")}
          </AppText>
        ) : null}
        <AppText variant={title ? "title" : "display"}>
          {t(title ? `pro.${title}` : "paywall.title")}
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.sm }}>
          {t(children.length > 0 ? "paywall.bothGetIt" : "paywall.subtitle")}
        </AppText>

        <View style={{ gap: spacing.md, marginTop: spacing.xl }}>
          {title ? (
            <AppText variant="label" tone="secondary">
              {t("paywall.alsoGet")}
            </AppText>
          ) : null}
          {rest.map((one) => (
            <View key={one} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: colors.primarySoft,
                }}
              >
                <Ionicons name={ICONS[one]} size={19} color={colors.primary} />
              </View>
              <AppText variant="callout" style={{ flex: 1 }}>
                {t(`pro.${one}`)}
              </AppText>
            </View>
          ))}
        </View>

        {isPro && billingConfigured ? (
          <View
            style={{
              marginTop: spacing.xxl,
              padding: spacing.xl,
              borderRadius: radius.lg,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.primarySoft,
              gap: spacing.sm,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
              <AppText variant="subhead">
                {coveredBy ? t("paywall.sharedTitle") : t("paywall.alreadyProTitle")}
              </AppText>
            </View>
            <AppText variant="footnote" tone="secondary">
              {coveredBy
                ? t("paywall.sharedBody", { name: coveredBy })
                : t("paywall.alreadyProBody")}
            </AppText>
            {trialEnding ? (
              <AppText variant="footnote">{trialEnding}</AppText>
            ) : expiresAt ? (
              <AppText variant="caption" tone="muted">
                {isOwnPro && proStatus.willRenew ? t("paywall.renews") : t("paywall.ends")}{" "}
                {new Date(expiresAt).toLocaleDateString(getLocale(), {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </AppText>
            ) : null}
            {isOwnPro ? (
              <Button
                label={t("paywall.manage")}
                variant="secondary"
                icon="settings-outline"
                onPress={() => {
                  void manage();
                }}
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
            <Button label={t("paywall.close")} variant="ghost" onPress={onClose} />
          </View>
        ) : (
          <>
            {isLoading ? (
              <View style={{ marginTop: spacing.xxl, gap: spacing.md }}>
                <AppText variant="footnote" tone="secondary">
                  {t("paywall.loadingPlans")}
                </AppText>
              </View>
            ) : unavailable ? (
              <View
                style={{
                  marginTop: spacing.xxl,
                  padding: spacing.xl,
                  borderRadius: radius.lg,
                  backgroundColor: colors.surfaceSunken,
                  gap: spacing.sm,
                }}
              >
                <AppText variant="subhead">{t("paywall.unavailableTitle")}</AppText>
                <AppText variant="footnote" tone="secondary">
                  {t("paywall.unavailableBody")}
                </AppText>
                {__DEV__ && !billingConfigured ? (
                  <AppText variant="caption" tone="muted">
                    Development: set EXPO_PUBLIC_REVENUECAT_IOS_KEY or
                    EXPO_PUBLIC_BILLING_DEV_UNLOCK=true.
                  </AppText>
                ) : null}
                {billingConfigured ? (
                  <Button
                    label={t("paywall.retry")}
                    variant="secondary"
                    onPress={() => void refresh()}
                    style={{ marginTop: spacing.sm }}
                  />
                ) : null}
              </View>
            ) : (
              <>
                <View style={{ gap: spacing.md, marginTop: spacing.xxl }}>
                  {sortedPackages.map((pkg) => {
                    const cadence = cadenceOf(pkg);
                    const isSelected = selected?.identifier === pkg.identifier;
                    const isBestValue = cadence === "yearly";

                    return (
                      <Pressable
                        key={pkg.identifier}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${t(cadenceLabel(cadence))}, ${pkg.product.priceString} ${t(perLabel(cadence))}`}
                        onPress={() => setSelectedId(pkg.identifier)}
                        style={{
                          padding: spacing.lg,
                          borderRadius: radius.lg,
                          borderWidth: isSelected ? 2 : 1,
                          borderColor: isSelected ? colors.primary : colors.line,
                          backgroundColor: isSelected ? colors.primarySoft : colors.surface,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: spacing.md,
                        }}
                      >
                        <View style={{ gap: 2, flex: 1 }}>
                          <View
                            style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
                          >
                            <AppText variant="subhead">
                              {cadence === "other"
                                ? pkg.product.title
                                : t(cadenceLabel(cadence))}
                            </AppText>
                            {isBestValue ? (
                              <View
                                style={{
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                  borderRadius: radius.pill,
                                  backgroundColor: colors.primary,
                                }}
                              >
                                <AppText variant="caption" tone="inverse">
                                  {t("paywall.bestValue")}
                                </AppText>
                              </View>
                            ) : null}
                          </View>
                          <AppText variant="footnote" tone="secondary">
                            {pkg.product.priceString} {t(perLabel(cadence))}
                          </AppText>
                        </View>

                        <View style={{ alignItems: "flex-end", gap: 4 }}>
                          {trialOf(pkg) ? (
                            <AppText variant="caption" tone="primary">
                              {trialOf(pkg)}
                            </AppText>
                          ) : null}
                          <Ionicons
                            name={isSelected ? "radio-button-on" : "radio-button-off"}
                            size={20}
                            color={isSelected ? colors.primary : colors.inkTertiary}
                          />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                <Button
                  label={ctaLabel}
                  size="lg"
                  loading={buying}
                  disabled={!selected || buying}
                  onPress={handlePurchase}
                  style={{ marginTop: spacing.xl }}
                />
                {selected ? (
                  <AppText
                    variant="footnote"
                    tone="secondary"
                    align="center"
                    style={{ marginTop: spacing.sm }}
                  >
                    {t(selectedTrial ? "paywall.paysLater" : "paywall.paysNow", {
                      trial: selectedTrial ?? "",
                      price: `${selected.product.priceString} ${t(perLabel(cadenceOf(selected)))}`,
                    })}
                  </AppText>
                ) : null}
              </>
            )}

            <View
              style={{
                flexDirection: "row",
                gap: spacing.sm,
                alignItems: "flex-start",
                marginTop: spacing.lg,
              }}
            >
              <Ionicons name="people-outline" size={16} color={colors.inkTertiary} />
              <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
                {t("paywall.familyNote")}
              </AppText>
            </View>

            <Button
              label={t("paywall.restore")}
              variant="ghost"
              loading={restoring}
              disabled={!billingConfigured || restoring}
              onPress={handleRestore}
              style={{ marginTop: spacing.lg }}
            />

            <AppText
              variant="caption"
              tone="muted"
              style={{ marginTop: spacing.lg, lineHeight: 17 }}
            >
              {t("paywall.legal")}
            </AppText>

            <View
              style={{
                flexDirection: "row",
                justifyContent: "center",
                gap: spacing.xl,
                marginTop: spacing.md,
              }}
            >
              <Pressable
                accessibilityRole="link"
                onPress={() => Linking.openURL(TERMS_URL)}
                hitSlop={8}
              >
                <AppText variant="caption" tone="primary">
                  {t("settings.terms")}
                </AppText>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                onPress={() => Linking.openURL(PRIVACY_URL)}
                hitSlop={8}
              >
                <AppText variant="caption" tone="primary">
                  {t("settings.privacy")}
                </AppText>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
