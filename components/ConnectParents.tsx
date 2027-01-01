import { useChildGuardians, usePendingInvites } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCodesReady, useMyInviteCodes } from "@/hooks/queries/useInviteCodes";
import { useIsKid } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { findCode, showCode } from "@/lib/inviteCode";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { CodeSheet } from "./CodeSheet";
import { CoParentInviteForm } from "./CoParentInviteForm";
import { AppText, Button, Card, IconButton, Sheet } from "./ui";

/**
 * For parents who did not start at the same time: send a code or type one in.
 * There until somebody shares any of the children, and never for those who have
 * them alone. After that it is in each child's settings.
 */
export function ConnectParents({
  userId,
  onDismiss,
  style,
}: {
  userId: string | undefined;
  /** Where it can be put away. */
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const isKid = useIsKid();
  const { household } = useHousehold();
  const { data: children = [] } = useChildren(userId);
  const { data: guardians } = useChildGuardians(children.map(({ id }) => id));
  const ids = children.flatMap(({ id }) =>
    guardians?.[id]?.filter((person) => !person.isKid).length === 1 ? [id] : [],
  );
  const isShared = Object.values(guardians ?? {}).some(
    (people) => people.filter((person) => !person.isKid).length > 1,
  );
  const { data: pending = [] } = usePendingInvites(ids);
  const { data: codes } = useMyInviteCodes(userId);
  const codesReady = useCodesReady(userId);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  // The sheets stay until they are closed, also when the last child was shared in one.
  const isNeeded = !isKid && household !== "alone" && !isShared && ids.length > 0;
  if (!isNeeded && !inviteOpen && !codeOpen) return null;

  const code = findCode(codes ?? [], ids, "guardian");
  const closeInvite = () => {
    setInviteOpen(false);
    setSentTo(null);
  };

  return (
    <>
      {isNeeded ? (
        <Card style={style}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <Ionicons name="people-outline" size={24} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("connect.title")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {ids.every((id) => pending.some((invite) => invite.child_id === id))
                  ? t("childSettings.invitePending")
                  : code
                    ? t("connect.codeOut", { code: showCode(code.code) })
                    : t("connect.body")}
              </AppText>
            </View>
            {onDismiss ? (
              <IconButton icon="close" label={t("chat.notNow")} onPress={onDismiss} />
            ) : null}
          </View>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            {codesReady ? (
              <Button
                label={t("invite.haveCode")}
                variant="secondary"
                size="sm"
                style={{ flex: 1 }}
                onPress={() => setCodeOpen(true)}
              />
            ) : null}
            <Button
              label={t("connect.invite")}
              size="sm"
              style={{ flex: 1 }}
              onPress={() => setInviteOpen(true)}
            />
          </View>
        </Card>
      ) : null}

      <CodeSheet visible={codeOpen} onClose={() => setCodeOpen(false)} />
      <Sheet
        visible={inviteOpen}
        onClose={closeInvite}
        title={sentTo ? t("home.sent") : t("connect.invite")}
        footer={
          sentTo ? <Button label={t("common.done")} onPress={closeInvite} /> : undefined
        }
      >
        {sentTo ? (
          <AppText variant="body">{t("childSettings.inviteNotice", { name: sentTo })}</AppText>
        ) : inviteOpen ? (
          <CoParentInviteForm
            simple
            userId={userId}
            childId={ids[0]}
            moreChildIds={ids.slice(1)}
            onInvited={setSentTo}
            onLeave={closeInvite}
          />
        ) : null}
      </Sheet>
    </>
  );
}
