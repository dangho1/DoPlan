import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { useTheme } from "@/hooks/useTheme";
import {
  type InviteRole,
  useCoParentSuggestions,
  type CoParentSuggestion,
  useChildGuardianInvites,
  useInviteChildGuardian,
  useInviteChildGuardianById,
} from "@/hooks/queries/useChildInvites";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useLanguage } from "@/lib/i18n";
import { looksLikeEmail, searchProfiles } from "@/lib/profileSearch";
import type { UserSearchResult } from "@/lib/types";
import { AppText, Avatar, Button, Field, Segmented } from "./ui";

/**
 * Tappable list of people who are obvious co-parent invites: guardians of
 * your other children and people you already know on DoPlan (DOP-161).
 * Picking one invites them by user id — no e-mail needed.
 */
export function CoParentInviteForm({
  userId,
  childId,
  moreChildIds,
  onInvited,
}: {
  userId: string | undefined;
  childId: string | undefined;
  /** Invited to these as well, in one go. */
  moreChildIds?: string[];
  onInvited?: (displayName: string) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const { data: suggestions = [] } = useCoParentSuggestions(userId);
  const { data: pending = [] } = useChildGuardianInvites(childId);
  const [role, setRole] = useState<InviteRole>("guardian");
  const inviteByEmail = useInviteChildGuardian(childId, moreChildIds, role);
  const inviteById = useInviteChildGuardianById(childId, moreChildIds, role);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [matches, setMatches] = useState<UserSearchResult[]>([]);

  const send = async (person?: Pick<UserSearchResult, "user_id" | "display_name">) => {
    if (busy || !childId) return;
    const value = input.trim();
    if (!person && !value) return;
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      if (!person && !looksLikeEmail(value)) {
        const results = await searchProfiles(value, userId ?? "");
        if (results.length !== 1) {
          setMatches(results);
          setError(results.length ? t("home.pick", { value }) : t("childSettings.notFoundEmail"));
          return;
        }
        person = results[0];
      }
      const { status, displayName } = person
        ? await inviteById.mutateAsync(person.user_id)
        : await inviteByEmail.mutateAsync(value);
      if (status === "invited") {
        const name = displayName || person?.display_name || t("childSettings.they");
        setInput("");
        setMatches([]);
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
      setError(
        t(isNotInstalled(failure) ? "changes.notReady" : "childSettings.inviteFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  // Search while typing (DOP-166): keep the suggestions that match the text
  // on top, then other DoPlan users whose name or username matches.
  const query = input.trim();
  useEffect(() => {
    if (query.length < 2) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchProfiles(query, userId ?? "")
        .then((results) => {
          if (!cancelled) setMatches(results);
        })
        .catch(() => {
          if (!cancelled) setMatches([]);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, userId]);

  type Person = UserSearchResult & Partial<Pick<CoParentSuggestion, "reason">>;
  const people = useMemo((): Person[] => {
    if (!query) return suggestions;
    const needle = query.replace(/^@/, "").toLocaleLowerCase();
    const suggested: Person[] = suggestions.filter(
        (person) =>
          person.display_name.toLocaleLowerCase().includes(needle) ||
          (person.username ?? "").toLocaleLowerCase().includes(needle),
      );
    const seen = new Set(suggested.map((person) => person.user_id));
    return [...suggested, ...matches.filter((person) => !seen.has(person.user_id))];
  }, [matches, query, suggestions]);
  return (
    <View style={{ gap: spacing.sm }}>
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
      <AppText variant="footnote" tone="secondary">
        {t(role === "child" ? "invite.childHint" : "childSettings.inviteHint")}
      </AppText>
      <Field
        label={t("home.inviteField")}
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
        containerStyle={{ marginBottom: 0 }}
      />
      <Button
        label={t("childSettings.sendInvite")}
        disabled={!input.trim() || !childId}
        loading={busy}
        onPress={() => void send()}
      />
      {sent ? (
        <AppText variant="footnote" tone="primary">
          {t("childSettings.inviteNotice", { name: sent })}
        </AppText>
      ) : null}
      {!input.trim() && people.length > 0 ? (
        <AppText variant="label" tone="secondary">{t("home.suggestions")}</AppText>
      ) : null}
      {people.map((suggestion) => {
        const invited = pending.some((invite) => invite.invited_user_id === suggestion.user_id);
        const detail = invited ? t("childSettings.invitePending") : suggestion.reason && t(suggestion.reason);
        return (
          <Pressable
            key={suggestion.user_id}
            accessibilityRole="button"
            accessibilityLabel={invited ? `${suggestion.display_name}: ${t("childSettings.invitePending")}` : t("childSettings.inviteName", { name: suggestion.display_name })}
            disabled={busy || invited || !childId}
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
    </View>
  );
}
