import { alertFailed } from "@/lib/alertNotSaved";
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText, Button, Field, Sheet } from "@/components/ui";
import {
  REPORT_REASONS,
  useSubmitReport,
  type ReportReason,
} from "@/hooks/queries/useModeration";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";

export interface ReportTarget {
  /** The reported message, if the report is about one. */
  messageId?: string | null;
  /** The person being reported. */
  userId: string;
  name: string;
}

interface ReportSheetProps {
  target: ReportTarget | null;
  onClose: () => void;
  /** Called after a report was sent, so the caller can offer to block too. */
  onReported: (target: ReportTarget) => void;
}

/** Pick a reason, add an optional note and send the report to the moderators. */
export function ReportSheet({ target, onClose, onReported }: ReportSheetProps) {
  const { colors, spacing, radius } = useTheme();
  const { t } = useLanguage();
  const submit = useSubmitReport();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (target) {
      setReason(null);
      setDetails("");
    }
  }, [target]);

  const send = () => {
    if (!target || !reason) return;
    submit.mutate(
      {
        messageId: target.messageId,
        userId: target.messageId ? null : target.userId,
        reason,
        details,
      },
      {
        onSuccess: () => onReported(target),
        onError: () => alertFailed(t("report.failed")),
      },
    );
  };

  return (
    <Sheet
      visible={Boolean(target)}
      onClose={onClose}
      title={target?.messageId ? t("report.messageTitle") : t("report.userTitle", { name: target?.name ?? "" })}
      subtitle={t("report.subtitle")}
      footer={
        <Button
          label={t("report.send")}
          variant="danger"
          disabled={!reason}
          loading={submit.isPending}
          onPress={send}
        />
      }
    >
      <View style={{ marginBottom: spacing.lg }}>
        {REPORT_REASONS.map((option) => {
          const selected = reason === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setReason(option)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                paddingVertical: 12,
                paddingHorizontal: spacing.md,
                marginBottom: spacing.sm,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: selected ? colors.primary : colors.line,
                backgroundColor: selected ? colors.primarySoft : colors.surface,
              }}
            >
              <Ionicons
                name={selected ? "radio-button-on" : "radio-button-off"}
                size={20}
                color={selected ? colors.primary : colors.inkTertiary}
              />
              <AppText variant="callout" style={{ flex: 1 }}>
                {t(`report.reason.${option}` as const)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <Field
        label={t("report.detailsLabel")}
        value={details}
        onChangeText={setDetails}
        placeholder={t("report.detailsPlaceholder")}
        multiline
        maxLength={1000}
        style={{ minHeight: 80, textAlignVertical: "top" }}
      />
    </Sheet>
  );
}
