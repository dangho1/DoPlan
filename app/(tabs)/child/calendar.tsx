import CombinedCalendar from "@/components/calendar/CombinedCalendar";
import { useLocalSearchParams, useRouter } from "expo-router";

export default function ChildCalendarScreen() {
  const { childId, date } = useLocalSearchParams<{
    childId?: string;
    date?: string;
  }>();
  const router = useRouter();

  return (
    <CombinedCalendar
      childId={childId}
      date={date}
      onBack={() => router.back()}
    />
  );
}
