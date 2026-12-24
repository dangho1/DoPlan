import { ContactBook } from "@/components/ContactBook";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams } from "expo-router";
import React from "react";

/** One child's contacts. */
export default function ChildContactsScreen() {
  const tabBarHeight = useBottomTabBarHeight();
  const { childId = "", childName = "" } = useLocalSearchParams<{
    childId?: string;
    childName?: string;
  }>();
  return <ContactBook childId={childId} childName={childName} bottomInset={tabBarHeight} />;
}
