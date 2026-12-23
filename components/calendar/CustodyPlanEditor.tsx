import React from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AppText, Button, DateField, IconButton } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import {
  getWeekOwners,
  hasOnlyWholeDays,
  hasOverlap,
  isEmptyCustodyPlan,
  planToDrafts,
  readSimplePlan,
  type CustodyDrafts,
  type SimpleCustodyPlan,
} from "@/lib/calendar/custodyPlan";
import {
  addTurn,
  changeTurnGuardian,
  everyOtherWeek,
  getCycleLength,
  getRollingWeek,
  MAX_TURN_DAYS,
  pickTurnGuardian,
  removeTurn,
  setTurnDays,
  type RollingPlan,
} from "@/lib/calendar/custodyRolling";
import {
  formatLocalDateInput,
  getIsoWeekNumber,
  getWeekPatternForDate,
  parseLocalDateInput,
  startOfWeek,
} from "@/lib/calendar/utils";
import {
  findHandover,
  splitHandovers,
  type HandoverRule,
} from "@/lib/calendar/handover";
import { getLocale, useLanguage } from "@/lib/i18n";
import { HandoverEditor } from "./HandoverEditor";

type Guardian = { id: string; name: string; color: string };

interface CustodyPlanEditorProps {
  childName: string;
  guardians: Guardian[];
  currentUserId?: string;
  drafts: CustodyDrafts;
  onChange: (drafts: CustodyDrafts) => void;
  /** Set while the rolling choice is open; it takes the place of the drafts. */
  rolling: RollingPlan | null;
  onRollingChange: (rolling: RollingPlan | null) => void;
  handover: HandoverRule;
  onHandoverChange: (rule: HandoverRule) => void;
}

