import { CountryField } from "@/components/CountryField";
import { AppText, Button, DateField, LogoMark } from "@/components/ui";
import { useUpdateUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { deleteCurrentUserAccount } from "@/lib/accountService";
import { calculateAge } from "@/lib/dateUtils";
import { getCountry, readCountry, setCountry } from "@/lib/country";
import { useLanguage } from "@/lib/i18n";
import { minimumAge } from "@/lib/minimumAge";
import { useIsOffline } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Asks for the country once, when the account has none: accounts from before
 * it was asked for, and those made with Apple or Google. It decides how to pay.
 * Those two do not tell the birthday either, so it is asked for here.
 */
export function CountryGate({ user, children }: { user: User; children: React.ReactNode }) {
  const offline = useIsOffline();
  const country = readCountry(user.user_metadata?.country);
  setCountry(country);
  // Without internet it can't be saved. The phone's own region does until then.
  return country || offline ? <>{children}</> : <CountryScreen user={user} />;
}

function CountryScreen({ user }: { user: User }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(getCountry);
  const [birthDate, setBirthDate] = useState("");
  const [birthDateError, setBirthDateError] = useState<string | null>(null);
  const updateProfile = useUpdateUserProfile(user.id);
  const asksBirthDate =
    !user.user_metadata?.birth_date &&
    ["apple", "google"].includes(user.app_metadata?.provider ?? "");
  const [tooYoung, setTooYoung] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // It may already be chosen on another phone. Then this one only has to hear it.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
      if (readCountry(data.user?.user_metadata?.country)) {
        const { error: failed } = await supabase.auth.refreshSession();
        if (!failed) return;
      }
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    if (!value) return setError(t("country.need"));
    const age = birthDate ? calculateAge(birthDate) : null;
    if (asksBirthDate) {
      if (!birthDate) return setBirthDateError(t("auth.chooseDob"));
      if (age === null || age > 120) return setBirthDateError(t("auth.invalidDob"));
      if (age < minimumAge(value)) {
        setTooYoung(true);
        return setBirthDateError(t("auth.tooYoung", { age: String(minimumAge(value)) }));
      }
    }
    setSaving(true);
    setError(null);
    if (age) {
      try {
        await updateProfile.mutateAsync({ birth_date: birthDate, age });
      } catch {
        setBirthDateError(t("auth.dobSaveFailed"));
        setSaving(false);
        return;
      }
    }
    // The layout hears about the change and lets the app through.
    const { error: failed } = await supabase.auth.updateUser({ data: { country: value } });
    if (failed) setError(t("country.saveFailed"));
    setSaving(false);
  };

  // The account is already made by then, so nothing about them should stay.
  const leave = async () => {
    setDeleting(true);
    const { error: failed } = await deleteCurrentUserAccount();
    if (failed) setError(t("settings.deleteError"));
    setDeleting(false);
  };

  const askToLeave = () =>
    Alert.alert(t("auth.removeAccountAsk"), t("auth.removeAccountBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("auth.removeAccount"), style: "destructive", onPress: () => void leave() },
    ]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.canvas,
        paddingTop: insets.top + spacing.xxl,
        paddingBottom: insets.bottom + spacing.lg,
        paddingHorizontal: spacing.lg,
      }}
    >
      <LogoMark size={44} />
      {checking ? null : (
        <>
          <AppText variant="title" style={{ marginTop: spacing.xl }}>
            {t("country.title")}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            style={{ marginTop: spacing.xs, marginBottom: spacing.xxl }}
          >
            {t("country.body")}
          </AppText>
          <CountryField
            value={value}
            onChange={(code) => {
              setValue(code);
              setError(null);
              setTooYoung(false);
              setBirthDateError(null);
            }}
            error={error}
          />
          {asksBirthDate ? (
            <DateField
              label={t("auth.dob")}
              value={birthDate}
              onChange={(date) => {
                setBirthDate(date);
                setTooYoung(false);
                setBirthDateError(null);
              }}
              error={birthDateError}
              maximumDate={new Date()}
              hint={t("auth.dobHint")}
              mode="wheels"
            />
          ) : null}
          <View style={{ flex: 1 }} />
          {tooYoung ? (
            <Button
              label={t("auth.removeAccount")}
              variant="danger"
              size="lg"
              loading={deleting}
              onPress={askToLeave}
            />
          ) : (
            <Button label={t("start.next")} size="lg" loading={saving} onPress={save} />
          )}
        </>
      )}
    </View>
  );
}
