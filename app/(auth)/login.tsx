import { alertFailed } from "@/lib/alertNotSaved";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, DateField, Field, LogoMark } from "../../components/ui";
import { CountryField } from "../../components/CountryField";
import { SocialSignIn, TermsNote } from "../../components/SocialSignIn";
import { useTheme } from "../../hooks/useTheme";
import { authErrorKey } from "../../lib/authErrors";
import { readCountry } from "../../lib/country";
import { useLanguage } from "../../lib/i18n";
import { getRegion } from "../../lib/region";
import { supabase } from "../../lib/supabase";
import { getAuthRedirectUrl } from "../../lib/authRedirect";
import { contactSupport } from "../../lib/support";
import { track } from "../../lib/analytics";
import { minimumAge } from "../../lib/minimumAge";
import { calculateAge } from "../../lib/userProfileService";

interface AuthFormProps {
  initialTab?: "login" | "signup";
  email: string;
  onEmailChange: (email: string) => void;
  onBack: () => void;
  onForgotPassword: () => void;
}

type Errors = Partial<
  Record<"firstName" | "lastName" | "birthDate" | "country" | "email" | "password" | "confirmPassword", string>
>;

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function AuthForm({
  initialTab = "signup",
  email,
  onEmailChange,
  onBack,
  onForgotPassword,
}: AuthFormProps) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<"signup" | "login">(initialTab);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [country, setCountry] = useState(() => readCountry(getRegion()));
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentReason, setSentReason] = useState<"signup" | "unconfirmed">(
    "signup",
  );
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Supabase rate-limits confirmation e-mails, so keep the resend button
  // disabled for a minute after a successful request instead of surfacing a
  // 429 the user cannot act on.
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resendConfirmation = async () => {
    if (!sentTo || resending || cooldown > 0) return;

    setResending(true);
    setResent(false);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: sentTo,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    });
    setResending(false);

    if (error) {
      setErrors({
        email:
          t("auth.resendFailed"),
      });
      return;
    }

    setErrors({});
    setResent(true);
    setCooldown(60);
  };

  const clearError = (key: keyof Errors) =>
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));

  const validate = () => {
    const next: Errors = {};
    if (!isEmail(email)) next.email = t("auth.validEmail");
    if (password.length < 6) next.password = t("auth.minCharacters");

    if (mode === "signup") {
      if (!firstName.trim()) next.firstName = t("auth.enterFirstName");
      if (!lastName.trim()) next.lastName = t("auth.enterLastName");
      if (!birthDate) next.birthDate = t("auth.chooseDob");
      if (!country) next.country = t("country.need");
      if (password !== confirmPassword) next.confirmPassword = t("auth.passwordsDontMatch");
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  async function signInWithEmail() {
    if (!validate()) return;
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (!error) return;

    const normalized = error.message.toLowerCase();
    const needsConfirmation =
      normalized.includes("email not confirmed") ||
      normalized.includes("email not verified") ||
      normalized.includes("confirm your email");

    if (needsConfirmation) {
      setSentReason("unconfirmed");
      setSentTo(email.trim());
      setResent(false);
      setCooldown(0);
      return;
    }

    setErrors({
      [normalized.includes("password") ? "password" : "email"]: t(authErrorKey(error.message)),
    });
  }

  async function signUpWithEmail() {
    if (!validate()) return;

    const age = calculateAge(birthDate);
    if (age < 1 || age > 120) {
      setErrors({ birthDate: t("auth.invalidDob") });
      return;
    }
    if (age < minimumAge(country)) {
      setErrors({ birthDate: t("auth.tooYoung", { age: String(minimumAge(country)) }) });
      return;
    }

    setLoading(true);

    const {
      data: { session, user },
      error,
    } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: getAuthRedirectUrl(),
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          birth_date: birthDate,
          country,
          phone_number: phoneNumber.trim() || null,
          age,
        },
      },
    });

    setLoading(false);

    if (error) {
      if (error.message.toLowerCase().includes("already registered")) {
        setErrors({ email: t("auth.emailRegistered") });
      } else {
        Alert.alert(t("auth.createFailed"), t(authErrorKey(error.message)));
      }
      return;
    }

    if (!session?.user && !user) {
      alertFailed(t("auth.createFailed"));
      return;
    }

    // For an address that already has an account, Supabase sends no email and
    // returns no error, only a user without identities.
    if (!session && user?.identities?.length === 0) {
      setErrors({ email: t("auth.emailRegistered") });
      return;
    }

    track("account_created");
    setSentReason("signup");
    setResent(false);
    setCooldown(0);
    setSentTo(email.trim());
  }

  const switchMode = () => {
    setMode((current) => (current === "login" ? "signup" : "login"));
    setErrors({});
    setPassword("");
    setConfirmPassword("");
  };

  if (sentTo) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          paddingTop: insets.top + spacing.xxl,
          paddingBottom: insets.bottom + spacing.xl,
          paddingHorizontal: spacing.lg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: colors.primarySoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="mail-unread-outline" size={32} color={colors.primary} />
        </View>
        <AppText variant="title" align="center" style={{ marginTop: spacing.xl }}>
          {t("auth.checkInbox")}
        </AppText>
        <AppText variant="body" tone="secondary" align="center" style={{ marginTop: spacing.sm }}>
          {sentReason === "unconfirmed"
            ? t("auth.unconfirmedBody", { email: sentTo })
            : t("auth.checkEmailBodySignIn", { email: sentTo })}
        </AppText>

        <Button
          label={
            cooldown > 0
              ? t("auth.resendIn", { count: `${cooldown}` })
              : t("auth.resendConfirmation")
          }
          variant="secondary"
          onPress={resendConfirmation}
          loading={resending}
          disabled={cooldown > 0}
          style={{ marginTop: spacing.xl }}
        />
        {resent ? (
          <AppText
            variant="footnote"
            tone="primary"
            align="center"
            style={{ marginTop: spacing.sm }}
          >
            {t("auth.confirmSentNote")}
          </AppText>
        ) : null}
        {errors.email ? (
          <AppText
            variant="footnote"
            tone="danger"
            align="center"
            style={{ marginTop: spacing.sm, maxWidth: 300 }}
          >
            {errors.email}
          </AppText>
        ) : null}

        <Button
          label={t("auth.backToSignIn")}
          onPress={() => {
            setSentTo(null);
            setMode("login");
            setPassword("");
            setConfirmPassword("");
            setResent(false);
            setCooldown(0);
            setErrors({});
          }}
          style={{ marginTop: spacing.xxl }}
        />
        <Button
          label={t("auth.useDifferentEmail")}
          variant="ghost"
          onPress={() => {
            setSentTo(null);
            setResent(false);
            setCooldown(0);
            setErrors({});
          }}
          style={{ marginTop: spacing.sm }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={contactSupport}
          hitSlop={8}
          style={{ alignSelf: "center", paddingVertical: spacing.md }}
        >
          <AppText variant="footnote" tone="secondary">
            {t("support.needHelp")}
          </AppText>
        </Pressable>
      </View>
    );
  }

  const isSignup = mode === "signup";

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View
        style={{
          paddingTop: insets.top + spacing.sm,
          paddingHorizontal: spacing.lg,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("auth.backToSignIn")}
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, justifyContent: "center", marginLeft: -8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        contentContainerStyle={{
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.lg,
        }}
      >
        <LogoMark size={44} style={{ marginTop: spacing.sm }} />

        <AppText variant="title" style={{ marginTop: spacing.xl }}>
          {isSignup ? t("auth.createTitle") : t("auth.welcomeBack")}
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
          {isSignup
            ? t("auth.createSubtitle")
            : t("auth.signInSubtitle")}
        </AppText>

        <View style={{ marginTop: spacing.xxl }}>
          {isSignup ? (
            <>
              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <Field
                  label={t("auth.firstName")}
                  value={firstName}
                  onChangeText={(value) => {
                    setFirstName(value);
                    clearError("firstName");
                  }}
                  error={errors.firstName}
                  textContentType="givenName"
                  autoCapitalize="words"
                  containerStyle={{ flex: 1 }}
                />
                <Field
                  label={t("auth.lastName")}
                  value={lastName}
                  onChangeText={(value) => {
                    setLastName(value);
                    clearError("lastName");
                  }}
                  error={errors.lastName}
                  textContentType="familyName"
                  autoCapitalize="words"
                  containerStyle={{ flex: 1 }}
                />
              </View>

              <DateField
                label={t("auth.dob")}
                value={birthDate}
                onChange={(value) => {
                  setBirthDate(value);
                  clearError("birthDate");
                }}
                error={errors.birthDate}
                maximumDate={new Date()}
                hint={t("auth.dobHint")}
                mode="wheels"
              />

              <CountryField
                value={country}
                onChange={(code) => {
                  setCountry(code);
                  clearError("country");
                  // How old you have to be depends on it.
                  clearError("birthDate");
                }}
                error={errors.country}
              />

              <Field
                label={t("auth.phoneOptional")}
                value={phoneNumber}
                // As it is written: a number looks different in each country.
                onChangeText={setPhoneNumber}
                maxLength={25}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                placeholder={t("auth.phonePlaceholder")}
              />
            </>
          ) : null}

          <Field
            label={t("auth.email")}
            value={email}
            onChangeText={(value) => {
              onEmailChange(value);
              clearError("email");
            }}
            error={errors.email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            placeholder={t("auth.emailPlaceholder")}
            icon="mail-outline"
          />

          <Field
            label={t("auth.password")}
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              clearError("password");
            }}
            error={errors.password}
            secure
            autoCapitalize="none"
            textContentType={isSignup ? "newPassword" : "password"}
            placeholder={t("auth.passwordPlaceholder")}
            icon="lock-closed-outline"
            returnKeyType={isSignup ? "next" : "go"}
            onSubmitEditing={isSignup ? undefined : signInWithEmail}
          />

          {isSignup ? (
            <Field
              label={t("auth.confirmPassword")}
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value);
                clearError("confirmPassword");
              }}
              error={errors.confirmPassword}
              secure
              autoCapitalize="none"
              textContentType="newPassword"
              placeholder={t("auth.confirmPlaceholder")}
              icon="lock-closed-outline"
              returnKeyType="go"
              onSubmitEditing={signUpWithEmail}
            />
          ) : null}

          <Button
            label={isSignup ? t("auth.createAccount") : t("auth.signIn")}
            size="lg"
            loading={loading}
            onPress={isSignup ? signUpWithEmail : signInWithEmail}
            style={{ marginTop: spacing.xs }}
          />

          {!isSignup ? (
            <Pressable
              accessibilityRole="button"
              onPress={onForgotPassword}
              hitSlop={8}
              style={{ alignSelf: "center", paddingVertical: spacing.lg }}
            >
              <AppText variant="callout" tone="primary" weight="600">
                {t("auth.forgot")}
              </AppText>
            </Pressable>
          ) : null}

          {/* Whoever began with Apple or Google has no password to write. */}
          {!isSignup ? (
            <View style={{ gap: 10, marginBottom: spacing.md }}>
              <SocialSignIn />
            </View>
          ) : null}

          <View
            style={{
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              marginTop: spacing.sm,
              gap: 6,
            }}
          >
            <AppText variant="callout" tone="secondary">
              {isSignup ? t("auth.haveAccount") : t("auth.newTo")}
            </AppText>
            <Pressable accessibilityRole="button" onPress={switchMode} hitSlop={8}>
              <AppText variant="callout" tone="primary" weight="600">
                {isSignup ? t("auth.signIn") : t("auth.createOne")}
              </AppText>
            </Pressable>
          </View>

          <Pressable
          accessibilityRole="button"
          onPress={contactSupport}
          hitSlop={8}
          style={{ alignSelf: "center", paddingVertical: spacing.md }}
        >
          <AppText variant="footnote" tone="secondary">
            {t("support.needHelp")}
          </AppText>
        </Pressable>
          {!isSignup ? <TermsNote /> : null}
        </View>
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
