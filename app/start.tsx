import { goBack } from "@/lib/goBack";
import { StartGuide } from "@/components/StartGuide";
import { showToast } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import React from "react";

/** The start guide for whoever adds the first children later on. */
export default function StartScreen() {
  const { t } = useLanguage();
  const leave = () => goBack();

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
