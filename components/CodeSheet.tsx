import type { CoParentInvite } from "@/hooks/queries/useChildInvites";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useOpenInviteCode } from "@/hooks/queries/useInviteCodes";
import { useTheme } from "@/hooks/useTheme";
import { tellInvitedFull } from "@/lib/tellFull";
import { useLanguage } from "@/lib/i18n";
import { cleanCode, CODE_LENGTH, groupInvites, showCode } from "@/lib/inviteCode";
import { setLinkedCode, useLinkedCode } from "@/lib/linkedCode";
import React, { useEffect, useState } from "react";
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
  code,
}: {
  visible: boolean;
  onClose: () => void;
  onAccepted?: () => void;
  /** From a link that was tapped: there is nothing to type. */
  code?: string | null;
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

  const next = async (given = typed) => {
    if (openCode.isPending) return;
    const wanted = cleanCode(given);
    if (wanted.length < CODE_LENGTH) return setError(t("invite.codeShort"));
    setError(null);
    try {
      const { status, invites, stoppedBy } = await openCode.mutateAsync(wanted);
      if (status === "opened") setGroups(groupInvites(invites));
      else if (stoppedBy) tellInvitedFull(stoppedBy, close);
      else setError(t(PROBLEMS[status] ?? "invite.codeWrong"));
    } catch (failure) {
      setError(t(isNotInstalled(failure) ? "invite.codeNotReady" : "common.tryAgain"));
    }
  };

  useEffect(() => {
    if (!visible || !code) return;
    setTyped(showCode(code));
    void next(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, code]);

  return (
    <Sheet
      visible={visible}
      onClose={close}
      scroll={false}
      title={t(opened || code ? "invite.title" : "invite.haveCode")}
      subtitle={opened || code ? undefined : t("invite.codeHint")}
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
          autoFocus={!code}
          returnKeyType="done"
          onSubmitEditing={() => void next()}
        />
      )}
    </Sheet>
  );
}

/** Opens the invite when a link to one has been tapped. */
export function LinkedInvite() {
  const code = useLinkedCode();
  return <CodeSheet visible={!!code} code={code} onClose={() => setLinkedCode(null)} />;
}
