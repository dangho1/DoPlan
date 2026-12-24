import {
  ChildCalendarSheets,
  type AddFormKind,
  type ChildCalendarMode,
} from "@/components/calendar/ChildCalendarSheets";
import { PickedDaysBar } from "@/components/calendar/PickedDaysBar";
import { useOpenOutsideEvent } from "@/components/calendar/useDayActions";
import { PackingSheet } from "@/components/calendar/PackingSheet";
import { DayAgenda, type AgendaEvent, type Packing } from "@/components/calendar/DayAgenda";
import { TodoRows } from "@/components/todos/TodoRows";
import { MonthPicker } from "./MonthPicker";
import { getMyCustodyLanes, MonthStrip, WEEK_NUMBER_WIDTH, type MonthStripHandle } from "./MonthStrip";
import { AppText, Button, Chip, EmptyState, Field, IconButton, ScreenHeader, Sheet } from "@/components/ui";
import { useIsOffline } from "@/lib/network";
import { useIsKid, useKidChildIds } from "@/hooks/queries/useKids";
import { useFamilySearch } from "@/hooks/queries/useTodayFamily";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import {
  formatLocalDateKey,
  getDaysInMonth,
  parseLocalDateInput,
} from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { describePacking, itemsOn } from "@/lib/packing";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useChildren } from "@/hooks/queries/useChildren";
import { useShownDays, type ShownDays } from "@/hooks/useShownDays";
import { toggleShownChild } from "@/lib/calendar/severalChildren";
import {
  getRangeDates,
  rangeBetween,
  type OverrideRange,
} from "@/lib/calendar/overrideRange";
import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface CombinedCalendarProps {
  onBack?: () => void;
  childId?: string;
  date?: string;
  /** Opens this for `childId` as soon as the calendar has loaded. */
  openOnLoad?: ChildCalendarMode;
}

type ChildRef = { id: string; name: string };
type CalendarSheet = "menu" | "month" | "search" | { pickChildFor: ChildCalendarMode; date: Date };
type CalendarAction = {
  key: number;
  mode: ChildCalendarMode;
  /** Which of the add forms to begin with. */
  form?: AddFormKind;
  /** Null when the form asks which child it is for. */
  child: ChildRef | null;
  date: Date;
  /** Several days picked in the month. */
  range?: OverrideRange;
  /** More children than `child`, already picked. */
  extraChildIds?: string[];
  /** Your own activity, for no child. */
  personal?: boolean;
  event?: AgendaEvent["source"];
};

/**
 * How long a Sheet takes to slide away. iOS drops a modal that is presented
 * while another one is still being dismissed.
 */
const SHEET_DISMISS_MS = 600;

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The title, on its own so that rolling past months draws nothing else again. */
function ShownMonth({
  ref,
  initial,
  children,
}: {
  ref: React.Ref<(month: Date) => void>;
  initial: Date;
  children: (month: Date) => React.ReactNode;
}) {
  const [month, setMonth] = useState(initial);
  useImperativeHandle(ref, () => setMonth, []);
  return children(month);
}

/** Days in one month, which is loaded when it is not there yet. */
function DaysOfMonth({
  children,
  ...options
}: Parameters<typeof useShownDays>[0] & { children: (days: ShownDays) => React.ReactNode }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const offline = useIsOffline();
  const days = useShownDays(options);
  const { data, isError, refetch } = days.calendar;
  if (data) return children(days);
  if (offline) {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title={t("offline.nothingSaved")}
        message={t("offline.nothingSavedBody")}
      />
    );
  }
  return isError ? (
    <EmptyState
      icon="alert-circle-outline"
      title={t("calendar.loadError")}
      message={t("calendar.retryHint")}
      actionLabel={t("calendar.retry")}
      onAction={() => void refetch()}
    />
  ) : (
    <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
  );
}

