import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren, useDeleteChild } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useLanguage } from "@/lib/i18n";
import { findDoubles } from "@/lib/inviteCode";
import { Alert } from "react-native";

type Child = { id: string; name: string };

/** The children you added yourself that an invite is about as well. */
export function useDoubles() {
  const { t } = useLanguage();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const deleteChild = useDeleteChild(user?.id);

  /** Asks about one child at a time whether the one you added yourself can go. */
  const askAbout = ([child, ...rest]: Child[]) => {
    if (!child) return;
    const name = child.name.trim();
    Alert.alert(t("invite.doubleTitle", { name }), t("invite.doubleBody"), [
      { text: t("invite.keepBoth"), style: "cancel", onPress: () => askAbout(rest) },
      {
        text: t("invite.removeMine"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteChild.mutateAsync({ childId: child.id, isShared: false });
            askAbout(rest);
          } catch {
            Alert.alert(t("childSettings.deleteFailed"), t("common.tryAgain"));
          }
        },
      },
    ]);
  };

  return {
    /** Looked up before the answer, while the new ones are not among them. */
    find: (names: readonly string[]): Child[] => findDoubles(children, names, guardians),
    // A dialog on top of a sheet that is sliding away would go with it.
    askSoon: (doubles: Child[]) => {
      if (doubles.length > 0) setTimeout(() => askAbout(doubles), 700);
    },
  };
}
