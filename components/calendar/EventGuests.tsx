import { AppText, Button, Card, DateField, IconButton } from "@/components/ui";
import {
  useChangeInvite,
  useGuests,
  useInviteGuests,
  useRemoveAnswer,
} from "@/hooks/queries/useGuests";
import { useTheme } from "@/hooks/useTheme";
import { alertNotSaved } from "@/lib/alertNotSaved";
import { guestLink } from "@/lib/appLinks";
import { guestTime, listGuests, summarizeGuests } from "@/lib/guests";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { closeOverSheet, showOverSheet } from "@/lib/overSheet";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type GuestEvent = {
  /** One row for each child it is for. */
  ids: string[];
  title: string;
  start_time: string;
  end_time: string;
  location?: string | null;
};

function useShareInvite(event: GuestEvent) {
  const { t } = useLanguage();
  return (token: string, answerBy: string | null) => {
    const date = answerBy
      ? new Date(`${answerBy}T12:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "long" })
      : "";
    void Share.share({
      message: [
        t("guests.invited"),
        "",
        event.title,
        guestTime(event, getLocale()),
        ...(event.location?.trim() ? [event.location.trim()] : []),
        "",
        answerBy ? t("guests.answerLinkBy", { date }) : t("guests.answerLink"),
        guestLink(token),
      ].join("\n"),
    });
  };
}

const useSummary = () => {
  const { t } = useLanguage();
  return (coming: number, notComing: number) =>
    coming + notComing === 0
      ? t("guests.noAnswers")
      : [
          t("guests.comingCount", { count: `${coming}` }),
          ...(notComing ? [t("guests.notComingCount", { count: `${notComing}` })] : []),
        ].join(", ");
};

/** In an event: invite guests with one press, or see who comes. */
export function EventGuests({ event }: { event: GuestEvent }) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const offline = useIsOffline();
  const { data } = useGuests(event.ids);
  const { mutate, isPending } = useInviteGuests(event.ids);
  const share = useShareInvite(event);
  const summary = useSummary();
  if (!data) return null;

  const { invite, answers } = data;
  const hasList = !!invite && (!invite.closed_at || answers.length > 0);
  if (!hasList && new Date(event.end_time) < new Date()) return null;
  const { coming, notComing } = summarizeGuests(answers);

  return (
    <Pressable
      accessibilityRole="button"
      disabled={isPending || (offline && !hasList)}
      onPress={() => {
        if (hasList) {
          showOverSheet(<GuestPage event={event} onClose={closeOverSheet} />);
          return;
        }
        mutate(
          { eventId: event.ids[0], start: event.start_time },
          {
            // A link that was closed keeps its own day.
            onSuccess: ({ token, answerBy }) => share(token, invite ? invite.answer_by : answerBy),
            onError: () => alertNotSaved(),
          },
        );
      }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 44,
        marginBottom: spacing.md,
        paddingHorizontal: spacing.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: hasList ? colors.primary : colors.line,
        backgroundColor: hasList ? colors.primarySoft : colors.surface,
        opacity: pressed || isPending ? 0.6 : 1,
      })}
    >
      <Ionicons
        name={hasList ? "people" : "people-outline"}
        size={18}
        color={hasList ? colors.primary : colors.inkSecondary}
      />
      <AppText variant="footnote" style={{ flex: 1 }}>
        {t(hasList ? "guests.title" : "guests.invite")}
      </AppText>
      <AppText variant="footnote" weight="600" tone={hasList ? "primary" : "secondary"}>
        {hasList ? summary(coming, notComing) : t("guests.sendLink")}
      </AppText>
      <Ionicons
        name={hasList ? "chevron-forward" : "share-outline"}
        size={16}
        color={colors.inkSecondary}
      />
    </Pressable>
  );
}

/** On top of the event, which keeps what is filled in there. */
function GuestPage({ event, onClose }: { event: GuestEvent; onClose: () => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
        }}
      >
        <AppText variant="title" style={{ flex: 1 }} numberOfLines={2}>
          {event.title}
        </AppText>
        <IconButton icon="close" label={t("common.close")} onPress={onClose} />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.lg,
        }}
      >
        <GuestList event={event} />
      </ScrollView>
      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: insets.bottom + spacing.sm,
        }}
      >
        <GuestLink event={event} />
      </View>
    </View>
  );
}

/** Who comes, and what not to serve. Nothing when nobody has been invited. */
export function GuestList({ event }: { event: GuestEvent }) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const { data } = useGuests(event.ids, true);
  const remove = useRemoveAnswer(event.ids);
  const summary = useSummary();
  if (!data?.invite) return null;

  const { answers } = data;
  const { coming, notComing, allergies } = summarizeGuests(answers);
  const rows = listGuests(answers);

  const askToRemove = (answerId: string) => {
    const names = rows.filter((row) => row.answerId === answerId).map(({ name }) => name).join(", ");
    Alert.alert(t("guests.removeTitle", { name: names }), t("guests.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.remove"),
        style: "destructive",
        onPress: () => remove.mutate(answerId, { onError: () => alertNotSaved() }),
      },
    ]);
  };

  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="headline">{summary(coming, notComing)}</AppText>

      {allergies.length > 0 ? (
        <View
          style={{
            flexDirection: "row",
            gap: spacing.sm,
            padding: spacing.md,
            borderRadius: radius.md,
            backgroundColor: colors.warningSoft,
          }}
        >
          <Ionicons name="alert-circle-outline" size={20} color={colors.warning} />
          <AppText variant="callout" style={{ flex: 1 }}>
            {t("guests.allergies", {
              list: allergies.map(({ name, count }) => `${name} ${count}`).join(", "),
            })}
          </AppText>
        </View>
      ) : null}

      {rows.length > 0 ? (
        <Card padded={false}>
          {rows.map((row, index) => (
            <View
              key={row.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                minHeight: 48,
                paddingLeft: spacing.lg,
                paddingVertical: 4,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: colors.line,
              }}
            >
              <Ionicons
                name={row.coming ? "checkmark-circle" : "close-circle-outline"}
                size={20}
                color={row.coming ? colors.primary : colors.inkTertiary}
              />
              <View style={{ flex: 1 }}>
                <AppText variant="callout" tone={row.coming ? undefined : "secondary"}>
                  {row.name}
                </AppText>
                {row.allergy || !row.coming ? (
                  <AppText variant="caption" tone="secondary">
                    {row.coming ? row.allergy : t("guests.cannotCome")}
                  </AppText>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("guests.removeTitle", { name: row.name })}
                onPress={() => askToRemove(row.answerId)}
                style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
              >
                <Ionicons name="trash-outline" size={18} color={colors.inkTertiary} />
              </Pressable>
            </View>
          ))}
        </Card>
      ) : null}

      <AppText variant="caption" tone="secondary" align="center">
        {t("guests.deletedLater")}
      </AppText>
    </View>
  );
}

/** The link to guests: until when to answer, share it again or close it. */
export function GuestLink({ event }: { event: GuestEvent }) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const { data } = useGuests(event.ids);
  const change = useChangeInvite(event.ids);
  const open = useInviteGuests(event.ids);
  const share = useShareInvite(event);
  const invite = data?.invite;
  if (!invite || new Date(event.end_time) < new Date()) return null;
  const onError = () => alertNotSaved();

  if (invite.closed_at) {
    return (
      <Button
        label={t("guests.openLink")}
        variant="secondary"
        disabled={offline}
        loading={open.isPending}
        onPress={() => open.mutate({ eventId: invite.event_id, start: event.start_time }, { onError })}
      />
    );
  }

  const askToClose = () =>
    Alert.alert(t("guests.closeLink"), t("guests.closeLinkBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("guests.closeLink"),
        onPress: () => change.mutate({ id: invite.id, closed_at: new Date().toISOString() }, { onError }),
      },
    ]);

  return (
    <View>
      <DateField
        label={t("guests.answerBy")}
        value={invite.answer_by ?? ""}
        allowClear
        placeholder={t("guests.noLastDay")}
        minimumDate={new Date(new Date().setHours(0, 0, 0, 0))}
        maximumDate={new Date(event.start_time)}
        onChange={(value) => change.mutate({ id: invite.id, answer_by: value || null }, { onError })}
      />
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <Button
          label={t("guests.closeLink")}
          variant="secondary"
          disabled={offline}
          style={{ flex: 1 }}
          onPress={askToClose}
        />
        <Button
          label={t("guests.shareAgain")}
          icon="share-outline"
          style={{ flex: 1 }}
          onPress={() => share(invite.token, invite.answer_by)}
        />
      </View>
    </View>
  );
}
