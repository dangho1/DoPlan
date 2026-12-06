import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { AppText } from "@/components/ui/AppText";
import { useTheme } from "@/hooks/useTheme";
import type { Message } from "@/lib/types";
import { supabase } from "@/lib/supabase";

/**
 * Attachment inside a chat bubble (DOP-112). The bucket is private, so the
 * signed URL is resolved here; images render inline, other files show a row
 * that opens the system viewer.
 */
export function AttachmentMessage({
  message,
  mine,
  onBubbleColor,
}: {
  message: Message;
  mine: boolean;
  /** Text colour on your own bubble when the chat has a theme (DOP-137). */
  onBubbleColor?: string;
}) {
  const { colors, radius, spacing } = useTheme();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!message.attachment_url) return;

    supabase.storage
      .from("chat-attachments")
      .createSignedUrl(message.attachment_url, 60 * 60)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) {
          setFailed(true);
          return;
        }
        setSignedUrl(data.signedUrl);
      });

    return () => {
      cancelled = true;
    };
  }, [message.attachment_url]);

  if (!message.attachment_url) return null;

  const isImage = (message.attachment_type ?? "").startsWith("image/");
  const name = message.attachment_name || "Attachment";

  const open = async () => {
    if (!signedUrl) return;
    try {
      await Linking.openURL(signedUrl);
    } catch {
      setFailed(true);
    }
  };

  if (isImage) {
    return (
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`Open image ${name}`}
        onPress={open}
        disabled={!signedUrl}
        style={{ marginBottom: message.content ? spacing.sm : 0 }}
      >
        {signedUrl ? (
          <Image
            source={{ uri: signedUrl }}
            style={{
              width: 210,
              height: 160,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceSunken,
            }}
            resizeMode="cover"
          />
        ) : (
          <View
            style={{
              width: 210,
              height: 160,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceSunken,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={failed ? "alert-circle-outline" : "image-outline"}
              size={26}
              color={colors.inkSecondary}
            />
          </View>
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open file ${name}`}
      onPress={open}
      disabled={!signedUrl}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        paddingVertical: 6,
        marginBottom: message.content ? spacing.sm : 0,
      }}
    >
      <Ionicons
        name="document-attach-outline"
        size={20}
        color={mine ? (onBubbleColor ?? colors.onPrimary) : colors.primary}
      />
      <AppText
        variant="footnote"
        numberOfLines={1}
        style={{
          flexShrink: 1,
          color: mine ? (onBubbleColor ?? colors.onPrimary) : colors.ink,
          textDecorationLine: "underline",
        }}
      >
        {name}
      </AppText>
    </Pressable>
  );
}
