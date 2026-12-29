import { Ionicons } from "@expo/vector-icons";
import { deleteCurrentUserAccount, signOut } from "@/lib/accountService";
import { useChildren } from "@/hooks/queries/useChildren";
import { useUpdateCurrency } from "@/hooks/queries/useExpenses";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { CurrencySheet } from "@/components/payments/CurrencySheet";
import { commonCurrency } from "@/lib/currency";
import { HOUSEHOLD_TEXT } from "@/components/HouseholdChoices";
import { HouseholdSheet } from "@/components/HouseholdSheet";
import { useFamilySchedule } from "@/hooks/queries/useFamilySchedule";
import { asksWith, readHouseholdProposal } from "@/lib/householdProposal";
import { useIsKid } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { shownHousehold } from "@/lib/household";
import { useTheme } from "@/hooks/useTheme";
import { version } from "@/app-version";
import { router } from "expo-router";
import React, { useState } from "react";
import { Alert, Linking, Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  Chip,
  Field,
  ScreenHeader,
  Section,
  Sheet,
} from "../../components/ui";
import { supabase } from "../../lib/supabase";
import { getAuthRedirectUrl } from "../../lib/authRedirect";
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "../../lib/appLinks";
import { useLanguage } from "../../lib/i18n";
import { useSubscription } from "../../lib/subscription";
import { BlockedUsersSheet } from "../../components/chat/BlockedUsersSheet";

/** Taken in both languages, in small or capital letters. */
const DELETE_WORDS = ["DELETE", "RADERA"];

