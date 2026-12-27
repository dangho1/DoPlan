import { CountryField } from "@/components/CountryField";
import { AppText, Button, DateField, LogoMark } from "@/components/ui";
import {
  useCompleteOnboarding,
  useLetInBefore,
  useOnboarding,
  useRememberLetIn,
} from "@/hooks/queries/useOnboarding";
import { useUpdateUserProfile } from "@/hooks/queries/useUserProfile";
import { useTheme } from "@/hooks/useTheme";
import { deleteCurrentUserAccount } from "@/lib/accountService";
import { calculateAge } from "@/lib/dateUtils";
import { getCountry, readCountry, setCountry } from "@/lib/country";
import { useLanguage } from "@/lib/i18n";
import { getGateStep } from "@/lib/onboarding";
import { minimumAge } from "@/lib/minimumAge";
import { useIsOffline } from "@/lib/network";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Asks for the country and the birthday once, when the server does not have
 * both: accounts made with Apple or Google, which tell neither. The country
 * decides how to pay and how old somebody has to be. Accounts from before that
 * are only asked for the country, if they have none.
 */
export function CountryGate({ user, children }: { user: User; children: React.ReactNode }) {
  const { t } = useLanguage();
  const offline = useIsOffline();
  const country = readCountry(user.user_metadata?.country);
  setCountry(country);
  const { data: letInBefore } = useLetInBefore(user.id);
  const {
    data: onboarding,
    isError,
    refetch,
  } = useOnboarding(user.id, letInBefore === false);
  const step = getGateStep({ letInBefore, onboarding, failed: isError, offline, country });
  // Once in, always in: the cache is emptied when the app wakes up, and looking
  // it up again must not close the page somebody is on.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const isOpen = step === "open" || openFor === user.id;
  useEffect(() => {
    if (isOpen) setOpenFor(user.id);
  }, [isOpen, user.id]);
  useRememberLetIn(user.id, isOpen);

  // Answered on another phone, or the last step of it did not get through here.
  const answered = onboarding?.state === "done" ? readCountry(onboarding.country) : null;
  const [copyFailed, setCopyFailed] = useState(false);
  const copies = step === "askCountry" && !!answered && !copyFailed;
  useEffect(() => {
    if (!copies) return;
    void supabase.auth.updateUser({ data: { country: answered } }).then(
      ({ error }) => setCopyFailed(!!error),
      () => setCopyFailed(true),
    );
  }, [answered, copies]);

  if (isOpen) return <>{children}</>;
  if (step === "wait" || copies) return <GateMessage />;
  if (step === "offline" || step === "retry") {
    return (
      <GateMessage
        text={t(step === "offline" ? "gate.offline" : "gate.failed")}
        onRetry={step === "retry" ? () => void refetch() : undefined}
      />
    );
  }
  return <CountryScreen user={user} step={step} />;
}

function GateMessage({ text, onRetry }: { text?: string; onRetry?: () => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: spacing.lg,
        padding: spacing.xl,
        backgroundColor: colors.canvas,
      }}
    >
      <LogoMark size={64} />
      {text ? (
        <AppText variant="body" tone="secondary" align="center">
          {text}
        </AppText>
      ) : null}
      {onRetry ? <Button label={t("common.retry")} onPress={onRetry} /> : null}
    </View>
  );
}

function CountryScreen({
  user,
  step,
}: {
  user: User;
  step: "ask" | "askCountry" | "askOld";
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(getCountry);
  const saved: unknown = user.user_metadata?.birth_date;
  const [birthDate, setBirthDate] = useState(
    step === "ask" && typeof saved === "string" && calculateAge(saved) !== null ? saved : "",
  );
  const complete = useCompleteOnboarding(user.id);
  const [birthDateError, setBirthDateError] = useState<string | null>(null);
  const updateProfile = useUpdateUserProfile(user.id);
  const asksBirthDate =
    step === "ask" ||
    (step === "askOld" &&
      !user.user_metadata?.birth_date &&
      ["apple", "google"].includes(user.app_metadata?.provider ?? ""));
  const [tooYoung, setTooYoung] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // With "ask", the server has just said that nothing is answered.
  const [checking, setChecking] = useState(step !== "ask");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // It may already be chosen on another phone. Then this one only has to hear it.
  useEffect(() => {
    if (step === "ask") return;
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
  }, [step]);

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
    if (step === "ask") {
      try {
        const answer = await complete.mutateAsync({ country: value, birthDate });
        if (answer === "too_young") {
          setTooYoung(true);
          setBirthDateError(t("auth.tooYoung", { age: String(minimumAge(value)) }));
        } else if (answer === "invalid_birth_date") setBirthDateError(t("auth.invalidDob"));
        else if (answer === "invalid_country") setError(t("country.need"));
        else {
          // For the app itself. If this fails, the country is copied from the server.
          await supabase.auth.updateUser({ data: { country: value, birth_date: birthDate } });
        }
      } catch {
        setError(t("country.saveFailed"));
      }
      return setSaving(false);
    }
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
