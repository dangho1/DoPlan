import CombinedCalendar from "@/components/calendar/CombinedCalendar";
import { useLocalSearchParams, useRouter } from "expo-router";

export default function ChildCalendarScreen() {
  const { childId, date, open } = useLocalSearchParams<{
    childId?: string;
    date?: string;
    open?: "custody";
  }>();
  const router = useRouter();

  return (
    <CombinedCalendar
      childId={childId}
      date={date}
      openOnLoad={open}
      onBack={() => router.back()}
    />
  );
}
