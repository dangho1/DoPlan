import { AppText, Card } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { keepPastedInvite, useHasCopiedLink } from "@/lib/clipboardInvite";
import { useLanguage } from "@/lib/i18n";
import { ClipboardPasteButton } from "expo-clipboard";
import React, { useState } from "react";

/** For whoever comes from an invite through the App Store: brings the invite along. */
export function PasteInvite() {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const hasLink = useHasCopiedLink();
  const [isWrong, setIsWrong] = useState(false);
  if (!hasLink) return null;

  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="subhead">{t("welcome.pasteTitle")}</AppText>
      <AppText variant="callout" tone={isWrong ? "danger" : "secondary"}>
        {t(isWrong ? "welcome.pasteWrong" : "welcome.pasteBody")}
      </AppText>
      <ClipboardPasteButton
        acceptedContentTypes={["url", "plain-text"]}
        backgroundColor={colors.primary}
        foregroundColor={colors.onPrimary}
        cornerStyle="large"
        displayMode="iconAndLabel"
        style={{ width: "100%", height: 48 }}
        onPress={(data) => setIsWrong(data.type !== "text" || !keepPastedInvite(data.text))}
      />
    </Card>
  );
}