export default function CombinedCalendar({ onBack, childId, date, openOnLoad }: CombinedCalendarProps) {
  const { colors, spacing, radius } = useTheme();
  const { language, t } = useLanguage();
  const locale = language === "sv" ? "sv-SE" : "en-GB";
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const isKid = useIsKid(childId);

  const [selectedDate, setSelectedDate] = useState(
    () => parseLocalDateInput(date ?? "") ?? new Date(),
  );
  // The days picked in the month: one by tapping it, several by dragging or by
  // tapping the first and the last. `firstTapped` is the day the next tap makes a range with.
  const [pickedRange, setPickedRange] = useState<OverrideRange | null>(null);
  const [draggingDays, setDraggingDays] = useState(false);
  const firstTapped = useRef<string | null>(null);
  /** The children picked at the top; none picked shows them all. */
  const [shownChildIds, setShownChildIds] = useState<string[]>([]);
  const [sheet, setSheet] = useState<CalendarSheet>("menu");
  const [sheetVisible, setSheetVisible] = useState(false);
  const [action, setAction] = useState<CalendarAction | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const strip = useRef<MonthStripHandle>(null);
  const clearPickedDays = () => {
    setPickedRange(null);
    firstTapped.current = null;
  };
  const pickDays = (range: OverrideRange) => {
    const from = parseLocalDateInput(range.from);
    if (from) {
      setSelectedDate(from);
      strip.current?.name(from);
    }
    setPickedRange(range);
  };
  const tapDay = (day: string) => {
    // The same day again puts away what came up for it.
    if (pickedRange?.from === day && pickedRange.to === day) {
      clearPickedDays();
      return;
    }
    const first = firstTapped.current;
    const completes = !!first && first !== day;
    firstTapped.current = completes ? null : day;
    pickDays(completes ? rangeBetween(first, day) : { from: day, to: day });
  };

  const offline = useIsOffline();
  const shownDays = useShownDays({ userId: user?.id, childId, month: selectedDate, shownChildIds });
  const { calendar, children, pickedPersonal, showsAll, visibleChildren, showsPersonal, childColorMap } =
    shownDays;
  // One child's calendar shows only that child, but its forms offer them all.
  const { data: allChildren } = useChildren(user?.id);
  const kidOf = useKidChildIds();
  const [packing, setPacking] = useState<{
    key: number;
    going: Child[];
    day: string;
    visible: boolean;
  } | null>(null);
  const openOutside = useOpenOutsideEvent();
  const childIds = children.map((child) => child.id);
  const search = useFamilySearch(
    children.map(({ id, name, color }) => ({ id, name, color })),
    searchTerm,
    false,
  );
  const { refetch } = calendar;
  useFocusEffect(useCallback(() => {
    void refetch();
  }, [refetch]));

  // --- Moving around --------------------------------------------------------

  const showMonthTitle = useRef<(month: Date) => void>(null);
  /** The month scrolled to, which need not be the one with the selected day. */
  const shownMonth = useRef(selectedDate);

  const goToDate = (day: Date) => {
    clearPickedDays();
    setSelectedDate(day);
    strip.current?.goTo(day);
  };

  /** Opens a month at its first day, or at today when it is this month. */
  const goToMonth = (month: Date) => {
    const today = new Date();
    const isThisMonth =
      month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
    goToDate(isThisMonth ? today : month);
  };

  // --- Forms ----------------------------------------------------------------

  const toggleShown = (id: string) =>
    setShownChildIds((shown) =>
      toggleShownChild(shown, id, childId ? childIds : [...childIds, PERSONAL_ID]),
    );

  const openAction = (
    mode: ChildCalendarMode,
    options: {
      form?: AddFormKind;
      child?: ChildRef;
      date?: Date;
      range?: OverrideRange;
      extraChildIds?: string[];
      personal?: boolean;
      event?: AgendaEvent["source"];
    } = {},
  ) => {
    // The next tap in the month starts over.
    firstTapped.current = null;
    setAction((previous) => ({
      key: (previous?.key ?? 0) + 1,
      mode,
      form: options.form,
      child: options.child ?? null,
      date: options.date ?? selectedDate,
      range: options.range,
      extraChildIds: options.extraChildIds,
      personal: options.personal,
      event: options.event,
    }));
  };

  const openSheet = (next: CalendarSheet) => {
    setSheet(next);
    setSheetVisible(true);
  };

  const closeSheetThen = (next: () => void) => {
    setSheetVisible(false);
    setTimeout(next, SHEET_DISMISS_MS);
  };

  /** Opens something that concerns one child, asking which one if needed. */
  const selectAction = (mode: ChildCalendarMode, day: Date = selectedDate) => {
    // An imported calendar may also be your own, so that is always asked.
    if (visibleChildren.length !== 1 || (mode === "import" && !childId)) {
      openSheet({ pickChildFor: mode, date: day });
      return;
    }
    const open = () => openAction(mode, { child: visibleChildren[0], date: day });
    if (sheetVisible) closeSheetThen(open);
    else open();
  };

  /** These forms ask for the child themselves when several are shown. */
  const openAddForm = (
    day: Date = selectedDate,
    range?: OverrideRange,
    form?: AddFormKind,
  ) =>
    openAction("add", {
      form,
      range,
      // Children picked at the top are picked in the form too.
      child: visibleChildren.length === 1 || !showsAll ? visibleChildren[0] : undefined,
      extraChildIds: showsAll ? [] : visibleChildren.slice(1).map((child) => child.id),
      personal: pickedPersonal && visibleChildren.length === 0,
      date: day,
    });

  const [openOnLoadHandled, setOpenOnLoadHandled] = useState(false);
  useEffect(() => {
    if (!openOnLoad || isKid || openOnLoadHandled || children.length !== 1) return;
    setOpenOnLoadHandled(true);
    openAction(openOnLoad, { child: children[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, openOnLoad, openOnLoadHandled]);

  // --- Rendering ------------------------------------------------------------

  /** What the children bring; only guardians change it, and only they are asked to. */
  const packingFor = (ids: string[], day: string): Packing | null => {
    const going = (allChildren ?? []).filter((child) => ids.includes(child.id));
    const mine = going.filter((child) => !kidOf.includes(child.id));
    const text = describePacking(
      going.map((child) => ({ name: child.name.trim(), items: itemsOn(child, day) })),
    );
    if (mine.length === 0) return text ? { text } : null;
    return {
      text,
      onPress: () =>
        setPacking((open) => ({ key: (open?.key ?? 0) + 1, going: mine, day, visible: true })),
    };
  };

  /** A change for one day, filled in with what already differs from the schedule. */
  const changeHandoverFor = (ids: string[], day: Date) => {
    const [first, ...others] = children.filter(
      (child) => ids.includes(child.id) && !kidOf.includes(child.id),
    );
    if (!first) return undefined;
    return () =>
      openAction("override", {
        child: first,
        extraChildIds: others.map((child) => child.id),
        date: day,
      });
  };

  const renderDay = (
    day: Date,
    { getCustodyText, getEventsForDate, getNotesForDate, getTodosDueOn }: ShownDays,
  ) => {
    const dateKey = formatLocalDateKey(day);
    const { custody, handovers } = getCustodyText(day);
    const dueTodos = getTodosDueOn(dateKey);

    return (
      <DayAgenda
        key={dateKey}
        date={day}
        locale={locale}
        isToday={dateKey === formatLocalDateKey(new Date())}
        showChildNames={visibleChildren.length + (showsPersonal ? 1 : 0) > 1}
        events={getEventsForDate(day)}
        custody={custody}
        handovers={handovers}
        packingFor={(ids) => (dateKey < formatLocalDateKey(new Date()) ? null : packingFor(ids, dateKey))}
        changeHandoverFor={(ids) =>
          dateKey < formatLocalDateKey(new Date()) ? undefined : changeHandoverFor(ids, day)
        }
        notes={getNotesForDate(day)}
        onOpenDay={() => selectAction("day", day)}
        onOpenEvent={(event) => {
          if (openOutside(event)) return;
          openAction("event", {
            child:
              event.childId === PERSONAL_ID
                ? undefined
                : { id: event.childId, name: event.childName },
            personal: event.childId === PERSONAL_ID,
            date: day,
            event: event.source,
          });
        }}
        onAdd={() => openAddForm(day)}
        todos={dueTodos.length > 0 ? <TodoRows framed todos={dueTodos} /> : undefined}
      />
    );
  };

  const renderMonth = () => {
    const daysByMonth: Date[][] = [];
    (pickedRange ? getRangeDates(pickedRange) : [selectedDate]).forEach((day) => {
      const last = daysByMonth[daysByMonth.length - 1];
      if (last?.[0].getMonth() === day.getMonth()) last.push(day);
      else daysByMonth.push([day]);
    });
    const cells = getDaysInMonth(selectedDate);
    const anyHandover = cells.some(
      (cell) =>
        cell.isCurrentMonth && shownDays.hasHandover(shownDays.getCustodyText(cell.date)),
    );
    const childrenWithYou = [
      ...new Set(
        cells
          .filter((cell) => cell.isCurrentMonth)
          .flatMap((cell) => 
            getMyCustodyLanes(shownDays, user?.id, cell.date).map((lane) => lane.childId),
          ),
      ),
    ];

    return (
      <ScrollView
        scrollEnabled={!draggingDays}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.line,
            padding: spacing.md,
          }}
        >
          <View style={{ flexDirection: "row", marginBottom: 4 }}>
            <View style={{ width: WEEK_NUMBER_WIDTH, alignItems: "center" }}>
              <AppText variant="caption" tone="muted">{t("calendar.weekShort")}</AppText>
            </View>
            {cells.slice(0, 7).map(({ date: day }) => (
              <View key={day.getDay()} style={{ flex: 1, alignItems: "center" }}>
                <AppText variant="caption" tone="muted">
                  {day.toLocaleDateString(locale, { weekday: "short" })}
                </AppText>
              </View>
            ))}
          </View>
          <MonthStrip
            ref={strip}
            userId={user?.id}
            childId={childId}
            shownChildIds={shownChildIds}
            selectedDate={selectedDate}
            pickedRange={pickedRange}
            locale={locale}
            dragging={draggingDays}
            daysFromLeft={spacing.xl + spacing.md + WEEK_NUMBER_WIDTH}
            onTapDay={tapDay}
            onDragStart={() => {
              firstTapped.current = null;
              setDraggingDays(true);
            }}
            onDragDays={pickDays}
            onDragEnd={() => setDraggingDays(false)}
            onShowMonth={(month) => {
              shownMonth.current = month;
              showMonthTitle.current?.(month);
            }}
          />
          {childrenWithYou.length > 0 || anyHandover ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: spacing.md,
                rowGap: spacing.xs,
                marginTop: spacing.sm,
              }}
            >
              {childrenWithYou.length > 0 ? (
                <AppText variant="caption" tone="secondary">
                  {t("calendar.withYouLegend")}
                </AppText>
              ) : null}
              {childrenWithYou.map((id) => (
                <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View
                    style={{
                      width: 14,
                      height: 3,
                      borderRadius: 2,
                      backgroundColor: childColorMap[id]?.color || colors.primary,
                    }}
                  />
                  <AppText variant="caption" tone="secondary">
                    {childColorMap[id]?.name}
                  </AppText>
                </View>
              ))}
              {anyHandover ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View
                    style={{
                      width: 13,
                      height: 13,
                      borderRadius: 7,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.primary,
                    }}
                  >
                    <Ionicons name="swap-horizontal" size={10} color={colors.onPrimary} />
                  </View>
                  <AppText variant="caption" tone="secondary">
                    {t("calendar.handover")}
                  </AppText>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        {daysByMonth.map((days) => (
          <DaysOfMonth
            key={`${days[0].getFullYear()}-${days[0].getMonth()}`}
            userId={user?.id}
            childId={childId}
            month={days[0]}
            shownChildIds={shownChildIds}
          >
            {(month) => days.map((day) => renderDay(day, month))}
          </DaysOfMonth>
        ))}
      </ScrollView>
    );
  };

  const owner = childId && children[0] ? children[0].name : t("calendar.family");

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ paddingTop: insets.top }}>
        <ShownMonth ref={showMonthTitle} initial={selectedDate}>
          {(month) => (
            <ScreenHeader
                title={capitalized(month.toLocaleDateString(locale, { month: "long" }))}
                subtitle={`${month.getFullYear()} · ${owner}`}
                onTitlePress={() => openSheet("month")}
                titleHint={t("calendar.chooseMonth")}
                showBack={!!onBack}
                onBack={onBack}
                large={!onBack}
                right={
                  <>
                    {children.length > 0 ? (
                      <IconButton
                        icon="ellipsis-horizontal"
                        label={t("calendar.more")}
                        onPress={() => openSheet("menu")}
                      />
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("home.today")}
                      onPress={() => goToDate(new Date())}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        alignSelf: "center",
                        backgroundColor: colors.primarySoft,
                      }}
                    >
                      <AppText variant="caption" tone="primary">
                        {t("home.today")}
                      </AppText>
                    </Pressable>
                  </>
                }
              />
          )}
        </ShownMonth>
      </View>

      {children.length > 1 || (children.length > 0 && !childId) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginBottom: spacing.md }}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, gap: spacing.sm }}
        >
          <Chip
            label={t("calendar.allChildren")}
            selected={showsAll}
            onPress={() => setShownChildIds([])}
          />
          {children.map((child) => (
            <Chip
              key={child.id}
              label={child.name}
              selected={shownChildIds.includes(child.id)}
              color={childColorMap[child.id]?.color}
              onPress={() => toggleShown(child.id)}
              icon={
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: childColorMap[child.id]?.color || colors.primary,
                  }}
                />
              }
            />
          ))}
          {childId ? null : (
            <Chip
              label={t("personal.me")}
              selected={pickedPersonal}
              color={childColorMap[PERSONAL_ID]?.color}
              onPress={() => toggleShown(PERSONAL_ID)}
              icon={
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: childColorMap[PERSONAL_ID]?.color || colors.primary,
                  }}
                />
              }
            />
          )}
        </ScrollView>
      ) : null}

      {children.length === 0 && calendar.isPending && offline ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t("offline.nothingSaved")}
          message={t("offline.nothingSavedBody")}
        />
      ) : children.length === 0 && calendar.isPending ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : children.length === 0 && calendar.isError && !calendar.data ? (
        <EmptyState
          icon="alert-circle-outline"
          title={t("calendar.loadError")}
          message={t("calendar.retryHint")}
          actionLabel={t("calendar.retry")}
          onAction={() => void refetch()}
        />
      ) : children.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={t(childId ? "calendar.loadError" : "calendar.addChildHint")}
        />
      ) : (
        renderMonth()
      )}

      {children.length > 0 && pickedRange && !draggingDays ? (
        <PickedDaysBar
          range={pickedRange}
          onChoose={(form) =>
            openAddForm(
              selectedDate,
              pickedRange.from === pickedRange.to ? undefined : pickedRange,
              form,
            )
          }
          onClose={clearPickedDays}
        />
      ) : null}

      <Sheet
        visible={sheetVisible}
        title={t(
          sheet === "menu"
            ? "tab.calendar"
            : sheet === "month"
              ? "calendar.chooseMonth"
              : sheet === "search"
                ? "calendar.search"
                : "calendar.chooseChild",
        )}
        onClose={() => setSheetVisible(false)}
        contentStyle={{ gap: spacing.sm }}
      >
        {sheet === "menu" ? (
          <>
            <Button
              label={t("calendar.search")}
              icon="search-outline"
              variant="secondary"
              onPress={() => {
                setSearchTerm("");
                setSheet("search");
              }}
            />
            <Button
              label={t("todo.title")}
              icon="checkbox-outline"
              variant="secondary"
              onPress={() => {
                setSheetVisible(false);
                router.push("/todos");
              }}
            />
            <Button
              label={t("packing.all")}
              icon="bag-handle-outline"
              variant="secondary"
              onPress={() => {
                setSheetVisible(false);
                router.push("/packing");
              }}
            />
            {isKid ? null : (
              <>
                <Button
                  label={t("calendar.custodyTitle")}
                  icon="people-outline"
                  variant="secondary"
                  onPress={() => selectAction("custody")}
                />
                <Button
                  label={t("calendar.import")}
                  icon="download-outline"
                  variant="secondary"
                  onPress={() => selectAction("import")}
                />
              </>
            )}
          </>
        ) : sheet === "month" ? (
          <MonthPicker
            key={String(sheetVisible)}
            value={shownMonth.current}
            locale={locale}
            onPick={(month) => {
              goToMonth(month);
              setSheetVisible(false);
            }}
          />
        ) : sheet === "search" ? (
          <>
            <Field
              label=""
              value={searchTerm}
              onChangeText={setSearchTerm}
              placeholder={t("home.searchHint")}
              icon="search-outline"
              autoCapitalize="none"
              autoFocus
              containerStyle={{ marginBottom: 0 }}
            />
            {search.data?.events.map((event) => (
              <Pressable
                key={event.id}
                accessibilityRole="button"
                onPress={() => {
                  // Never land on a day where the filter hides what was found.
                  if (!shownChildIds.includes(event.childId)) setShownChildIds([]);
                  goToDate(new Date(event.startTime));
                  setSheetVisible(false);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name={event.recurring ? "repeat-outline" : "calendar-outline"} size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {event.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {event.childName} · {new Date(event.startTime).toLocaleDateString(locale)}
                </AppText>
              </Pressable>
            ))}
            {search.data?.contacts.map((contact) => (
              <Pressable
                key={`contact-${contact.id}`}
                accessibilityRole="button"
                onPress={() => {
                  setSheetVisible(false);
                  router.push({
                    pathname: "/child/contacts",
                    params: { childId: contact.childId, childName: contact.childName },
                  });
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}
              >
                <Ionicons name="people-outline" size={18} color={colors.primary} />
                <AppText variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {contact.name}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {contact.role}
                </AppText>
              </Pressable>
            ))}
            {search.message ? (
              <AppText variant="footnote" tone="secondary">{t(search.message)}</AppText>
            ) : null}
          </>
        ) : (
          <>
            {children.map((child) => (
              <Button
                key={child.id}
                label={child.name}
                variant="secondary"
                onPress={() => closeSheetThen(() => openAction(sheet.pickChildFor, { child, date: sheet.date }))}
              />
            ))}
            {sheet.pickChildFor === "import" && !childId ? (
              <>
                <Button
                  label={t("personal.onlyMe")}
                  variant="secondary"
                  onPress={() => closeSheetThen(() => openAction("import", { personal: true, date: sheet.date }))}
                />
                <AppText variant="footnote" tone="secondary">{t("personal.hint")}</AppText>
              </>
            ) : null}
          </>
        )}
      </Sheet>

      {packing ? (
        <PackingSheet
          key={`packing-${packing.key}`}
          going={packing.going}
          day={packing.day}
          visible={packing.visible}
          onClose={() => setPacking({ ...packing, visible: false })}
          userId={user?.id}
        />
      ) : null}

      {action ? (
        <ChildCalendarSheets
          key={`action-${action.key}`}
          child={action.child}
          childOptions={childId && allChildren?.length ? allChildren : children}
          initialDate={action.date}
          initialRange={action.range}
          initialExtraChildIds={action.extraChildIds}
          personal={action.personal}
          offerPersonal={!childId}
          mode={action.mode}
          initialForm={action.form}
          event={action.event}
        />
      ) : null}
    </View>
  );
}
