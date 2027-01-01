import { alertFailed } from "@/lib/alertNotSaved";
import { AppText, Button, Field, Segmented, Sheet, showToast } from "@/components/ui";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useCreatePoll } from "@/hooks/queries/usePolls";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { cleanOptions, withEmptyLast } from "@/lib/polls";
import React, { useState } from "react";
import { Alert } from "react-native";

/** Asks everyone in a chat to choose between a few things. */
export function PollSheet({
  onClose,
  conversationId,
}: {
  onClose: () => void;
  conversationId: string;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const createPoll = useCreatePoll(conversationId);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = () => {
    const choices = cleanOptions(options);
    if (!question.trim()) return setError(t("poll.questionMissing"));
    if (choices.length < 2) return setError(t("poll.optionsMissing"));
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
      return;
    }
    createPoll.mutate(
      {
        question: question.trim(),
        options: choices,
        multiple,
        message: `${t("poll.title")}: ${question.trim()}`,
      },
      {
        onSuccess: () => {
          showToast(t("poll.sent"));
          onClose();
        },
        onError: (cause) =>
          isNotInstalled(cause)
            ? Alert.alert(t("poll.notReady"), t("inbox.reminderUnavailableBody"))
            : alertFailed(t("poll.sendFailed")),
      },
    );
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={t("poll.title")}
      footer={<Button label={t("poll.send")} loading={createPoll.isPending} onPress={send} />}
    >
      <Field
        label={t("poll.question")}
        value={question}
        onChangeText={(text) => {
          setQuestion(text);
          setError(null);
        }}
        placeholder={t("poll.questionPlaceholder")}
        autoCapitalize="sentences"
        maxLength={200}
      />
      <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
        {t("poll.options")}
      </AppText>
      {options.map((option, index) => (
        <Field
          key={index}
          accessibilityLabel={t("poll.option", { number: String(index + 1) })}
          value={option}
          onChangeText={(text) => {
            setOptions((current) =>
              withEmptyLast(current.map((other, place) => (place === index ? text : other))),
            );
            setError(null);
          }}
          placeholder={t("poll.option", { number: String(index + 1) })}
          autoCapitalize="sentences"
          maxLength={100}
        />
      ))}
      <AppText variant="label" tone="secondary" style={{ marginTop: spacing.xs, marginBottom: 4 }}>
        {t("poll.howMany")}
      </AppText>
      <Segmented
        options={[
          { value: "one", label: t("poll.one") },
          { value: "several", label: t("poll.several") },
        ]}
        value={multiple ? "several" : "one"}
        onChange={(value) => setMultiple(value === "several")}
      />
      <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
        {t("poll.hint")}
      </AppText>
      {error ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.sm }}>
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
