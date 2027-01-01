import { goBack } from "@/lib/goBack";
import CombinedCalendar from "@/components/calendar/CombinedCalendar";
import { useLocalSearchParams } from "expo-router";

export default function ChildCalendarScreen() {
  const { childId, date } = useLocalSearchParams<{
    childId?: string;
    date?: string;
  }>();

  return (
    <CombinedCalendar
      childId={childId}
      date={date}
      onBack={() => goBack()}
    />
  );
}
