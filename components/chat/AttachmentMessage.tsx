import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import React, { useEffect, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import { AppText } from "@/components/ui/AppText";
import { ImageViewer } from "@/components/chat/ImageViewer";
import { useTheme } from "@/hooks/useTheme";
import type { Message } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/i18n";

/**
 * Attachment inside a chat bubble (DOP-112). The bucket is private, so the
 * signed URL is resolved here; images render inline, other files show a row
 * that opens the system viewer.
 */
export function AttachmentMessage({
  message,
  mine,
  onBubbleColor,
  onLongPress,
}: {
  message: Message;
  mine: boolean;
  /** A picture or file takes the touch from the bubble it lies in. */
  onLongPress?: () => void;
  /** Text colour on your own bubble when the chat has a theme (DOP-137). */
  onBubbleColor?: string;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);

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

  if ((message.attachment_type ?? "").startsWith("audio/")) {
    return (
      <VoicePlayer
        url={signedUrl}
        failed={failed}
        color={mine ? (onBubbleColor ?? colors.onPrimary) : colors.primary}
        textColor={mine ? (onBubbleColor ?? colors.onPrimary) : colors.ink}
        hasText={!!message.content}
        onLongPress={onLongPress}
      />
    );
  }

  const isImage = (message.attachment_type ?? "").startsWith("image/");
  const name = message.attachment_name || t("chat.attachmentPreview");

  const openFile = async () => {
    if (!signedUrl) return;
    try {
      await Linking.openURL(signedUrl);
    } catch {
      setFailed(true);
    }
  };

  if (isImage) {
    // Full-screen viewer, not the web browser (DOP-158).
    return (
      <>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={t("chat.openImage", { name })}
          accessibilityHint={t("chat.openImageHint")}
          onPress={() => signedUrl && setViewerUrl(signedUrl)}
          delayLongPress={280}
          onLongPress={onLongPress}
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
        <ImageViewer
          url={viewerUrl}
          name={name}
          type={message.attachment_type}
          onClose={() => setViewerUrl(null)}
        />
      </>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("chat.openFile", { name })}
      onPress={openFile}
      delayLongPress={280}
      onLongPress={onLongPress}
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

function formatClock(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Play/pause with a progress bar for a voice message (DOP-150). */
function VoicePlayer({
  url,
  failed,
  color,
  textColor,
  hasText,
  onLongPress,
}: {
  url: string | null;
  failed: boolean;
  color: string;
  textColor: string;
  hasText: boolean;
  onLongPress?: () => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const player = useAudioPlayer(url ? { uri: url } : null);
  const status = useAudioPlayerStatus(player);
  const ready = !!url && status.isLoaded;
  const progress =
    status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;

  const toggle = () => {
    if (!ready) return;
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || progress >= 1) player.seekTo(0);
    player.play();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status.playing ? t("chat.pauseVoice") : t("chat.playVoice")}
      onPress={toggle}
      delayLongPress={280}
      onLongPress={onLongPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        width: 190,
        paddingVertical: 4,
        marginBottom: hasText ? spacing.sm : 0,
        opacity: ready || failed ? 1 : 0.6,
      }}
    >
      <Ionicons
        name={
          failed
            ? "alert-circle-outline"
            : status.playing
              ? "pause-circle"
              : "play-circle"
        }
        size={34}
        color={color}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <View
          style={{
            height: 4,
            borderRadius: 2,
            backgroundColor: color,
            opacity: 0.3,
            overflow: "hidden",
          }}
        />
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            height: 4,
            borderRadius: 2,
            width: `${progress * 100}%`,
            backgroundColor: color,
          }}
        />
        <AppText variant="caption" style={{ color: textColor }}>
          {status.playing || progress > 0
            ? formatClock(status.currentTime)
            : formatClock(status.duration)}
        </AppText>
      </View>
    </Pressable>
  );
}
