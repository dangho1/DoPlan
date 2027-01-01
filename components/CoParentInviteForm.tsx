import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useOpenPaywall } from "@/hooks/useEnsurePro";
import { useTheme } from "@/hooks/useTheme";
import {
  type InviteRole,
  useChildGuardians,
  useCoParentSuggestions,
  useGuardianPlaces,
  useInviteChildGuardian,
  useInviteChildGuardianById,
  usePendingInvites,
} from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCodesReady } from "@/hooks/queries/useInviteCodes";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { fullReasonOf, whyFull } from "@/lib/guardianLimit";
import { useLanguage } from "@/lib/i18n";
import { tellInviterFull } from "@/lib/tellFull";
import { findPerson, looksLikeEmail } from "@/lib/profileSearch";
import { useSubscription } from "@/lib/subscription";
import type { UserSearchResult } from "@/lib/types";
import { InviteCode } from "./InviteCode";
import { AppText, Avatar, Button, Chip, Field, Segmented } from "./ui";

/**
 * A code for whoever is not on DoPlan yet, and the ways to reach those who are:
 * e-mail, @username, or a tap on someone you already know (DOP-161).
 */
export function CoParentInviteForm({
  userId,
  childId,
  moreChildIds,
  onInvited,
  onCodeSent,
  onLeave,
  simple = false,
}: {
  userId: string | undefined;
  childId: string | undefined;
  /** These are chosen from the start, and the only ones to choose between. */
  moreChildIds?: string[];
  onInvited?: (displayName: string) => void;
  onCodeSent?: () => void;
  /** Closes the sheet it is in before the paywall opens, or it would lie on top. */
  onLeave?: () => void;
  /** Only for the other parent: those you know first, and a link that works without an account. */
  simple?: boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const { data: suggestions = [] } = useCoParentSuggestions(userId);
  const [role, setRole] = useState<InviteRole>("guardian");
  const { data: allChildren = [] } = useChildren(userId);
  const { data: guardians } = useChildGuardians(allChildren.map(({ id }) => id));
  const placesOf = useGuardianPlaces(allChildren.map(({ id }) => id));
  const { isPro, isLoading: checkingPro } = useSubscription();
  const openPaywall = useOpenPaywall();
  /** A code is made as soon as this is shown, so not before it is known who is there. */
  const checked = role === "child" || isPro || (!checkingPro && guardians !== undefined);
  const fullReason = (id: string) =>
    role === "child" ? null : whyFull(guardians?.[id], placesOf(id));
  const hasRoom = (id: string) => !fullReason(id);
  const codesReady = useCodesReady(userId);
  const kidOf = useKidChildIds();
  // A child has one account of their own, but parents often share several.
  const offered = moreChildIds && [childId, ...moreChildIds];
  const asked = [childId, ...(moreChildIds ?? [])].filter((id) => id !== undefined);
  /** Nobody more can be invited as a parent. */
  const noRoom = asked.length > 0 && !asked.some(hasRoom) ? fullReason(asked[0]) : null;
  const choices =
    role === "child"
      ? []
      : allChildren.filter(({ id }) => !kidOf.includes(id) && hasRoom(id) && (!offered || offered.includes(id)));
  // The child is not always known on the first render.
  const [picked, setChosen] = useState<string[] | null>(null);
  const chosen = picked ?? (offered ?? [childId]).filter((id) => id !== undefined);
  const childIds = (choices.length > 1 ? chosen : asked).filter(hasRoom);
  const { data: pending = [] } = usePendingInvites(childIds);
  const inviteByEmail = useInviteChildGuardian(childIds[0], childIds.slice(1), role);
  const inviteById = useInviteChildGuardianById(childIds[0], childIds.slice(1), role);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const send = async (person?: Pick<UserSearchResult, "user_id" | "display_name">) => {
    if (busy || childIds.length === 0) return;
    const value = input.trim();
    if (!person && !value) return;
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      if (!person && !looksLikeEmail(value)) {
        const found = await findPerson(value, userId ?? "");
        if (!found) {
          setError(t("childSettings.notFoundEmail"));
          return;
        }
        person = found;
      }
      const { status, displayName } = person
        ? await inviteById.mutateAsync(person.user_id)
        : await inviteByEmail.mutateAsync(value);
      if (status === "invited") {
        const name = displayName || person?.display_name || t("childSettings.they");
        setInput("");
        setSent(name);
        onInvited?.(name);
      } else if (status === "already_guardian") {
        setError(t("childSettings.alreadyAccess"));
      } else if (status === "not_found") {
        setError(t("childSettings.notFoundEmail"));
      } else if (status === "not_allowed") {
        setError(t("childSettings.notAllowed"));
      } else {
        setError(t("childSettings.inviteFailed"));
      }
    } catch (failure) {
      const reason = fullReasonOf(failure);
      if (reason) tellInviterFull(reason, () => openPaywall(onLeave));
      else setError(t(isNotInstalled(failure) ? "changes.notReady" : "childSettings.inviteFailed"));
    } finally {
      setBusy(false);
    }
  };

  // Only people you already know, so that nobody finds strangers here.
  const needle = input.trim().replace(/^@/, "").toLocaleLowerCase();
  const kids = Object.values(guardians ?? {}).flatMap((adults) =>
    adults.filter(({ isKid }) => isKid).map(({ userId: kid }) => kid),
  );
  const matching = suggestions.filter(
    (person) =>
      // A child's own account is nobody's parent.
      (role === "child" || !kids.includes(person.user_id)) &&
      // Not those who share all of these already.
      !(
        childIds.length > 0 &&
        childIds.every((id) => guardians?.[id]?.some(({ userId: other }) => other === person.user_id))
      ) &&
      (person.display_name.toLocaleLowerCase().includes(needle) ||
        (person.username ?? "").toLocaleLowerCase().includes(needle)),
  );
  // The code stays in sight below them.
  const people = simple ? matching.slice(0, 3) : matching;
  const code = (
    <InviteCode
      userId={userId}
      childIds={childIds}
      role={role}
      onSent={onCodeSent}
      atOnce={simple}
    />
  );
  // Without codes, this is the only way.
  const showsSearch = !simple || !codesReady;

  /** One tap for somebody you know already, instead of a code (DOP-161). */
  const known = (
    <>
      {!input.trim() && people.length > 0 ? (
        <AppText variant="label" tone="secondary">{t("home.suggestions")}</AppText>
      ) : null}
      {people.map((suggestion) => {
        const invited =
          childIds.length > 0 &&
          childIds.every((id) =>
            pending.some(
              (invite) => invite.child_id === id && invite.invited_user_id === suggestion.user_id,
            ),
          );
        const detail = invited ? t("childSettings.invitePending") : suggestion.reason && t(suggestion.reason);
        return (
          <Pressable
            key={suggestion.user_id}
            accessibilityRole="button"
            accessibilityLabel={invited ? `${suggestion.display_name}: ${t("childSettings.invitePending")}` : t("childSettings.inviteName", { name: suggestion.display_name })}
            disabled={busy || invited || childIds.length === 0}
            onPress={() => void send(suggestion)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              padding: spacing.md,
              marginBottom: spacing.sm,
              borderRadius: radius.md,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.line,
              opacity: busy ? 0.6 : pressed ? 0.85 : 1,
            })}
          >
            <Avatar
              uri={suggestion.avatar_url}
              name={suggestion.display_name}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600" numberOfLines={1}>
                {suggestion.display_name}
                {suggestion.username ? (
                  <AppText variant="caption" tone="secondary">{`  @${suggestion.username}`}</AppText>
                ) : null}
              </AppText>
              {detail ? (
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {detail}
                </AppText>
              ) : null}
            </View>
            <Ionicons
              name={invited ? "checkmark-circle-outline" : "person-add-outline"}
              size={20}
              color={colors.primary}
            />
          </Pressable>
        );
      })}
    </>
  );

  const roles = simple ? null : (
    <Segmented
      value={role}
      onChange={(next) => {
        setRole(next);
        setError(null);
      }}
      options={[
        { value: "guardian", label: t("invite.asGuardian") },
        { value: "child", label: t("invite.asChild") },
      ]}
    />
  );

  if (!checked && asked.length > 0) return <View>{roles}</View>;

  if (noRoom) {
    return (
      <View style={{ gap: spacing.sm }}>
        {roles}
        <View
          style={{
            flexDirection: "row",
            gap: spacing.md,
            padding: spacing.md,
            borderRadius: radius.md,
            backgroundColor: colors.primarySoft,
          }}
        >
          <Ionicons name="information-circle-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="callout" weight="600">
              {t(noRoom === "child_full" ? "invite.fullTitle" : "invite.proTitle")}
            </AppText>
            <AppText variant="footnote" tone="secondary">
              {t(noRoom === "child_full" ? "invite.full" : "invite.pro")}
            </AppText>
          </View>
        </View>
        {noRoom === "child_full" ? null : (
          <Button label={t("invite.seePro")} size="sm" onPress={() => openPaywall(onLeave)} />
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {roles}
      {choices.length > 1 ? (
        <AppText variant="label" tone="secondary">{t("invite.whichChildren")}</AppText>
      ) : offered && choices.length === 1 && allChildren.length > 1 ? (
        // The others are shared already, so it has to say who is left.
        <AppText variant="callout" weight="600">
          {t("invite.forChild", { name: choices[0].name.trim() })}
        </AppText>
      ) : null}
      {choices.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          <Chip
            label={t("calendar.allChildren")}
            selected={choices.every(({ id }) => chosen.includes(id))}
            onPress={() =>
              setChosen(
                choices.every(({ id }) => chosen.includes(id)) ? [] : choices.map(({ id }) => id),
              )
            }
          />
          {choices.map(({ id, name }) => (
            <Chip
              key={id}
              label={name.trim()}
              selected={chosen.includes(id)}
              onPress={() =>
                setChosen(
                  chosen.includes(id) ? chosen.filter((other) => other !== id) : [...chosen, id],
                )
              }
            />
          ))}
        </View>
      ) : null}
      {simple && codesReady ? known : null}
      <AppText variant="footnote" tone="secondary">
        {t(
          role === "child"
            ? "invite.childHint"
            : codesReady
              ? "invite.sendCodeHint"
              : "invite.needsAccount",
        )}
      </AppText>
      {codesReady ? code : null}
      {showsSearch ? <Field
        label={t(codesReady ? "invite.orOnDoPlan" : "invite.onDoPlan")}
        placeholder={t("childSettings.invitePlaceholder")}
        value={input}
        editable={!busy}
        onChangeText={(text) => {
          setInput(text);
          setError(null);
          setSent(null);
        }}
        error={error}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="send"
        onSubmitEditing={() => void send()}
        containerStyle={{ marginBottom: 0, marginTop: spacing.sm }}
      /> : null}
      {input.trim() ? (
        <Button
          label={t("childSettings.sendInvite")}
          variant="secondary"
          disabled={childIds.length === 0}
          loading={busy}
          onPress={() => void send()}
        />
      ) : null}
      {codesReady || input.trim() ? null : code}
      {sent ? (
        <AppText variant="footnote" tone="primary">
          {t("childSettings.inviteNotice", { name: sent })}
        </AppText>
      ) : null}
      {simple && codesReady ? null : known}
    </View>
  );
}
