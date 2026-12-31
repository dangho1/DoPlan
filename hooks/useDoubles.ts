import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren, useDeleteChild } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { doubleKey, findDoubles, readKept, type Double } from "@/lib/doubles";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

/** Remembered with the account, so that it is asked once on whatever phone. */
function useKeepBoth() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (double: Double) => {
      const me = (await supabase.auth.getSession()).data.session?.user;
      const known = readKept(me?.user_metadata?.doubles_kept);
      const { data, error } = await supabase.auth.updateUser({
        data: { doubles_kept: [...new Set([...known, doubleKey(double)])] },
      });
      if (error) throw error;
      return data.user;
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(["auth", "currentUser"], saved);
    },
  });
}

/** The children you added yourself that you also share, or are invited to share. */
export function useDoubles() {
  const { t } = useLanguage();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const deleteChild = useDeleteChild(user?.id);
  const keepBoth = useKeepBoth();

  const mine = children.filter(({ id }) => guardians[id]?.length === 1);
  const shared = children.filter(
    ({ id }) => (guardians[id] ?? []).filter(({ isKid }) => !isKid).length > 1,
  );
  const kept = readKept(user?.user_metadata?.doubles_kept);

  const titleOf = ({ mine: own, shared: other, isSameName }: Double) =>
    isSameName
      ? t("invite.doubleTitle", { name: own.name.trim() })
      : t("invite.alikeTitle", { mine: own.name.trim(), shared: other.name.trim() });
  const bodyOf = ({ mine: own, isSameName }: Double) =>
    t(isSameName ? "invite.doubleBody" : "invite.alikeBody", { name: own.name.trim() });
  const keepLabel = ({ isSameName }: Double) =>
    t(isSameName ? "invite.keepBoth" : "invite.notSame");

  const keep = (double: Double) =>
    keepBoth.mutate(double, {
      onError: () => Alert.alert(t("household.saveFailed"), t("common.tryAgain")),
    });

  /** Asks about one child at a time whether the one you added yourself can go. */
  const askAbout = ([double, ...rest]: Double[]) => {
    if (!double) return;
    Alert.alert(titleOf(double), bodyOf(double), [
      {
        text: keepLabel(double),
        style: "cancel",
        onPress: () => {
          keep(double);
          askAbout(rest);
        },
      },
      {
        text: t("invite.removeMine"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteChild.mutateAsync({ childId: double.mine.id, isShared: false });
            askAbout(rest);
          } catch {
            Alert.alert(t("childSettings.deleteFailed"), t("common.tryAgain"));
          }
        },
      },
    ]);
  };

  return {
    /** Those that are left to answer, for the card on Home. */
    left: findDoubles(mine, shared, kept),
    titleOf,
    bodyOf,
    keepLabel,
    keep,
    ask: (double: Double) => askAbout([double]),
    isPending: deleteChild.isPending || keepBoth.isPending,
    /** Looked up before the answer, while the new ones are not among them. */
    find: (invites: readonly { child_id: string; child_name: string }[]): Double[] =>
      findDoubles(
        mine,
        invites.map((invite) => ({ id: invite.child_id, name: invite.child_name })),
        kept,
      ),
    // A dialog on top of a sheet that is sliding away would go with it.
    askSoon: (doubles: Double[]) => {
      if (doubles.length > 0) setTimeout(() => askAbout(doubles), 700);
    },
  };
}
