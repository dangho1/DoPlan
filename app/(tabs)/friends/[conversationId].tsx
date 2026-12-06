import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import {
  useAddConversationParticipants,
  useConversation,
  useLeaveConversation,
  useRemoveConversationParticipant,
  useRenameConversation,
  useSetConversationPhoto,
  useSetConversationTheme,
} from "@/hooks/queries/useConversations";
import { CHAT_THEMES, resolveChatTheme } from "@/constants/ChatThemes";
import { useFriends } from "@/hooks/queries/useFriendships";
import {
  MESSAGE_PAGE_SIZE,
  messageQueryKeyBase,
  useMarkMessagesRead,
  useMessages,
  useSendMessage,
} from "@/hooks/queries/useMessages";
import { useTypingIndicator } from "@/hooks/useTypingIndicator";
import { AttachmentMessage } from "@/components/chat/AttachmentMessage";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { Message } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
} from "../../../components/ui";

export default function ChatConversationScreen() {
  const { colors, spacing, radius, isDark } = useTheme();
  const { language, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { conversationId, friendId, friendName, title } = useLocalSearchParams<{
    conversationId?: string;
    friendId?: string;
    friendName?: string;
    title?: string;
  }>();

  const { data: currentUser } = useCurrentUser();
  const currentUserId = currentUser?.id;
  const { data: conversation } = useConversation(conversationId, currentUserId);
  const { data: friends = [] } = useFriends(currentUserId);
  const addParticipants = useAddConversationParticipants(currentUserId);
  const removeParticipant = useRemoveConversationParticipant(currentUserId);
  const leaveConversation = useLeaveConversation(currentUserId);
  const renameConversation = useRenameConversation(currentUserId);
  const setTheme = useSetConversationTheme(currentUserId);
  const setPhoto = useSetConversationPhoto(currentUserId);

  const effectiveFriendId =
    conversation?.participant_ids.find((id) => id !== currentUserId) ?? friendId ?? "";
  const displayTitle = conversation?.title || title || friendName || "Chat";
  // The chat's theme (DOP-137); `null` keeps the app's own colours.
  const chatTheme = resolveChatTheme(conversation?.theme, isDark);
  const chatCanvas = chatTheme?.background ?? colors.canvas;
  const bubbleColor = chatTheme?.bubble ?? colors.primary;
  const onBubbleColor = chatTheme?.onBubble ?? colors.onPrimary;
  const participantCount = conversation?.participant_ids.length ?? 0;
  const isGroup = participantCount > 2;
  const participantLabel =
    participantCount > 0
      ? `${participantCount} ${participantCount === 1 ? "member" : "members"}`
      : "Conversation";
  const memberNames = useMemo(
    () =>
      new Map(
        conversation?.members.map((member) => [member.user_id, member.display_name]) ?? [],
      ),
    [conversation?.members],
  );
  const memberAvatars = useMemo(
    () =>
      new Map(
        conversation?.members.map((member) => [member.user_id, member.avatar_url]) ?? [],
      ),
    [conversation?.members],
  );
  const availableFriends = useMemo(
    () => friends.filter((friend) => !conversation?.participant_ids.includes(friend.user_id)),
    [conversation?.participant_ids, friends],
  );

  const [messageLimit, setMessageLimit] = useState(MESSAGE_PAGE_SIZE);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [search, setSearch] = useState("");
  const [searchOffset, setSearchOffset] = useState(0);
  const searchPending = searchQuery.trim() !== search;
  const { data: messages = [], isLoading, isError, refetch } = useMessages(
    currentUserId,
    effectiveFriendId,
    conversationId,
    search ? MESSAGE_PAGE_SIZE + 1 : messageLimit,
    search,
    searchOffset,
  );
  const visibleMessages = searchPending
    ? []
    : search ? messages.slice(-MESSAGE_PAGE_SIZE) : messages;
  const sendMessage = useSendMessage(
    currentUserId,
    effectiveFriendId,
    conversationId,
    !isGroup,
  );
  const { mutate: markMessagesRead } = useMarkMessagesRead(
    currentUserId,
    effectiveFriendId,
    conversationId,
  );

  const myName = conversation?.members.find(
    (member) => member.user_id === currentUserId,
  )?.display_name;
  const { typingLabel, notifyTyping } = useTypingIndicator(
    conversationId,
    currentUserId,
    myName,
  );

  const [draft, setDraft] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  const voice = useVoiceRecorder();
  const [manageOpen, setManageOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const listRef = useRef<FlatList<Message>>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchOffset(0);
      setSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!currentUserId || !effectiveFriendId) return;

    markMessagesRead();

    const queryKey = messageQueryKeyBase(
      currentUserId,
      effectiveFriendId,
      conversationId,
    );
    const historyQueries = {
      queryKey,
      predicate: (query: { queryKey: readonly unknown[] }) =>
        query.queryKey[queryKey.length + 1] === "",
    };
    const refreshSearch = () => {
      void queryClient.invalidateQueries({
        queryKey,
        predicate: (query) => Boolean(query.queryKey[queryKey.length + 1]),
      });
    };
    const instanceId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;

    const channel = supabase
      .channel(`messages_${conversationId ?? effectiveFriendId}_${instanceId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: conversationId
            ? `conversation_id=eq.${conversationId}`
            : `sender_id=eq.${effectiveFriendId},receiver_id=eq.${currentUserId}`,
        },
        (payload) => {
          const newMsg = payload.new as Message;
          queryClient.setQueriesData<Message[]>(historyQueries, (old = []) => {
            if (old.some((message) => message.id === newMsg.id)) return old;
            return [...old, newMsg];
          });
          refreshSearch();
          markMessagesRead();
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages" },
        (payload) => {
          queryClient.setQueriesData<Message[]>(historyQueries, (old = []) =>
            old.filter((message) => message.id !== payload.old.id),
          );
          refreshSearch();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${conversationId ?? "00000000-0000-0000-0000-000000000000"}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ["conversation", conversationId],
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages" },
        (payload) => {
          queryClient.setQueriesData<Message[]>(historyQueries, (old = []) =>
            old.map((message) =>
              message.id === payload.new.id ? (payload.new as Message) : message,
            ),
          );
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    conversationId,
    currentUserId,
    effectiveFriendId,
    markMessagesRead,
    queryClient,
  ]);

  const uploadAndSendAttachment = async (
    uri: string,
    name: string,
    type: string,
  ) => {
    if (!conversationId) {
      Alert.alert(
        "Attachments need a saved chat",
        "Send a message first, then try again.",
      );
      return;
    }

    setUploadingAttachment(true);
    try {
      const response = await fetch(uri);
      const bytes = await response.arrayBuffer();
      const safeName = name.replace(/[^a-zA-Z0-9._-]/g, "_") || "attachment";
      const path = `${conversationId}/${Date.now()}-${safeName}`;
      const contentType = type || "application/octet-stream";

      const { error } = await supabase.storage
        .from("chat-attachments")
        .upload(path, bytes, { contentType, upsert: false });

      if (error) throw error;

      await sendMessage.mutateAsync({
        content: "",
        attachment: { path, type: contentType, name },
      });
    } catch {
      Alert.alert(t("chat.attachmentFailed"), t("chat.tryAgain"));
    } finally {
      setUploadingAttachment(false);
    }
  };

  const pickPhoto = async () => {
    if (!(await ensurePhotoPermission())) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    await uploadAndSendAttachment(
      asset.uri,
      asset.fileName || `photo-${Date.now()}.jpg`,
      asset.mimeType || "image/jpeg",
    );
  };

  const chooseChatPhoto = async () => {
    if (!conversationId || choosingPhoto || setPhoto.isPending) return;
    setChoosingPhoto(true);
    try {
      if (!(await ensurePhotoPermission())) return;
      const { canceled, assets } = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
      });
      if (canceled) return;

      const asset = assets[0];
      const avatarPath = `${conversationId}/avatar-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const response = await fetch(asset.uri);
      const { error } = await supabase.storage
        .from("chat-attachments")
        .upload(avatarPath, await response.arrayBuffer(), {
          contentType: asset.mimeType || "image/jpeg",
          upsert: false,
        });
      if (error) throw error;

      await setPhoto.mutateAsync({
        conversationId,
        avatarPath,
        previousPath: conversation?.avatar_path,
      });
    } catch {
      Alert.alert(t("chat.photoFailed"), t("chat.tryAgain"));
    } finally {
      setChoosingPhoto(false);
    }
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    await uploadAndSendAttachment(
      asset.uri,
      asset.name,
      asset.mimeType || "application/octet-stream",
    );
  };

  const startVoiceMessage = async () => {
    if (!conversationId) {
      Alert.alert(
        "Voice messages need a saved chat",
        "Send a message first, then try again.",
      );
      return;
    }
    const result = await voice.start();
    if (result === "denied") {
      Alert.alert(
        "Microphone access is off",
        "Allow the microphone for DoPlan in Settings to record voice messages.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ],
      );
    } else if (result === "failed") {
      Alert.alert("Couldn't start recording", "Please try again.");
    }
  };

  const sendVoiceMessage = async () => {
    const recording = await voice.stop();
    // Ignore accidental taps: a clip under a second is not a message.
    if (!recording || recording.durationMs < 1000) return;
    await uploadAndSendAttachment(
      recording.uri,
      `voice-${Date.now()}.m4a`,
      "audio/mp4",
    );
  };

  const openAttachmentMenu = () => {
    Alert.alert("Add attachment", undefined, [
      { text: "Photo", onPress: pickPhoto },
      { text: "File", onPress: pickFile },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const handleSend = () => {
    const content = draft.trim();
    if (!content || sendMessage.isPending || !effectiveFriendId) return;
    setDraft("");
    sendMessage.mutate(content, {
      onError: () => setDraft(content),
    });
  };

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  const handleAddSelected = () => {
    if (!conversationId || selectedFriendIds.length === 0) return;
    addParticipants.mutate(
      { conversationId, participantIds: selectedFriendIds },
      {
        onSuccess: () => setSelectedFriendIds([]),
        onError: () => Alert.alert("Couldn't add them", "Please try again."),
      },
    );
  };

  const handleRemove = (participantId: string, name: string) => {
    if (!conversationId) return;
    Alert.alert("Remove from chat?", `${name} will no longer see this conversation.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          removeParticipant.mutate(
            { conversationId, participantId },
            { onError: () => Alert.alert("Couldn't remove them", "Please try again.") },
          ),
      },
    ]);
  };

  const handleLeave = () => {
    if (!conversationId) return;
    Alert.alert(
      isGroup ? "Leave chat?" : "Delete chat?",
      isGroup
        ? "You will stop receiving messages from this chat."
        : "This deletes the conversation and its messages for both of you.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: isGroup ? "Leave" : "Delete",
          style: "destructive",
          onPress: () =>
            leaveConversation.mutate(conversationId, {
              onSuccess: () => {
                setManageOpen(false);
                router.replace("/(tabs)/friends");
              },
              onError: () => Alert.alert("Couldn't update the chat", "Please try again."),
            }),
        },
      ],
    );
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const mine = item.sender_id === currentUserId;
    const sender = mine ? "You" : memberNames.get(item.sender_id) || friendName || "Unknown";
    const senderAvatar = memberAvatars.get(item.sender_id) ?? null;
    const sentAt = new Date(item.created_at ?? "").toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          marginBottom: spacing.sm,
        }}
      >
        {!mine ? (
          <Avatar
            uri={senderAvatar}
            name={sender}
            size={28}
            style={{ marginRight: spacing.sm, marginBottom: 22 }}
          />
        ) : null}
        <View
          style={{
            alignSelf: mine ? "flex-end" : "flex-start",
            maxWidth: "80%",
            marginLeft: mine ? "auto" : 0,
          }}
        >
          {isGroup && !mine ? (
            <AppText variant="caption" tone="secondary" style={{ marginBottom: 3, marginLeft: 4 }}>
              {sender}
            </AppText>
          ) : null}
          <View
            style={{
              backgroundColor: mine ? bubbleColor : colors.surface,
              borderWidth: mine ? 0 : 1,
              borderColor: colors.line,
              paddingHorizontal: spacing.md,
              paddingVertical: 10,
              borderRadius: radius.lg,
              borderBottomRightRadius: mine ? 6 : radius.lg,
              borderBottomLeftRadius: mine ? radius.lg : 6,
            }}
          >
            <AttachmentMessage message={item} mine={mine} onBubbleColor={onBubbleColor} />
            {item.content ? (
              <AppText
                variant="callout"
                style={{ color: mine ? onBubbleColor : colors.ink }}
              >
                {item.content}
              </AppText>
            ) : null}
          </View>
          <AppText
            variant="caption"
            tone="muted"
            style={{ marginTop: 3, alignSelf: mine ? "flex-end" : "flex-start", paddingHorizontal: 4 }}
          >
            {sentAt}
            {mine ? (item.read ? " · Read" : " · Sent") : ""}
          </AppText>
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: chatCanvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={displayTitle}
        subtitle={participantLabel}
        showBack
        right={
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <IconButton
              icon={searchOpen ? "close-outline" : "search-outline"}
              label={t(searchOpen ? "chat.closeSearch" : "chat.search")}
              onPress={() => {
                setSearchOpen((open) => !open);
                setSearchQuery("");
                setSearch("");
                setSearchOffset(0);
              }}
            />
            <IconButton
              icon="settings-outline"
              label="Chat details"
              onPress={() => {
                setTitleDraft(conversation?.title ?? "");
                setManageOpen(true);
              }}
            />
          </View>
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {searchOpen ? (
          <View
            style={{
              paddingHorizontal: spacing.lg,
              paddingBottom: spacing.sm,
              maxWidth: 760,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              accessibilityLabel={t("chat.search")}
              placeholder={t("chat.search")}
              autoCorrect={false}
              placeholderTextColor={colors.inkTertiary}
              autoFocus
              returnKeyType="search"
              style={{
                minHeight: 40,
                paddingHorizontal: spacing.md,
                paddingVertical: 8,
                borderRadius: 10,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.line,
                color: colors.ink,
                fontSize: 15,
              }}
            />
          </View>
        ) : null}
        <FlatList
          ref={listRef}
          data={visibleMessages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.sm,
            paddingBottom: spacing.md,
            flexGrow: 1,
            justifyContent: "flex-end",
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListHeaderComponent={
            !search && !searchPending && messages.length >= messageLimit && messageLimit < 400 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setMessageLimit((limit) => limit + MESSAGE_PAGE_SIZE)}
                style={{ alignSelf: "center", paddingVertical: spacing.md }}
              >
                <AppText variant="caption" tone="primary">
                  Load earlier messages
                </AppText>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            searchPending || isLoading ? (
              searchOpen ? <AppText tone="secondary">{t("chat.searching")}</AppText> : null
            ) : isError && search ? (
              <Button label={t("chat.retrySearch")} onPress={() => void refetch()} />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <AppText variant="callout" tone="secondary">
                  {search
                    ? t("chat.noMatches")
                    : "No messages yet. Say hello."}
                </AppText>
              </View>
            )
          }
        />

        {search && !searchPending ? (
          <View style={{ flexDirection: "row", justifyContent: "center", gap: spacing.sm }}>
            {messages.length > MESSAGE_PAGE_SIZE ? (
              <Button
                label={t("chat.olderMatches")}
                variant="ghost"
                onPress={() => setSearchOffset((offset) => offset + MESSAGE_PAGE_SIZE)}
              />
            ) : null}
            {searchOffset > 0 ? (
              <Button
                label={t("chat.newerMatches")}
                variant="ghost"
                onPress={() => setSearchOffset((offset) => offset - MESSAGE_PAGE_SIZE)}
              />
            ) : null}
          </View>
        ) : null}

        {typingLabel ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingTop: 4 }}>
            <AppText variant="caption" tone="secondary">
              {typingLabel} is typing…
            </AppText>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            gap: spacing.sm,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.sm),
            backgroundColor: chatCanvas,
            borderTopWidth: 1,
            borderTopColor: colors.line,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
        >
          {voice.isRecording || voice.busy ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Discard voice message"
                onPress={voice.cancel}
                hitSlop={6}
                style={{
                  width: 40,
                  height: 44,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="trash-outline" size={22} color={colors.danger} />
              </Pressable>
              <View
                style={{
                  flex: 1,
                  minHeight: 44,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.sm,
                  paddingHorizontal: spacing.lg,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: colors.danger,
                  }}
                />
                <AppText variant="callout">
                  {`${Math.floor(voice.durationMs / 60000)}:${String(
                    Math.floor(voice.durationMs / 1000) % 60,
                  ).padStart(2, "0")}`}
                </AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send voice message"
                onPress={sendVoiceMessage}
                disabled={!voice.isRecording}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: bubbleColor,
                }}
              >
                <Ionicons name="arrow-up" size={22} color={onBubbleColor} />
              </Pressable>
            </>
          ) : (
            <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Attach a photo or file"
            onPress={openAttachmentMenu}
            disabled={uploadingAttachment}
            hitSlop={6}
            style={{
              width: 40,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={uploadingAttachment ? "hourglass-outline" : "attach"}
              size={22}
              color={colors.inkSecondary}
            />
          </Pressable>

          <TextInput
            value={draft}
            onChangeText={(value) => {
              setDraft(value);
              if (value.trim()) notifyTyping();
            }}
            placeholder="Message"
            placeholderTextColor={colors.inkTertiary}
            multiline
            maxLength={1000}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              paddingHorizontal: spacing.lg,
              paddingVertical: 10,
              borderRadius: 22,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.line,
              color: colors.ink,
              fontSize: 16,
            }}
          />
          {draft.trim() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            onPress={handleSend}
            disabled={!draft.trim() || sendMessage.isPending || !effectiveFriendId}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: bubbleColor,
              opacity: !draft.trim() || sendMessage.isPending ? 0.4 : 1,
            }}
          >
            <Ionicons name="arrow-up" size={22} color={onBubbleColor} />
          </Pressable>
          ) : null}
          {draft.trim() ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Record a voice message"
              onPress={startVoiceMessage}
              disabled={uploadingAttachment}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: bubbleColor,
                opacity: uploadingAttachment ? 0.4 : 1,
              }}
            >
              <Ionicons name="mic" size={22} color={onBubbleColor} />
            </Pressable>
          )}
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      <Sheet
        visible={manageOpen}
        onClose={() => setManageOpen(false)}
        title="Chat details"
        subtitle={participantLabel}
        footer={
          <Button
            label={isGroup ? "Leave chat" : "Delete chat"}
            variant="danger"
            loading={leaveConversation.isPending}
            onPress={handleLeave}
          />
        }
      >
        <Field
          label="Chat name"
          value={titleDraft}
          onChangeText={setTitleDraft}
          placeholder="e.g. Family plans"
        />
        <Button
          label="Save name"
          variant="secondary"
          loading={renameConversation.isPending}
          disabled={!conversationId || titleDraft === (conversation?.title ?? "")}
          onPress={() => {
            if (!conversationId) return;
            renameConversation.mutate(
              { conversationId, title: titleDraft },
              {
                onError: () =>
                  Alert.alert("Couldn't rename the chat", "Please try again."),
              },
            );
          }}
          style={{ marginBottom: spacing.xl }}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xl }}>
          <ChatAvatar
            path={conversation?.avatar_path}
            fallbackUri={isGroup ? null : memberAvatars.get(effectiveFriendId)}
            name={displayTitle}
            size={44}
            color={chatTheme?.bubble}
          />
          <View style={{ flex: 1, gap: spacing.sm }}>
            <Button
              label={t("chat.choosePhoto")}
              variant="secondary"
              loading={choosingPhoto}
              disabled={!conversationId || setPhoto.isPending}
              onPress={chooseChatPhoto}
            />
            {conversationId && conversation?.avatar_path ? (
              <Button
                label={t("chat.removePhoto")}
                variant="ghost"
                disabled={choosingPhoto || setPhoto.isPending}
                onPress={() => setPhoto.mutate(
                  { conversationId, avatarPath: null, previousPath: conversation.avatar_path },
                  { onError: () => Alert.alert(t("chat.photoFailed"), t("chat.tryAgain")) },
                )}
              />
            ) : null}
          </View>
        </View>
        <AppText variant="label" tone="secondary" style={{ marginBottom: spacing.sm }}>
          {t("chat.theme")}
        </AppText>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: spacing.md,
            marginBottom: spacing.xl,
          }}
        >
          {[
            { key: null, label: t("chat.themeDefault"), swatch: colors.primary, check: colors.onPrimary },
            ...CHAT_THEMES.map((theme) => ({
              key: theme.key as string | null,
              label: language === "sv" ? theme.name.sv : theme.name.en,
              swatch: (isDark ? theme.dark : theme.light).bubble,
              check: (isDark ? theme.dark : theme.light).onBubble,
            })),
          ].map((option) => {
            const selected = (conversation?.theme ?? null) === option.key;
            return (
              <Pressable
                key={option.key ?? "default"}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected }}
                disabled={!conversationId || setTheme.isPending}
                onPress={() => {
                  if (!conversationId || selected) return;
                  setTheme.mutate(
                    { conversationId, theme: option.key },
                    { onError: () => Alert.alert(t("chat.themeFailed")) },
                  );
                }}
                style={{ alignItems: "center", width: 64, gap: 4 }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: option.swatch,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: selected ? 3 : 1,
                    borderColor: selected ? colors.ink : colors.line,
                  }}
                >
                  {selected ? <Ionicons name="checkmark" size={22} color={option.check} /> : null}
                </View>
                <AppText variant="caption" tone={selected ? "default" : "secondary"} numberOfLines={1}>
                  {option.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          Members
        </AppText>
        <View style={{ marginBottom: spacing.xl }}>
          {conversation?.members.map((member) => (
            <View
              key={member.user_id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
            >
              <Avatar name={member.display_name} size={38} />
              <View style={{ flex: 1 }}>
                <AppText variant="callout">
                  {member.display_name}
                  {member.user_id === currentUserId ? " (you)" : ""}
                </AppText>
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {member.username ? `@${member.username}` : "DoPlan member"}
                </AppText>
              </View>
              {member.user_id !== currentUserId && isGroup ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${member.display_name}`}
                  onPress={() => handleRemove(member.user_id, member.display_name)}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          Add someone
        </AppText>
        {availableFriends.length === 0 ? (
          <AppText variant="footnote" tone="secondary">
            All your friends are already in this chat.
          </AppText>
        ) : (
          <>
            {availableFriends.map((friend) => {
              const selected = selectedFriendIds.includes(friend.user_id);
              return (
                <Pressable
                  key={friend.user_id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleFriend(friend.user_id)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    paddingVertical: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.line,
                  }}
                >
                  <Avatar uri={friend.avatar_url} name={friend.display_name} size={36} />
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {friend.display_name}
                  </AppText>
                  <Ionicons
                    name={selected ? "checkmark-circle" : "ellipse-outline"}
                    size={22}
                    color={selected ? colors.primary : colors.inkTertiary}
                  />
                </Pressable>
              );
            })}
            <Button
              label={`Add ${selectedFriendIds.length || ""}`.trim()}
              variant="secondary"
              disabled={selectedFriendIds.length === 0}
              loading={addParticipants.isPending}
              onPress={handleAddSelected}
              style={{ marginTop: spacing.md }}
            />
          </>
        )}
      </Sheet>
    </View>
  );
}
