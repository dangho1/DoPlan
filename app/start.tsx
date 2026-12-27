import { StartGuide } from "@/components/StartGuide";
import { showToast } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import { useRouter } from "expo-router";
import React from "react";

/** The start guide for whoever adds the first children later on. */
export default function StartScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)"));

  return (
    <StartGuide
      onBack={leave}
      onDone={() => {
        leave();
        showToast(t("start.done"));
      }}
    />
  );
}
