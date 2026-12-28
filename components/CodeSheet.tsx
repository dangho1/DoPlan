import type { CoParentInvite } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useOpenInviteCode } from "@/hooks/queries/useInviteCodes";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { cleanCode, CODE_LENGTH, groupInvites } from "@/lib/inviteCode";
import React, { useState } from "react";
import { View } from "react-native";
import { InviteAnswer } from "./InviteAnswer";
import { Button, Field, Sheet, showToast } from "./ui";

const PROBLEMS = {
  own: "invite.codeOwn",
  already_guardian: "invite.codeAlready",
  not_found: "invite.codeWrong",
  too_many: "invite.codeTooMany",
} as const;

/** Type in the code from the other parent, see who it is from, and say yes or no. */
export function CodeSheet({
  visible,
  onClose,
  onAccepted,
}: {
  visible: boolean;
  onClose: () => void;
  onAccepted?: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const openCode = useOpenInviteCode();
  // As typed. Tidied when it is sent, since changing it on the way loses letters.
  const [typed, setTyped] = useState("");
  /** What the code gave, until it is answered. */
  const [groups, setGroups] = useState<CoParentInvite[][]>([]);
  const opened = groups.length > 0;
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    onClose();
    setTyped("");
    setGroups([]);
    setError(null);
  };

  const next = async () => {
    if (openCode.isPending) return;
    const code = cleanCode(typed);
    if (code.length < CODE_LENGTH) return setError(t("invite.codeShort"));
    setError(null);
    try {
      const { status, invites } = await openCode.mutateAsync(code);
      if (status === "opened") setGroups(groupInvites(invites));
      else setError(t(PROBLEMS[status] ?? "invite.codeWrong"));
    } catch (failure) {
      setError(t(isNotInstalled(failure) ? "invite.codeNotReady" : "common.tryAgain"));
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={close}
      scroll={false}
      title={t(opened ? "invite.title" : "invite.haveCode")}
      subtitle={opened ? undefined : t("invite.codeHint")}
      footer={
        opened ? undefined : (
          <Button
            label={t("start.next")}
            size="lg"
            loading={openCode.isPending}
            onPress={() => void next()}
          />
        )
      }
    >
      {opened ? (
        <View style={{ gap: spacing.xl, paddingBottom: spacing.md }}>
          {groups.map((group) => (
            <InviteAnswer
              key={group[0].invite_id}
              invites={group}
              onDone={(accepted) => {
                // Whoever is told goes on from here, so it is not all done yet.
                if (accepted && onAccepted) onAccepted();
                else if (accepted) showToast(t("start.done"));
                if (groups.length === 1) close();
                else setGroups(groups.filter((other) => other !== group));
              }}
            />
          ))}
        </View>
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
