import { ContactBook } from "@/components/ContactBook";
import React from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Every child's contacts in one list. */
export default function ContactsScreen() {
  const insets = useSafeAreaInsets();
  return <ContactBook bottomInset={insets.bottom} />;
}
