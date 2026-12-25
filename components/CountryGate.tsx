import { CountryField } from "@/components/CountryField";
import { AppText, Button, DateField, LogoMark } from "@/components/ui";
import { useUpdateUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { calculateAge } from "@/lib/dateUtils";
import { getCountry, readCountry, setCountry } from "@/lib/country";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Asks for the country once, when the account has none: accounts from before
 * it was asked for, and those made with Apple or Google. It decides how to pay.
 * Those two do not tell the birthday either, so it can be given here.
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
    if (birthDate && (!age || age > 120)) return setBirthDateError(t("auth.invalidDob"));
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

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.canvas,
        paddingTop: insets.top + spacing.xxl,
        paddingBottom: insets.bottom + spacing.lg,
        paddingHorizontal: spacing.xxl,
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
            }}
            error={error}
          />
          {asksBirthDate ? (
            <DateField
              label={t("auth.dobOptional")}
              value={birthDate}
              onChange={(date) => {
                setBirthDate(date);
                setBirthDateError(null);
              }}
              error={birthDateError}
              maximumDate={new Date()}
              hint={t("auth.dobHint")}
              mode="wheels"
            />
          ) : null}
          <View style={{ flex: 1 }} />
          <Button label={t("start.next")} size="lg" loading={saving} onPress={save} />
        </>
      )}
    </View>
  );
}
