import React, { useState } from "react";
import AuthForm from "../app/(auth)/login";
import NewPassword from "../app/(auth)/new-password";
import ResetPassword from "../app/(auth)/reset-password";
import WelcomeScreen from "../app/(auth)/welcome";

interface AuthProps {
  forceShow?: boolean;
  onPasswordRecoveryComplete?: () => void;
}

export default function Auth({
  forceShow = false,
  onPasswordRecoveryComplete,
}: AuthProps) {
  const [currentView, setCurrentView] = useState<
    "welcome" | "login" | "signup" | "reset-password"
  >("welcome");

  function handleEmailSignUp() {
    setCurrentView("signup");
  }

  function handleLogin() {
    setCurrentView("login");
  }

  function handleBack() {
    setCurrentView("welcome");
  }

  function handleForgotPassword() {
    setCurrentView("reset-password");
  }

  function handleBackToLogin() {
    setCurrentView("login");
  }

  function finishPasswordRecovery() {
    setCurrentView("welcome");
    onPasswordRecoveryComplete?.();
  }

  if (forceShow) {
    return (
      <NewPassword
        onSuccess={finishPasswordRecovery}
        onBack={finishPasswordRecovery}
      />
    );
  }

  if (currentView === "welcome") {
    return (
      <WelcomeScreen onEmailSignUp={handleEmailSignUp} onLogin={handleLogin} />
    );
  }

  if (currentView === "reset-password") {
    return <ResetPassword onBack={handleBackToLogin} />;
  }

  return (
    <AuthForm
      initialTab={currentView === "login" ? "login" : "signup"}
      onBack={handleBack}
      onForgotPassword={handleForgotPassword}
    />
  );
}
