import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, DateField, Field, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { supabase } from "../../lib/supabase";
import { getAuthRedirectUrl } from "../../lib/authRedirect";
import { track } from "../../lib/analytics";
import { calculateAge } from "../../lib/userProfileService";

interface AuthFormProps {
  initialTab?: "login" | "signup";
  onBack: () => void;
  onForgotPassword: () => void;
}

type Errors = Partial<
  Record<"firstName" | "lastName" | "birthDate" | "email" | "password" | "confirmPassword", string>
>;

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function AuthForm({
  initialTab = "signup",
  onBack,
  onForgotPassword,
}: AuthFormProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<"signup" | "login">(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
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
          "Couldn't resend the confirmation email right now. Try again in a minute.",
      });
      return;
    }

    setErrors({});
    setResent(true);
    setCooldown(60);
  };

  const clearError = (key: keyof Errors) =>
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));

  const formatPhoneNumber = (text: string) => {
    const numbers = text.replace(/\D/g, "").slice(0, 10);
    if (numbers.length <= 3) setPhoneNumber(numbers);
    else if (numbers.length <= 6) setPhoneNumber(`(${numbers.slice(0, 3)}) ${numbers.slice(3)}`);
    else
      setPhoneNumber(`(${numbers.slice(0, 3)}) ${numbers.slice(3, 6)}-${numbers.slice(6)}`);
  };

  const validate = () => {
    const next: Errors = {};
    if (!isEmail(email)) next.email = "Enter a valid email address.";
    if (password.length < 6) next.password = "Use at least 6 characters.";

    if (mode === "signup") {
      if (!firstName.trim()) next.firstName = "Enter your first name.";
      if (!lastName.trim()) next.lastName = "Enter your last name.";
      if (!birthDate) next.birthDate = "Choose your date of birth.";
      if (password !== confirmPassword) next.confirmPassword = "Passwords don't match.";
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
      password: error.message.toLowerCase().includes("password")
        ? error.message
        : undefined,
      email: error.message.toLowerCase().includes("password") ? undefined : error.message,
    });
  }

  async function signUpWithEmail() {
    if (!validate()) return;

    const age = calculateAge(birthDate);
    if (age < 1 || age > 120) {
      setErrors({ birthDate: "Enter a valid date of birth." });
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
          phone_number: phoneNumber.trim() || null,
          age,
        },
      },
    });

    setLoading(false);

    if (error) {
      if (error.message.toLowerCase().includes("already registered")) {
        setErrors({ email: "That email is already registered. Sign in instead." });
      } else {
        Alert.alert("Couldn't create your account", error.message);
      }
      return;
    }

    if (!session?.user && !user) {
      Alert.alert("Couldn't create your account", "Please try again.");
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
          paddingHorizontal: spacing.xxl,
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
          Check your inbox
        </AppText>
        <AppText variant="body" tone="secondary" align="center" style={{ marginTop: spacing.sm }}>
          {sentReason === "unconfirmed"
            ? `${sentTo} is not confirmed yet. Resend the link below, open it, then come back and sign in.`
            : `We sent a confirmation link to ${sentTo}. Open it, then come back and sign in.`}
        </AppText>

        <Button
          label={
            cooldown > 0
              ? `Resend in ${cooldown}s`
              : "Resend confirmation email"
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
            Confirmation email sent. It can take a minute to arrive.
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
          label="Back to sign in"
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
          label="Use a different email"
          variant="ghost"
          onPress={() => {
            setSentTo(null);
            setResent(false);
            setCooldown(0);
            setErrors({});
          }}
          style={{ marginTop: spacing.sm }}
        />
      </View>
    );
  }

  const isSignup = mode === "signup";

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bottomOffset={24}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.sm,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.xxl,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, justifyContent: "center", marginLeft: -8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>

        <LogoMark size={44} style={{ marginTop: spacing.xl }} />

        <AppText variant="title" style={{ marginTop: spacing.xl }}>
          {isSignup ? "Create your account" : "Welcome back"}
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
          {isSignup
            ? "A few details and your family calendar is ready."
            : "Sign in to pick up where you left off."}
        </AppText>

        <View style={{ marginTop: spacing.xxl }}>
          {isSignup ? (
            <>
              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <Field
                  label="First name"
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
                  label="Last name"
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
                label="Date of birth"
                value={birthDate}
                onChange={(value) => {
                  setBirthDate(value);
                  clearError("birthDate");
                }}
                error={errors.birthDate}
                maximumDate={new Date()}
                hint="Used to personalise the app. Never shown to other families."
                mode="wheels"
              />

              <Field
                label="Phone number (optional)"
                value={phoneNumber}
                onChangeText={formatPhoneNumber}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                placeholder="(555) 123-4567"
              />
            </>
          ) : null}

          <Field
            label="Email"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              clearError("email");
            }}
            error={errors.email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            placeholder="you@example.com"
            icon="mail-outline"
          />

          <Field
            label="Password"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              clearError("password");
            }}
            error={errors.password}
            secure
            autoCapitalize="none"
            textContentType={isSignup ? "newPassword" : "password"}
            placeholder="At least 6 characters"
            icon="lock-closed-outline"
            returnKeyType={isSignup ? "next" : "go"}
            onSubmitEditing={isSignup ? undefined : signInWithEmail}
          />

          {isSignup ? (
            <Field
              label="Confirm password"
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value);
                clearError("confirmPassword");
              }}
              error={errors.confirmPassword}
              secure
              autoCapitalize="none"
              textContentType="newPassword"
              placeholder="Repeat your password"
              icon="lock-closed-outline"
              returnKeyType="go"
              onSubmitEditing={signUpWithEmail}
            />
          ) : null}

          <Button
            label={isSignup ? "Create account" : "Sign in"}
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
                Forgot your password?
              </AppText>
            </Pressable>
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
              {isSignup ? "Already have an account?" : "New to DoPlan?"}
            </AppText>
            <Pressable accessibilityRole="button" onPress={switchMode} hitSlop={8}>
              <AppText variant="callout" tone="primary" weight="600">
                {isSignup ? "Sign in" : "Create one"}
              </AppText>
            </Pressable>
          </View>
        </View>
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