/** The custody schedule as two questions and a picture of the answer. */
export function CustodyPlanEditor({
  childName,
  guardians,
  currentUserId,
  drafts,
  onChange,
  rolling,
  onRollingChange,
  handover,
  onHandoverChange,
}: CustodyPlanEditorProps) {
  const { colors, radius, spacing } = useTheme();
  const { t } = useLanguage();

  const savedPlan = readSimplePlan(drafts);
  const plan = rolling ? null : savedPlan;
  const isEmpty = isEmptyCustodyPlan(drafts);
  const guardianIds = guardians.map((guardian) => guardian.id);
  const me = guardians.find((guardian) => guardian.id === currentUserId) ?? guardians[0];
  const other = guardians.find((guardian) => guardian.id !== me.id) ?? me;
  const nameOf = (guardian: Guardian) =>
    guardian.id === currentUserId ? t("custody.youLabel") : guardian.name.trim();

  const monday = startOfWeek(new Date());
  const weeks = [0, 1, 2].map((offset) => {
    const week = new Date(monday);
    week.setDate(week.getDate() + offset * 7);
    return week;
  });
  const thisPattern = getWeekPatternForDate(monday) === "odd" ? "odd" : "even";
  const otherPattern = thisPattern === "odd" ? "even" : "odd";

  const setPlan = (next: SimpleCustodyPlan) => {
    onRollingChange(null);
    onChange(planToDrafts(next, guardianIds));
  };

  // A schedule that starts later is drawn from the week it starts in.
  const rollingStart = rolling ? parseLocalDateInput(rolling.start) : null;
  const firstRollingWeek =
    rollingStart && rollingStart > monday ? startOfWeek(rollingStart) : monday;
  const rollingWeeks = [0, 1, 2].map(
    (offset) =>
      new Date(
        firstRollingWeek.getFullYear(),
        firstRollingWeek.getMonth(),
        firstRollingWeek.getDate() + offset * 7,
      ),
  );

  // Schedules saved by odd and even weeks open here too, as whoever has this
  // week. The first change makes them count from a date instead.
  const weeksPlan =
    rolling?.kind === "weeks"
      ? rolling
      : savedPlan?.kind === "alternating"
        ? everyOtherWeek(
            formatLocalDateInput(monday),
            savedPlan[thisPattern],
            savedPlan[otherPattern],
          )
        : everyOtherWeek(formatLocalDateInput(monday), me.id, other.id);
  const showsWeeks = rolling ? rolling.kind === "weeks" : plan?.kind === "alternating";

  // The week as chosen, with both people on the days the child changes hands.
  const ownersIn = (week: Date) =>
    rolling ? getRollingWeek(rolling, week) : getWeekOwners(drafts, week);
  const sundayBefore = (week: Date) =>
    ownersIn(new Date(week.getFullYear(), week.getMonth(), week.getDate() - 7))[6];
  const ownersWithHandovers = (week: Date) =>
    handover.kind === "none"
      ? ownersIn(week)
      : splitHandovers(ownersIn(week), sundayBefore(week));
  const wholeDays = hasOnlyWholeDays(drafts);
  const exampleDays = (rolling ? rollingWeeks : weeks).flatMap(ownersIn);
  const change = findHandover(exampleDays);
  const personFor = (id: string | undefined, fallback: Guardian) => {
    const guardian = guardians.find((item) => item.id === id) ?? fallback;
    return { name: nameOf(guardian), color: guardian.color };
  };

  const nextOwner = (day: number) => {
    if (plan?.kind !== "weekdays") return;
    const index = guardianIds.indexOf(plan.owners[day] ?? "");
    const owners = [...plan.owners];
    owners[day] = guardianIds[(index + 1) % guardianIds.length];
    setPlan({ kind: "weekdays", owners });
  };

  const renderChoice = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: "45%",
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: spacing.md,
        borderRadius: radius.md,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.primary : colors.line,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <AppText
        variant="callout"
        weight="600"
        tone={selected ? "primary" : "default"}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </Pressable>
  );

  const renderGuardians = (selectedId: string, onPick: (id: string) => void) => (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
      {guardians.map((guardian) =>
        renderChoice(guardian.id, nameOf(guardian), guardian.id === selectedId, () =>
          onPick(guardian.id),
        ),
      )}
    </View>
  );

  const renderTurn = (turn: RollingPlan["turns"][number], index: number) => {
    if (!rolling) return null;
    const guardian = guardians.find((item) => item.id === turn.guardianId) ?? me;
    const name = nameOf(guardian);
    return (
      <View
        key={index}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.xs,
          padding: spacing.xs,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("custody.changeTurnPerson", { name })}
          onPress={() => onRollingChange(changeTurnGuardian(rolling, index, guardianIds))}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            borderRadius: radius.sm,
            backgroundColor: `${guardian.color}40`,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <AppText variant="callout" weight="600" numberOfLines={1} style={{ flex: 1 }}>
            {name}
          </AppText>
          <Ionicons name="swap-horizontal" size={16} color={colors.ink} />
        </Pressable>
        <IconButton
          icon="remove"
          label={t("custody.fewerDays", { name })}
          disabled={turn.days <= 1}
          onPress={() => onRollingChange(setTurnDays(rolling, index, turn.days - 1))}
        />
        <AppText variant="callout" weight="600" align="center" style={{ minWidth: 60 }}>
          {t(turn.days === 1 ? "custody.dayCountOne" : "custody.dayCount", {
            count: String(turn.days),
          })}
        </AppText>
        <IconButton
          icon="add"
          label={t("custody.moreDays", { name })}
          disabled={turn.days >= MAX_TURN_DAYS}
          onPress={() => onRollingChange(setTurnDays(rolling, index, turn.days + 1))}
        />
        {rolling.turns.length > 2 ? (
          <IconButton
            icon="close"
            label={t("custody.removeTurn", { name })}
            onPress={() => onRollingChange(removeTurn(rolling, index))}
          />
        ) : null}
      </View>
    );
  };

  const renderWeek = (
    week: Date,
    onPressDay?: (day: number) => void,
    weekOwners = ownersWithHandovers(week),
  ) => (
    <View key={week.getTime()} style={{ flexDirection: "row", gap: 4 }}>
      {weekOwners.map((ownerIds, day) => {
        const date = new Date(week);
        date.setDate(date.getDate() + day);
        const owners = guardians.filter((guardian) => ownerIds.includes(guardian.id));
        owners.sort((a, b) => ownerIds.indexOf(a.id) - ownerIds.indexOf(b.id));
        const names = owners.map(nameOf);
        return (
          <Pressable
            key={day}
            disabled={!onPressDay}
            accessibilityRole={onPressDay ? "button" : "text"}
            accessibilityLabel={`${date.toLocaleDateString(getLocale(), { weekday: "long" })}: ${
              names.join(", ") || t("custody.noOneScheduled")
            }`}
            onPress={() => onPressDay?.(day)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 52,
              overflow: "hidden",
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceSunken,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <AppText variant="caption" tone="secondary" align="center" style={{ paddingTop: 4 }}>
              {date.toLocaleDateString(getLocale(), { weekday: "short" })}
            </AppText>
            {owners.map((owner, index) => (
              <View
                key={owner.id}
                style={{
                  flex: 1,
                  minHeight: 26,
                  justifyContent: "center",
                  paddingHorizontal: 2,
                  marginTop: index === 0 ? 2 : 1,
                  backgroundColor: `${owner.color}40`,
                }}
              >
                <AppText
                  variant="caption"
                  weight="600"
                  align="center"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {names[index]}
                </AppText>
              </View>
            ))}
          </Pressable>
        );
      })}
    </View>
  );

  const heading = (text: string) => (
    <AppText variant="subhead" accessibilityRole="header">
      {text}
    </AppText>
  );

  const changesByWeek = Object.values(drafts).some(
    (draft) => draft.days.length > 0 && draft.weekPattern !== "all",
  );
  // Week 53 and week 1 are both odd, so one guardian gets two weeks in a row.
  const doubled = weeks.findIndex(
    (week, index) =>
      index > 0 && getWeekPatternForDate(week) === getWeekPatternForDate(weeks[index - 1]),
  );

  return (
    <View style={{ gap: spacing.xl, marginBottom: spacing.lg }}>
      <View style={{ gap: spacing.sm }}>
        {heading(t("custody.howShare"))}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {renderChoice(
            "alternating",
            t("custody.planAlternating"),
            showsWeeks,
            () => {
              if (!showsWeeks) onRollingChange(weeksPlan);
            },
          )}
          {renderChoice("weekdays", t("custody.planWeekdays"), plan?.kind === "weekdays", () => {
            if (plan?.kind !== "weekdays") {
              setPlan({ kind: "weekdays", owners: Array(7).fill(me.id) });
            }
          })}
          {renderChoice("rolling", t("custody.planRolling"), rolling?.kind === "days", () => {
            if (rolling?.kind !== "days") {
              onRollingChange({
                kind: "days",
                start: formatLocalDateInput(new Date()),
                turns: [
                  { guardianId: me.id, days: 2 },
                  { guardianId: other.id, days: 3 },
                ],
              });
            }
          })}
        </View>
        {!plan && !rolling && !isEmpty ? (
          <AppText variant="footnote" tone="secondary">
            {t("custody.customPlan")}
          </AppText>
        ) : null}
      </View>

      {showsWeeks ? (
        <>
          <View style={{ gap: spacing.sm }}>
            {heading(t("custody.whoStarts"))}
            {renderGuardians(weeksPlan.turns[0].guardianId, (id) =>
              onRollingChange(pickTurnGuardian(weeksPlan, 0, id)),
            )}
            {guardians.length > 2 ? (
              <>
                <AppText variant="subhead" style={{ marginTop: spacing.sm }}>
                  {t("custody.otherWeek")}
                </AppText>
                {renderGuardians(weeksPlan.turns[1].guardianId, (id) =>
                  onRollingChange(pickTurnGuardian(weeksPlan, 1, id)),
                )}
              </>
            ) : null}
          </View>
          <DateField
            label={t("custody.rollingStart")}
            value={weeksPlan.start}
            onChange={(start) => onRollingChange({ ...weeksPlan, start })}
            hint={t("custody.weeksStartHint")}
          />
        </>
      ) : null}

      {plan?.kind === "weekdays" ? (
        <View style={{ gap: spacing.sm }}>
          {heading(t("custody.whoWhichDay", { child: childName }))}
          <AppText variant="footnote" tone="secondary">
            {t("custody.tapDay")}
          </AppText>
          {renderWeek(monday, nextOwner, ownersIn(monday))}
        </View>
      ) : null}

      {rolling?.kind === "days" ? (
        <>
          <View style={{ gap: spacing.sm }}>
            {heading(t("custody.rollingDays"))}
            <AppText variant="footnote" tone="secondary">
              {t("custody.rollingHint")}
            </AppText>
            {rolling.turns.map(renderTurn)}
            <Button
              label={t("custody.addTurn")}
              icon="add"
              variant="ghost"
              size="sm"
              onPress={() => onRollingChange(addTurn(rolling))}
            />
          </View>
          <DateField
            label={t("custody.rollingStart")}
            value={rolling.start}
            onChange={(start) => onRollingChange({ ...rolling, start })}
          />
        </>
      ) : null}

      {rolling || (!isEmpty && wholeDays) ? (
        <HandoverEditor
          rule={handover}
          onChange={onHandoverChange}
          from={personFor(exampleDays[change - 1]?.[0], me)}
          to={personFor(exampleDays[change]?.[0], other)}
        />
      ) : null}
      {!rolling && !isEmpty && !wholeDays ? (
        <View style={{ gap: spacing.sm }}>
          {heading(t("custody.handoverQuestion"))}
          <AppText variant="footnote" tone="secondary">
            {t("custody.handoverOwnTimes")}
          </AppText>
        </View>
      ) : null}

      {rolling ? (
        <View style={{ gap: spacing.sm }}>
          {heading(t("custody.preview"))}
          <AppText variant="footnote" tone="secondary">
            {rolling.kind === "weeks"
              ? t("custody.weeksRepeat")
              : t("custody.rollingRepeats", { count: String(getCycleLength(rolling)) })}
          </AppText>
          {rollingWeeks.map((week) => (
            <View key={week.getTime()} style={{ gap: 4 }}>
              <AppText variant="footnote" tone="secondary">
                {`${t("calendar.week")} ${getIsoWeekNumber(week)}${
                  week.getTime() === monday.getTime() ? ` · ${t("custody.thisWeek")}` : ""
                }`}
              </AppText>
              {renderWeek(week)}
            </View>
          ))}
        </View>
      ) : null}

      {!rolling && !isEmpty && (plan?.kind !== "weekdays" || handover.kind !== "none") ? (
        <View style={{ gap: spacing.sm }}>
          {heading(t(plan ? "custody.preview" : "custody.currentPlan"))}
          {(changesByWeek ? weeks : weeks.slice(0, 1)).map((week, index) => (
            <View key={week.getTime()} style={{ gap: 4 }}>
              <AppText variant="footnote" tone="secondary">
                {`${t("calendar.week")} ${getIsoWeekNumber(week)}${
                  index === 0 ? ` · ${t("custody.thisWeek")}` : ""
                }`}
              </AppText>
              {renderWeek(week)}
            </View>
          ))}
          {(changesByWeek ? weeks : [monday]).some((week) => hasOverlap(drafts, week)) ? (
            <AppText variant="footnote" tone="danger">
              {t("custody.overlap")}
            </AppText>
          ) : null}
          {changesByWeek && doubled > 0 ? (
            <AppText variant="footnote" tone="secondary">
              {t("custody.yearTurn", {
                first: String(getIsoWeekNumber(weeks[doubled - 1])),
                second: String(getIsoWeekNumber(weeks[doubled])),
              })}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