export default function SettingsScreen() {
  const { colors, spacing } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { isPro, coveredBy } = useSubscription();
  const [loading, setLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const isKid = useIsKid();
  const { household: answered } = useHousehold();
  const household = shownHousehold(answered, children.length > 0);
  const { children: family } = useFamilySchedule(user?.id);
  /** Who has been asked whether it is ok, and has not answered. */
  const waitsFor = [
    ...new Set(
      (family ?? [])
        .filter(
          ({ pending }) =>
            asksWith(household) &&
            pending &&
            readHouseholdProposal(pending, user?.id ?? null) === household,
        )
        .flatMap(({ others }) => others.map((other) => other.name || t("child.guardian"))),
    ),
  ].join(", ");
  const [householdOpen, setHouseholdOpen] = useState(false);
  const updateCurrency = useUpdateCurrency();
  const currency = commonCurrency(children);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleLogout = async () => {
    setLoading(true);
    const { error: signOutError } = await signOut();
    setLoading(false);
    if (signOutError) Alert.alert(t("settings.signOutError"), t("common.tryAgain"));
  };

  const handleResetPassword = async () => {
    setLoading(true);
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user?.email) {
      setLoading(false);
      Alert.alert(t("settings.resetEmailMissing"), t("settings.resetEmailMissingBody"));
      return;
    }

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      user.email,
      { redirectTo: getAuthRedirectUrl() },
    );
    setLoading(false);

    if (resetError) {
      Alert.alert(t("settings.resetEmailError"), t("common.tryAgain"));
      return;
    }
    Alert.alert(t("settings.resetEmailSentTitle"), t("settings.resetEmailSentBody"));
  };

  const handleDeleteAccount = async () => {
    if (!DELETE_WORDS.includes(confirmation.trim().toUpperCase())) {
      setError(t("settings.typeToConfirm", { word: t("settings.deleteWord") }));
      return;
    }

    setLoading(true);
    setError(null);
    const { error: deleteError } = await deleteCurrentUserAccount();
    setLoading(false);

    if (deleteError) {
      console.warn("[account] could not delete it:", deleteError);
      setError(t("settings.deleteError"));
      return;
    }

    setDeleteOpen(false);
    router.replace("/");
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader title={t("settings.title")} showBack />
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + 32,
        }}
      >
        <Section title={t("settings.account")}>
          <Card padded={false}>
            <View style={{ padding: spacing.lg, gap: spacing.sm }}>
              <Button
                label={t("settings.sendReset")}
                variant="secondary"
                icon="mail-outline"
                onPress={handleResetPassword}
                loading={loading}
              />
              <Button
                label={t("settings.signOut")}
                variant="ghost"
                icon="log-out-outline"
                onPress={handleLogout}
                disabled={loading}
              />
            </View>
          </Card>
        </Section>

        <Section title={t("settings.pro")}>
          <Card padded={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.pro")}
              onPress={() => router.push("/paywall")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
              }}
            >
              <Ionicons
                name={isPro ? "checkmark-circle" : "sparkles"}
                size={20}
                color={isPro ? colors.primary : colors.ink}
              />
              <View style={{ flex: 1 }}>
                <AppText variant="callout">
                  {isPro ? t("settings.proActive") : t("settings.proFree")}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {coveredBy
                    ? t("settings.proShared", { name: coveredBy })
                    : t("paywall.benefitCosts")}
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
          </Card>
        </Section>

        <Section
          title={t("settings.language")}
          description={t("settings.languageDescription")}
        >
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Chip
              label="English"
              selected={language === "en"}
              onPress={() => setLanguage("en")}
            />
            <Chip
              label="Svenska"
              selected={language === "sv"}
              onPress={() => setLanguage("sv")}
            />
          </View>
        </Section>

        <Section title={t("settings.preferences")}>
          <Card padded={false}>
            {isKid ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t("household.title")}, ${t(HOUSEHOLD_TEXT[household].label)}`}
                onPress={() => {
                  // A save whose answer never reached this page would keep the
                  // choices locked behind a spinner.
                  setHouseholdOpen(true);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  padding: spacing.lg,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.line,
                }}
              >
                <Ionicons name="home-outline" size={20} color={colors.ink} />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout">{t("household.title")}</AppText>
                  <AppText variant="caption" tone="secondary">
                    {t(HOUSEHOLD_TEXT[household].label)}
                  </AppText>
                  {waitsFor ? (
                    <AppText variant="caption" tone="secondary">
                      {t("household.waitsFor", { name: waitsFor })}
                    </AppText>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("guide.title")}
              onPress={() => router.push("/guides")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
            >
              <Ionicons name="help-circle-outline" size={20} color={colors.ink} />
              <AppText variant="callout" style={{ flex: 1 }}>
                {t("guide.title")}
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.notifications")}
              onPress={() => router.push("/notifications")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
              }}
            >
              <Ionicons
                name="notifications-outline"
                size={20}
                color={colors.ink}
              />
              <AppText variant="callout" style={{ flex: 1 }}>
                {t("settings.notifications")}
              </AppText>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.inkTertiary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("calendarLink.title")}
              onPress={() => router.push("/phone-calendar")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
                borderTopWidth: 1,
                borderTopColor: colors.line,
              }}
            >
              <Ionicons name="calendar-outline" size={20} color={colors.ink} />
              <AppText variant="callout" style={{ flex: 1 }}>
                {t("calendarLink.title")}
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
            {children.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t("settings.currency")}, ${currency ?? t("settings.currencyDiffers")}`}
                onPress={() => setCurrencyOpen(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  padding: spacing.lg,
                  borderTopWidth: 1,
                  borderTopColor: colors.line,
                }}
              >
                <Ionicons name="cash-outline" size={20} color={colors.ink} />
                <AppText variant="callout" style={{ flex: 1 }}>
                  {t("settings.currency")}
                </AppText>
                <AppText variant="footnote" tone="secondary">
                  {currency ?? t("settings.currencyDiffers")}
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.blocked")}
              onPress={() => setBlockedOpen(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.lg,
                borderTopWidth: 1,
                borderTopColor: colors.line,
              }}
            >
              <Ionicons name="ban-outline" size={20} color={colors.ink} />
              <AppText variant="callout" style={{ flex: 1 }}>
                {t("settings.blocked")}
              </AppText>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.inkTertiary}
              />
            </Pressable>
          </Card>
        </Section>

        <Section
          title={t("settings.deleteAccount")}
          description={t("settings.deleteDescription")}
        >
          <Button
            label={t("settings.deleteCta")}
            variant="danger"
            icon="trash-outline"
            onPress={() => {
              setConfirmation("");
              setError(null);
              setDeleteOpen(true);
            }}
          />
        </Section>

        <Section title={t("settings.legal")}>
          <Card padded={false}>
            <LegalRow
              label={t("settings.terms")}
              icon="document-text-outline"
              onPress={() => Linking.openURL(TERMS_URL)}
            />
            <LegalRow
              label={t("settings.privacy")}
              icon="lock-closed-outline"
              onPress={() => Linking.openURL(PRIVACY_URL)}
            />
            <LegalRow
              label={t("settings.support")}
              icon="mail-outline"
              onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            />
          </Card>
        </Section>

        <AppText variant="caption" tone="muted" align="center" style={{ marginTop: spacing.lg }}>
          DoPlan {version}
        </AppText>
      </KeyboardAwareScrollView>

      {user ? (
        <HouseholdSheet
          userId={user.id}
          hasChildren={children.length > 0}
          visible={householdOpen}
          onClose={() => setHouseholdOpen(false)}
        />
      ) : null}

      <CurrencySheet
        visible={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        hint={t("settings.currencyHint")}
        value={currency}
        onChange={(code) => {
          setCurrencyOpen(false);
          if (code === currency) return;
          updateCurrency.mutate(
            { childIds: children.map(({ id }) => id), currency: code },
            {
              onError: () => Alert.alert(t("expenses.currencyFailed"), t("common.tryAgain")),
            },
          );
        }}
      />

      <BlockedUsersSheet visible={blockedOpen} onClose={() => setBlockedOpen(false)} />

      <Sheet
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t("settings.deleteSheetTitle")}
        subtitle={t("settings.deleteSheetBody")}
        footer={
          <View style={{ gap: spacing.sm }}>
            <Button
              label={t("settings.deleteForever")}
              variant="danger"
              loading={loading}
              disabled={!DELETE_WORDS.includes(confirmation.trim().toUpperCase())}
              onPress={handleDeleteAccount}
            />
            <Button label={t("settings.keepAccount")} variant="ghost" onPress={() => setDeleteOpen(false)} />
          </View>
        }
      >
        <Field
          label={t("settings.typeToConfirm", { word: t("settings.deleteWord") })}
          value={confirmation}
          onChangeText={(value) => {
            setConfirmation(value);
            setError(null);
          }}
          error={error}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={t("settings.deleteWord")}
        />
      </Sheet>

      <KeyboardToolbar />
    </View>
  );
}

function LegalRow({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const { colors, spacing } = useTheme();
  const { language, setLanguage, t } = useLanguage();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.lg,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
      <AppText variant="callout" style={{ flex: 1 }}>
        {label}
      </AppText>
      <Ionicons name="open-outline" size={16} color={colors.inkTertiary} />
    </Pressable>
  );
}
