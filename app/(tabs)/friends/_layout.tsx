import { Stack } from "expo-router";
import React from "react";

// The message list is always at the bottom of this stack. Opening a chat with
// `withAnchor` puts it there even if the tab was never visited (DOP-157).
export const unstable_settings = { initialRouteName: "index" };

export default function ChatTabLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[conversationId]" options={{ headerShown: false }} />
      <Stack.Screen name="media" />
      <Stack.Screen name="people" />
      <Stack.Screen name="search" options={{ animation: "fade" }} />
    </Stack>
  );
}
