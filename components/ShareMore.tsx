import { useChildGuardians, usePendingInvites } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useShareMore } from "@/hooks/useShareMore";
import { useDoubles } from "@/hooks/useDoubles";
import { useTheme } from "@/hooks/useTheme";
import { childrenToShare, onlyOther, readShareAsked } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React, { useState } from "react";
import { View } from "react-native";
import { AppText, Button, Card, Chip, showToast } from "./ui";

/** Which of the children only I have the other parent is to see too. */
export function ShareMoreChoices({
  name,
  items,
  chosen,
  onChange,
  title,
  hint,
}: {
  /** Who gets the invite. */
  name: string;
  items: readonly { id: string; name: string }[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
  /** Where some of them are shared already. */
  title?: string;
  hint?: string;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="callout" weight="600">
        {title ?? t("household.shareMore", { name })}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {items.map((child) => (
          <Chip
            key={child.id}
            label={child.name.trim()}
            selected={chosen.includes(child.id)}
            onPress={() =>
              onChange(
                chosen.includes(child.id)
                  ? chosen.filter((id) => id !== child.id)
                  : [...chosen, child.id],
              )
            }
          />
        ))}
      </View>
      <AppText variant="footnote" tone="secondary">
        {hint ?? t("household.shareMoreHint", { name })}
      </AppText>
    </View>
  );
}

/**
 * On Home for whoever lives together with the other parent, also when that was
 * said on a card or by saying yes: the children only this account has are not
 * shared by it, so it is asked once.
 */
export function ShareMoreCard({ userId }: { userId: string }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const isKid = useIsKid();
  const { data: user } = useCurrentUser();
  const { household } = useHousehold();
  const { data: children = [] } = useChildren(userId);
  const ids = children.map(({ id }) => id);
  const { data: guardians } = useChildGuardians(ids);
  const { data: invites } = usePendingInvites(ids);
  const [chosen, setChosen] = useState<string[]>([]);
  const more = useShareMore(userId, chosen);
  // Sharing one that is there twice would give the other parent both.
  const twice = useDoubles().left.map(({ mine }) => mine.id);
  if (isKid || household !== "together" || !guardians || !invites) return null;

  const family = children.map(({ id, name }) => ({
    id,
    name,
    adults: (guardians[id] ?? []).filter((person) => !person.isKid).map((person) => person.userId),
  }));
  const otherId = onlyOther(family, userId);
  if (!otherId) return null;
  const asked = readShareAsked(user?.user_metadata?.share_asked);
  const items = childrenToShare(family, otherId, invites).filter(
    ({ id }) => !asked.includes(id) && !twice.includes(id),
  );
  if (items.length === 0) return null;
  const shown = items.map(({ id }) => id);
  const name =
    Object.values(guardians)
      .flat()
      .find((person) => person.userId === otherId)?.name || t("child.guardian");

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <ShareMoreChoices name={name} items={items} chosen={chosen} onChange={setChosen} />
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("chat.notNow")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          disabled={offline || more.isPending}
          onPress={() => void more.dismiss(shown)}
        />
        <Button
          label={t("connect.invite")}
          size="sm"
          style={{ flex: 1 }}
          loading={more.isPending}
          disabled={offline || more.isPending || chosen.length === 0}
          onPress={() =>
            void more.share(otherId, shown).then((isInvited) => {
              if (isInvited) showToast(t("home.sent"));
            })
          }
        />
      </View>
    </Card>
  );
}
