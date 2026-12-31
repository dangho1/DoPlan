import { CalendarSign, type CalendarSignKind } from "@/components/CalendarSign";
import { AppText, Button, Card } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { useMarkTipSeen, useSeenTip, type Tip } from "@/hooks/queries/useSeenTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

type Row = {
  text: TranslationKey;
  /** Not for a child's own account, which can't do it. */
  adult?: boolean;
  /** Only for whoever shares the children with somebody who lives apart, or with false only for the others. */
  custody?: boolean;
} & ({ icon: keyof typeof Ionicons.glyphMap } | { sign: CalendarSignKind });

/** The same icons as on the page, so that they are easy to find there. */
export type PageWithTip = Exclude<Tip, "guide" | "connect" | "first">;

const PAGES: Record<PageWithTip, { title: TranslationKey; rows: Row[] }> = {
  home: {
    title: "tip.homeTitle",
    rows: [
      { icon: "calendar-outline", text: "tip.homeAdd" },
      { icon: "home-outline", text: "tip.homeWith", custody: true },
      { icon: "create-outline", text: "tip.homeChange" },
    ],
  },
  calendar: {
    title: "guide.readTitle",
    rows: [
      { sign: "line", text: "guide.line", adult: true, custody: true },
      { sign: "dot", text: "guide.dot" },
      { sign: "handover", text: "guide.handover", custody: true },
      { icon: "hand-left-outline", text: "tip.calendarTap" },
    ],
  },
  messages: {
    title: "tip.messagesTitle",
    rows: [
      { icon: "create-outline", text: "tip.messagesNew" },
      { icon: "people-outline", text: "tip.messagesPeople" },
      { icon: "hand-left-outline", text: "tip.messagesPin" },
    ],
  },
  chat: {
    title: "tip.chatTitle",
    rows: [
      { icon: "add-circle", text: "tip.chatMore", custody: true },
      { icon: "add-circle", text: "tip.chatMorePlain", custody: false },
      { icon: "hand-left-outline", text: "tip.chatHold" },
    ],
  },
  profile: {
    title: "tip.profileTitle",
    rows: [
      { icon: "chevron-down", text: "tip.profileChild" },
      { icon: "wallet-outline", text: "tip.profileFamily" },
      { icon: "settings-outline", text: "tip.profileSettings" },
    ],
  },
  expenses: {
    title: "tip.expensesTitle",
    rows: [
      { icon: "add", text: "tip.expensesAdd", adult: true },
      { icon: "repeat", text: "tip.expensesRepeat", adult: true },
      { icon: "swap-horizontal", text: "tip.expensesOwe" },
    ],
  },
  familyExpenses: {
    title: "tip.familyTitle",
    rows: [
      { icon: "wallet-outline", text: "tip.familyAll" },
      { icon: "chevron-forward", text: "tip.familyChild" },
      { icon: "swap-horizontal", text: "tip.familyToPay" },
    ],
  },
  todos: {
    title: "tip.todosTitle",
    rows: [
      { icon: "add", text: "tip.todosAdd" },
      { icon: "ellipse-outline", text: "tip.todosDone" },
      { icon: "people-outline", text: "tip.todosLists" },
      { icon: "arrow-back", text: "tip.todosClose" },
    ],
  },
  inbox: {
    title: "tip.inboxTitle",
    rows: [
      { icon: "notifications-outline", text: "tip.inboxAnswer" },
      { icon: "hourglass-outline", text: "tip.inboxWaiting" },
      { icon: "time-outline", text: "tip.inboxChanges" },
    ],
  },
  custody: {
    title: "tip.custodyTitle",
    rows: [
      { icon: "calendar-outline", text: "tip.custodyPlan" },
      { icon: "hand-left-outline", text: "tip.custodyDay" },
      { icon: "people-outline", text: "tip.custodyApprove" },
    ],
  },
  handover: {
    title: "handover.title",
    rows: [
      { icon: "swap-horizontal", text: "handover.guideDay", custody: true },
      { icon: "checkmark-circle-outline", text: "handover.guideTick", custody: true },
      { icon: "eye-outline", text: "handover.guideSeen", custody: true },
      { icon: "calendar-outline", text: "handover.guideBack", custody: true },
    ],
  },
  calm: {
    title: "calm.title",
    rows: [
      { icon: "moon-outline", text: "calm.gathered" },
      { icon: "chatbubble-outline", text: "calm.chat" },
      { icon: "flash-outline", text: "calm.soon" },
      { icon: "phone-portrait-outline", text: "calm.inApp" },
      { icon: "lock-closed-outline", text: "calm.private" },
    ],
  },
};

/** What a page is for: only what goes for this family. */
export function TipRows({ tip, color }: { tip: PageWithTip; color?: string }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const isKid = useIsKid();
  const { hasCustody } = useHousehold();
  const { data: children } = useChildren(user?.id);

  // Without children there is only one colour. With a line, it says what they are.
  const dot: { sign: CalendarSignKind; text: TranslationKey } =
    children?.length === 0
      ? { sign: "dot", text: "guide.dot" }
      : { sign: "dots", text: isKid || !hasCustody ? "guide.dotColour" : "guide.dotSame" };

  const usesCustody = hasCustody && children?.length !== 0;
  return PAGES[tip].rows
    .filter(({ adult, custody }) => (!adult || !isKid) && (custody ?? usesCustody) === usesCustody)
    .map((row) => ("sign" in row && row.sign === "dot" ? { ...row, ...dot } : row))
    .map((row) => (
      <View key={row.text} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View style={{ width: 28, alignItems: "center" }}>
          {"sign" in row ? (
            <CalendarSign kind={row.sign} color={color} />
          ) : (
            <Ionicons name={row.icon} size={20} color={colors.primary} />
          )}
        </View>
        <AppText variant="footnote" style={{ flex: 1 }}>
          {t(row.text)}
        </AppText>
      </View>
    ));
}

/** What a page is for, shown on it until it is put away once. All of them are in `app/guides.tsx`. */
export function PageTip({
  tip,
  color,
  style,
}: {
  tip: PageWithTip;
  /** Of the marks in the calendar. */
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: user } = useCurrentUser();
  const { data: children } = useChildren(user?.id);
  const { data: seen } = useSeenTip(tip, user?.id);
  const markSeen = useMarkTipSeen(tip, user?.id);
  // Profile's is all about the children.
  if (seen !== false || (tip === "profile" && !children?.length)) return null;

  return (
    <Card style={[{ gap: spacing.sm }, style]}>
      <AppText variant="callout" weight="600" accessibilityRole="header">
        {t(PAGES[tip].title)}
      </AppText>
      <TipRows tip={tip} color={color} />
      <Button
        label={t("tip.done")}
        size="sm"
        style={{ marginTop: spacing.xs }}
        onPress={() => markSeen.mutate()}
      />
    </Card>
  );
}
