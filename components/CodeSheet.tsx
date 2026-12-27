import { useMyChildInvites } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useOpenInviteCode } from "@/hooks/queries/useInviteCodes";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { cleanCode, CODE_LENGTH, groupInvites } from "@/lib/inviteCode";
import React, { useState } from "react";
import { View } from "react-native";
import { InviteAnswer } from "./InviteAnswer";
import { AppText, Button, Field, Sheet, showToast } from "./ui";

const PROBLEMS = {
  own: "invite.codeOwn",
  already_guardian: "invite.codeAlready",
  not_found: "invite.codeWrong",
  too_many: "invite.codeTooMany",
} as const;

/** Type in the code from the other parent, see who it is from, and say yes or no. */
export function CodeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: invites = [] } = useMyChildInvites();
  const openCode = useOpenInviteCode();
  // As typed. Tidied when it is sent, since changing it on the way loses letters.
  const [typed, setTyped] = useState("");
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    onClose();
    setTyped("");
    setOpened(false);
    setError(null);
  };

  const next = async () => {
    if (openCode.isPending) return;
    const code = cleanCode(typed);
    if (code.length < CODE_LENGTH) return setError(t("invite.codeShort"));
    setError(null);
    try {
      const status = await openCode.mutateAsync(code);
      if (status === "opened") setOpened(true);
      else setError(t(PROBLEMS[status] ?? "invite.codeWrong"));
    } catch (failure) {
      setError(t(isNotInstalled(failure) ? "invite.codeNotReady" : "common.tryAgain"));
    }
  };

  const groups = opened ? groupInvites(invites) : [];

  return (
    <Sheet
      visible={visible}
      onClose={close}
      scroll={false}
      title={t(opened ? "invite.title" : "invite.haveCode")}
      subtitle={opened ? undefined : t("invite.codeHint")}
      footer={
        groups.length > 0 ? undefined : (
          <Button
            label={t(opened ? "common.done" : "start.next")}
            size="lg"
            loading={openCode.isPending}
            onPress={() => (opened ? close() : void next())}
          />
        )
      }
    >
      {groups.length > 0 ? (
        <View style={{ gap: spacing.xl, paddingBottom: spacing.md }}>
          {groups.map((group) => (
            <InviteAnswer
              key={group[0].invite_id}
              invites={group}
              onDone={(accepted) => {
                if (accepted) showToast(t("start.done"));
                if (groups.length === 1) close();
              }}
            />
          ))}
        </View>
      ) : opened ? (
        <AppText variant="body">{t("invite.codeOnHome")}</AppText>
      ) : (
        <Field
          label={t("invite.code")}
          value={typed}
          onChangeText={(value) => {
            setTyped(value);
            setError(null);
          }}
          error={error}
          placeholder="K7M 4PX"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void next()}
        />
      )}
    </Sheet>
  );
}
