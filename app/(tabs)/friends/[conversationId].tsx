import { alertFailed } from "@/lib/alertNotSaved";
import { PageTip } from "@/components/PageTip";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useDraft, useHasDraft } from "@/hooks/useDraft";
import { useEnsurePro } from "@/hooks/useEnsurePro";
import { useTheme } from "@/hooks/useTheme";
import {
  useAddConversationParticipants,
  useConversation,
  useConversations,
  useLeaveConversation,
  useRemoveConversationParticipant,
  useSetConversationAdmin,
  useRenameConversation,
  useSetConversationPhoto,
  useSetConversationTheme,
} from "@/hooks/queries/useConversations";
import { CHAT_THEMES, resolveChatTheme } from "@/constants/ChatThemes";
import { useFriends } from "@/hooks/queries/useFriendships";
import {
  MESSAGE_PAGE_SIZE,
  messageQueryKeyBase,
  useDeleteMessage,
  useMarkMessagesRead,
  useMessageMatches,
  useMessages,
  usePinnedMessages,
  useQuotedMessages,
  useSetMessagePinned,
  useSendMessage,
  useSetMessageReaction,
} from "@/hooks/queries/useMessages";
import { DEPARTURE_TEXT, placeDepartures, readDepartures, type Departure } from "@/lib/chat/departures";
import { moreGroupsNeedPro, splitChats } from "@/lib/chat/mainChat";
import { splitMatches } from "@/lib/chat/searchHighlight";
import { linksIn } from "@/lib/links";
import { openLink } from "@/lib/openLink";
import { useTypingIndicator } from "@/hooks/useTypingIndicator";
import { CareRequestCard } from "@/components/chat/CareRequestCard";
import { CareRequestSheet } from "@/components/chat/CareRequestSheet";
import { PollCard } from "@/components/chat/PollCard";
import { PollSheet } from "@/components/chat/PollSheet";
import { SharedListCard } from "@/components/lists/SharedListCard";
import { SharedListForm } from "@/components/lists/SharedListForm";
import { SharedListSheet } from "@/components/lists/SharedListSheet";
import { ChildCalendarSheets, type AddedEvent } from "@/components/calendar/ChildCalendarSheets";
import { useHousehold } from "@/hooks/useHousehold";
import { useCareRequests } from "@/hooks/queries/useCareRequests";
import { usePolls } from "@/hooks/queries/usePolls";
import { useSharedLists } from "@/hooks/queries/useSharedLists";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { GroupPaymentCard } from "@/components/payments/GroupPaymentCard";
import { PaymentCard } from "@/components/payments/PaymentCard";
import { ExpenseSheet } from "@/components/payments/ExpenseSheet";
import { PaymentStatusSheet } from "@/components/payments/PaymentStatusSheet";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled, useMyPayments, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { getPaymentChildren } from "@/lib/settleUp";
import { AttachmentPanel, type AttachmentChoice } from "@/components/chat/AttachmentPanel";
import { ComposerBar } from "@/components/chat/ComposerBar";
import { PendingMediaStrip } from "@/components/chat/PendingMediaStrip";
import { PhotoPanel } from "@/components/chat/PhotoPanel";
import { PhotoEditor } from "@/components/chat/PhotoEditor";
import { usePinnedChats, useSetChatPinned } from "@/hooks/queries/usePinnedChats";
import { PinnedMessages } from "@/components/chat/PinnedMessages";
import { EmojiPanel } from "@/components/chat/EmojiPanel";
import { AttachmentMessage } from "@/components/chat/AttachmentMessage";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { ReportSheet, type ReportTarget } from "@/components/chat/ReportSheet";
import { useBlockUser } from "@/hooks/queries/useModeration";
import { QuotedMessage } from "@/components/chat/QuotedMessage";
import {
  REACTION_EMOJIS,
  reactionForUser,
  summarizeReactions,
} from "@/lib/chat/reactions";
import { firstOfDays } from "@/lib/chat/days";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import { insertAt, THUMB, type TextSelection } from "@/lib/chat/composer";
import { NO_EDITS } from "@/lib/chat/photoEdits";
import {
  isPhoto,
  photoNumbers,
  togglePhoto,
  type PendingMedia,
} from "@/lib/chat/pendingMedia";
import * as DocumentPicker from "expo-document-picker";
import { findPaymentProof } from "@/lib/paymentProof";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { preparePhoto, withoutPlace } from "@/lib/preparePhoto";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { getLocale, useLanguage } from "@/lib/i18n";
import { askAboutWaitingRow, useWaitingRows } from "@/hooks/queries/useOutbox";
import { isOffline } from "@/lib/network";
import { saveImage } from "@/lib/saveImage";
import { supabase } from "@/lib/supabase";
import type { Message } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Clipboard,
  FlatList,
  Keyboard,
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
  LinkedText,
  Avatar,
  Button,
  Field,
  IconButton,
  ScreenHeader,
  Sheet,
  formatDateRange,
  showToast,
} from "../../../components/ui";

const NO_MESSAGES: Message[] = [];
const NO_DEPARTURES: Departure[] = [];

/** How far above the newest message the button down to it shows up. */
const FAR_UP = 300;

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
  const ensurePro = useEnsurePro();
  const removeParticipant = useRemoveConversationParticipant(currentUserId);
  const leaveConversation = useLeaveConversation(currentUserId);
  const setAdmin = useSetConversationAdmin(currentUserId);
  const renameConversation = useRenameConversation(currentUserId);
  const setTheme = useSetConversationTheme(currentUserId);
  const setPhoto = useSetConversationPhoto(currentUserId);
  const blockUser = useBlockUser(currentUserId);

  const effectiveFriendId =
    conversation?.participant_ids.find((id) => id !== currentUserId) ?? friendId ?? "";
  const otherName =
    conversation?.members.find((member) => member.user_id !== currentUserId)?.display_name ??
    friendName;
  const displayTitle = conversation?.title || title || otherName || t("chat.title");
  // The chat's theme (DOP-137); `null` keeps the app's own colours.
  const chatTheme = resolveChatTheme(conversation?.theme, isDark);
  const chatCanvas = chatTheme?.background ?? colors.canvas;
  const bubbleColor = chatTheme?.bubble ?? colors.primary;
  const onBubbleColor = chatTheme?.onBubble ?? colors.onPrimary;
  const participantCount = conversation?.participant_ids.length ?? 0;
  const isGroup = participantCount > 2;
  // Everyone else has left: the history stays, but nobody would read a reply.
  const isAlone = participantCount === 1;
  // Null until the database can record who leaves (chat_leave.sql).
  const knownDepartures = useMemo(
    () => readDepartures(conversation?.departures),
    [conversation?.departures],
  );
  const departures = knownDepartures ?? NO_DEPARTURES;
  // Whoever started the chat is its admin and can hand that on (DOP-183).
  const adminIds = conversation?.admin_ids ?? [];
  const amAdmin = !!currentUserId && adminIds.includes(currentUserId);
  const { data: chats = [] } = useConversations(currentUserId);
  // The one chat that is always there between two people. It keeps its place:
  // no name and nobody added, or it would turn into something else.
  const isMain =
    !!conversation &&
    splitChats(
      [
        ...chats
          .filter((chat) => chat.conversation_id !== conversation.id)
          .map((chat) => ({ ...chat, id: chat.conversation_id })),
        conversation,
      ],
      currentUserId ?? "",
    ).main.some((chat) => chat.id === conversation.id);
  const participantLabel = isMain
    ? t("chat.main")
    : participantCount === 2 && conversation?.title && otherName
      ? t("chat.withPerson", { name: otherName })
      : participantCount > 0
      ? participantCount === 1
        ? t("chat.oneMember")
        : t("chat.members", { count: `${participantCount}` })
      : t("chat.conversation");
  const memberNames = useMemo(
    () =>
      new Map([
        ...departures.map((item) => [item.user_id, item.name ?? ""] as const),
        ...(conversation?.members ?? []).map(
          (member) => [member.user_id, member.display_name] as const,
        ),
      ]),
    [conversation?.members, departures],
  );
  const memberAvatars = useMemo(
    () =>
      new Map(
        conversation?.members.map((member) => [member.user_id, member.avatar_url]) ?? [],
      ),
    [conversation?.members],
  );
  const availableFriends = useMemo(
    () =>
      friends.filter(
        (friend) =>
          !conversation?.participant_ids.includes(friend.user_id) &&
          // Whoever chose to leave cannot be put back.
          !departures.some((item) => item.user_id === friend.user_id && item.kind === "left"),
      ),
    [conversation?.participant_ids, departures, friends],
  );

  const [messageLimit, setMessageLimit] = useState(MESSAGE_PAGE_SIZE);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [search, setSearch] = useState("");
  // The hit being shown; null means the newest one. Kept by id so a new
  // matching message does not pull the chat away from it.
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const searchPending = searchQuery.trim() !== search;
  const chatReady = !conversationId || !!conversation;
  const { data: loadedMessages = NO_MESSAGES, isLoading } = useMessages(
    currentUserId,
    effectiveFriendId,
    conversationId,
    messageLimit,
    "",
    0,
    conversation?.cleared_at ?? null,
    chatReady,
  );
  // Written without internet: last in the chat until they have been sent.
  const waitingRows = useWaitingRows("messages");
  const waitingMessages = useMemo(
    () =>
      waitingRows.filter(
        ({ row }) =>
          (conversationId
            ? row.conversation_id === conversationId
            : !row.conversation_id && row.receiver_id === effectiveFriendId) &&
          !loadedMessages.some((message) => message.id === row.id),
      ),
    [conversationId, effectiveFriendId, loadedMessages, waitingRows],
  );
  const messages = useMemo(
    () =>
      waitingMessages.length === 0
        ? loadedMessages
        : [
            ...loadedMessages,
            ...waitingMessages.map(
              ({ row, item }) =>
                ({ reactions: {}, reply_to_id: null, ...row, created_at: item.createdAt }) as unknown as Message,
            ),
          ],
    [loadedMessages, waitingMessages],
  );
  const placedDepartures = useMemo(
    () => placeDepartures(messages, departures, loadedMessages.length >= messageLimit),
    [departures, loadedMessages.length, messageLimit, messages],
  );
  const days = useMemo(() => firstOfDays(messages), [messages]);
  const waitingItem = (id: string) => waitingMessages.find(({ row }) => row.id === id)?.item;
  // Search keeps the whole chat on screen and highlights the hits in place.
  const {
    data: matches = [],
    isFetching: matchesLoading,
    isError: matchesError,
    refetch: refetchMatches,
  } = useMessageMatches(
    currentUserId,
    effectiveFriendId,
    conversationId,
    search,
    conversation?.cleared_at ?? null,
    chatReady,
  );
  const matchIds = useMemo(
    () => new Set(search ? matches.map((match) => match.id) : []),
    [matches, search],
  );
  const selectedIndex = matches.findIndex((match) => match.id === selectedMatchId);
  const matchIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const currentMatch = search && !searchPending ? matches[matchIndex] : undefined;
  const sendMessage = useSendMessage(
    currentUserId,
    effectiveFriendId,
    conversationId,
    !isGroup,
  );
  const setMessageReaction = useSetMessageReaction(
    currentUserId,
    effectiveFriendId,
    conversationId,
  );
  const deleteMessage = useDeleteMessage(
    currentUserId,
    effectiveFriendId,
    conversationId,
  );
  const setPinned = useSetMessagePinned(currentUserId, effectiveFriendId, conversationId);
  const { data: pinnedMessages = NO_MESSAGES } = usePinnedMessages(
    currentUserId,
    effectiveFriendId,
    conversationId,
    conversation?.cleared_at ?? null,
    !!conversation,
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

  // A payment request is a message that shows how the payment is going.
  const { data: myPayments = [] } = useMyPayments(currentUserId);
  const { data: myChildren = [] } = useChildren(currentUserId);
  const [requestOpen, setRequestOpen] = useState(false);
  /** The request whose payers are shown, by its message. */
  const [shownRequest, setShownRequest] = useState<{ message: Message; open: boolean } | null>(null);
  const paymentsIn = (message: Message) =>
    message.payment_id
      ? myPayments.filter((row) => (row.request_id ?? row.id) === message.payment_id)
      : [];
  const describePayment = (payment: ExpenseSettlement) => {
    const about = myChildren.filter((child) => getPaymentChildren(payment).includes(child.id));
    return {
      currency: payment.currency ?? about[0]?.currency ?? DEFAULT_CURRENCY,
      childName: about.map(({ name }) => name.trim()).join(", "),
    };
  };
  // So is a question about who can have the children.
  const { data: careRequests = [] } = useCareRequests(
    conversationId,
    messages.some((message) => message.care_request_id),
  );
  const [careOpen, setCareOpen] = useState(false);
  const { data: polls = [] } = usePolls(
    conversationId,
    messages.some((message) => message.poll_id),
  );
  const [pollOpen, setPollOpen] = useState(false);
  const { data: sharedLists } = useSharedLists(currentUserId);
  const [listFormOpen, setListFormOpen] = useState(false);
  const [openedList, setOpenedList] = useState<{ id: string; visible: boolean } | null>(null);
  const shownList = sharedLists?.find(({ id }) => id === openedList?.id);
  // A new key for each time, so that the form always starts empty.
  const [eventForm, setEventForm] = useState(0);
  const kidOf = useKidChildIds();
  const { hasCustody, custodyOf } = useHousehold();
  const careChildren = !hasCustody ? [] : myChildren.filter((child) => !kidOf.includes(child.id) && custodyOf(child.id));
  const payerName = (id: string) => (memberNames.get(id) || t("chat.unknown")).trim();
  const typing = useKeyboardState((state) => state.isVisible);
  // What has taken the place of the keyboard.
  const [panel, setPanel] = useState<"more" | "emoji" | "photos" | null>(null);

  const draft = useDraft();
  const hasDraft = useHasDraft(draft);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  // Photos/files chosen but not yet sent (DOP-156): they wait in the composer
  // like Messenger, so picking an image never sends it by itself.
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([]);
  // The place in `pendingMedia` of the picture being written on.
  const [editingPhoto, setEditingPhoto] = useState<number | null>(null);
  // Copies being made of the phone's own pictures, from the moment they are picked.
  const copiesRef = useRef(new Map<string, Promise<string | null>>());
  const [choosingPhoto, setChoosingPhoto] = useState(false);
  const voice = useVoiceRecorder();
  const [manageOpen, setManageOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [pendingJumpId, setPendingJumpId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const jumpInProgressRef = useRef(false);
  // Follow new messages only while the reader is at the bottom. Rows rendered
  // while scrolling also change the content size, and must not throw someone
  // reading older messages back to the end (DOP-155).
  const stickToBottomRef = useRef(true);
  const draggedRef = useRef(false);
  const [isFarUp, setIsFarUp] = useState(false);
  const composerRef = useRef<TextInput>(null);
  const selectionRef = useRef<TextSelection | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  const messagesById = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages],
  );
  const olderQuotedIds = useMemo(
    () =>
      [...new Set(messages.map((message) => message.reply_to_id))]
        .filter((id): id is string => !!id && !messagesById.has(id))
        .sort(),
    [messages, messagesById],
  );
  const { data: olderQuoted = NO_MESSAGES } = useQuotedMessages(
    currentUserId,
    effectiveFriendId,
    conversationId,
    olderQuotedIds,
    conversation?.cleared_at ?? null,
    !!conversation,
  );

  const senderLabel = (message: Message) =>
    message.sender_id === currentUserId
      ? t("chat.you")
      : memberNames.get(message.sender_id) || friendName || t("chat.unknown");

  const isDeletedAccount = (id: string) =>
    departures.some((item) => item.user_id === id && item.kind === "deleted");

  const departureText = (item: Departure) =>
    t(DEPARTURE_TEXT[item.kind], { name: item.name || t("chat.unknown") });

  const messagePreview = (message: Message) => {
    if (message.deleted_at) return t("chat.deletedPreview");
    const content = message.content.trim();
    if (content) return content;

    const type = message.attachment_type ?? "";
    if (type.startsWith("audio/")) return t("chat.voiceMessage");
    if (type.startsWith("image/")) return t("chat.photo");
    return message.attachment_name || t("chat.attachmentPreview");
  };

  const toggleReaction = (message: Message, emoji: string) => {
    const active = reactionForUser(message.reactions, currentUserId) === emoji;
    setMessageReaction.mutate(
      { messageId: message.id, emoji: active ? null : emoji },
      { onError: () => alertFailed(t("chat.reactionFailed")) },
    );
    setActionMessage(null);
  };

  // Block someone from this chat. A two-person chat is deleted by the block, so
  // leave the screen; in a group the chat stays and their messages disappear.
  const confirmBlock = (userId: string, name: string) => {
    Alert.alert(t("block.confirmTitle", { name }), t("block.confirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("block.confirm"),
        style: "destructive",
        onPress: () =>
          blockUser.mutate(userId, {
            onSuccess: () => {
              setActionMessage(null);
              setManageOpen(false);
              if (!isGroup) router.replace("/(tabs)/friends");
            },
            onError: () => alertFailed(t("block.failed", { name })),
          }),
      },
    ]);
  };

  const openReport = (target: ReportTarget) => {
    setActionMessage(null);
    setManageOpen(false);
    setReportTarget(target);
  };

  // A report does not stop the messages, so offer to block right after it.
  const handleReported = (target: ReportTarget) => {
    setReportTarget(null);
    Alert.alert(t("report.sentTitle"), t("report.sentBody"), [
      { text: t("block.notNow"), style: "cancel" },
      {
        text: t("block.action", { name: target.name }),
        style: "destructive",
        onPress: () => confirmBlock(target.userId, target.name),
      },
    ]);
  };

  const showPersonActions = (userId: string, name: string) => {
    Alert.alert(name, undefined, [
      ...(amAdmin && conversationId
        ? [
            {
              text: t(adminIds.includes(userId) ? "chat.removeAdmin" : "chat.makeAdmin"),
              onPress: () => toggleAdmin(userId),
            },
          ]
        : []),
      { text: t("report.action"), onPress: () => openReport({ userId, name }) },
      {
        text: t("block.action", { name }),
        style: "destructive",
        onPress: () => confirmBlock(userId, name),
      },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  };

  const { data: pinnedChats } = usePinnedChats(currentUserId);
  const setChatPinned = useSetChatPinned(currentUserId);
  const chatPinned = !!conversationId && !!pinnedChats?.includes(conversationId);

  const togglePinned = (message: Message, pinned: boolean) => {
    setActionMessage(null);
    setPinned.mutate(
      { messageId: message.id, pinned },
      {
        onError: (error) =>
          alertFailed(t("chat.pinFailed"), isNotInstalled(error) ? t("changes.notReady") : undefined),
      },
    );
  };

  const savePhoto = async ({ attachment_url, attachment_type }: Message) => {
    setActionMessage(null);
    if (!attachment_url) return;
    const { data, error } = await supabase.storage
      .from("chat-attachments")
      .createSignedUrl(attachment_url, 60);
    if (error || !data?.signedUrl) {
      Alert.alert(t("chat.photoSaveFailed"), t("common.tryAgain"));
      return;
    }
    if (await saveImage(data.signedUrl, attachment_type)) showToast(t("chat.photoSaved"));
  };

  const handleDeleteMessage = (message: Message) => {
    // Known only once the database keeps a trace (chat_pins_deleted.sql).
    const leavesTrace = message.deleted_at !== undefined;
    Alert.alert(
      t("chat.deleteMessage"),
      t(leavesTrace ? "chat.deleteTraceConfirm" : "chat.deleteConfirm"),
      [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("chat.deleteMessage"),
        style: "destructive",
        onPress: () => {
          setActionMessage(null);
          deleteMessage.mutate(message, {
            onError: () => alertFailed(t("chat.deleteFailed")),
          });
          if (replyingTo?.id === message.id) setReplyingTo(null);
        },
      },
      ],
    );
  };

  // Find out how many messages arrived after the hit, grow the history window
  // to include it, then scroll to it in context (DOP-155).
  const jumpToMessage = async (message: Pick<Message, "id" | "created_at">) => {
    if (!currentUserId) return;
    try {
      let newerQuery = supabase
        .from("messages")
        .select("id", { count: "exact", head: true });

      if (conversationId) {
        newerQuery = newerQuery.eq("conversation_id", conversationId);
      } else if (effectiveFriendId) {
        newerQuery = newerQuery.or(
          `and(sender_id.eq.${currentUserId},receiver_id.eq.${effectiveFriendId}),and(sender_id.eq.${effectiveFriendId},receiver_id.eq.${currentUserId})`,
        );
      } else {
        return;
      }

      if (message.created_at) {
        newerQuery = newerQuery.gt("created_at", message.created_at);
      }

      const { count } = await newerQuery;
      const needed = Math.max(
        messageLimit,
        Math.min(600, (count ?? 0) + MESSAGE_PAGE_SIZE),
      );

      jumpInProgressRef.current = true;
      stickToBottomRef.current = false;
      setPendingJumpId(message.id);
      setMessageLimit(needed);
    } catch {
      jumpInProgressRef.current = false;
      Alert.alert(t("chat.jumpFailed"));
    }
  };

  useEffect(() => {
    if (!pendingJumpId) return;
    const target = messages.find((message) => message.id === pendingJumpId);
    if (!target) {
      const timeout = setTimeout(() => {
        setPendingJumpId(null);
        jumpInProgressRef.current = false;
        Alert.alert(t("chat.jumpFailed"));
      }, 5000);
      return () => clearTimeout(timeout);
    }

    const timer = setTimeout(() => {
      listRef.current?.scrollToItem({
        item: target,
        animated: true,
        viewPosition: 0.4,
      });
      setHighlightedId(target.id);
      setPendingJumpId(null);
      // The first scroll lands on estimated row heights; once the rows around
      // the hit are drawn, land on it again so it sits mid-screen.
      setTimeout(() => {
        listRef.current?.scrollToItem({
          item: target,
          animated: true,
          viewPosition: 0.4,
        });
      }, 450);
      setTimeout(() => {
        jumpInProgressRef.current = false;
      }, 1000);
      setTimeout(() => setHighlightedId(null), 3200);
    }, 150);

    return () => clearTimeout(timer);
  }, [messages, pendingJumpId, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSelectedMatchId(null);
      setSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Bring the current hit into view whenever it changes.
  const currentMatchId = currentMatch?.id;
  useEffect(() => {
    if (!currentMatchId) return;
    const match = matches.find((item) => item.id === currentMatchId);
    if (match) void jumpToMessage(match);
    // jumpToMessage is recreated every render; only a new hit should scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMatchId]);

  useEffect(() => {
    // A chat opened from a push has a conversationId but no friendId until
    // the conversation query lands; live updates must not wait for that
    // round-trip (DOP-157).
    if (!currentUserId || (!conversationId && !effectiveFriendId)) return;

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
    const refreshLists = (changed: Message) => {
      const wasPinned = queryClient
        .getQueriesData<Message[]>({
          queryKey,
          predicate: (query) => query.queryKey[queryKey.length] === "pinned",
        })
        .some(([, pinned]) => pinned?.some((message) => message.id === changed.id));
      if (changed.deleted_at || wasPinned !== !!changed.pinned_at) refreshSearch();
    };
    const refreshPayments = () => {
      void queryClient.invalidateQueries({ queryKey: ["expenseSettlements"] });
    };
    const refreshPollOrList = (message: Message) => {
      if (message.poll_id) {
        void queryClient.invalidateQueries({ queryKey: ["polls", conversationId] });
      }
      if (message.list_id) void queryClient.invalidateQueries({ queryKey: ["sharedLists"] });
    };
    const refreshCare = () => {
      void queryClient.invalidateQueries({ queryKey: ["careRequests", conversationId] });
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
          if (newMsg.payment_id) refreshPayments();
          if (newMsg.care_request_id) refreshCare();
          refreshPollOrList(newMsg);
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
          const changed = payload.new as Message;
          if (changed.payment_id) refreshPayments();
          if (changed.care_request_id) refreshCare();
          refreshPollOrList(changed);
          // Pinned, unpinned or deleted; being read changes none of the lists.
          refreshLists(changed);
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
    content = "",
  ) => {
    if (!conversationId) {
      Alert.alert(t("chat.attachmentsNeedChat"), t("chat.attachmentsNeedChatBody"));
      return false;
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
        content,
        attachment: { path, type: contentType, name },
      });
      return true;
    } catch {
      alertFailed(t("chat.attachmentFailed"), t("chat.tryAgain"));
      return false;
    } finally {
      setUploadingAttachment(false);
    }
  };

  // Stage for review: nothing leaves the device until Send (DOP-156).
  const stagePhotos = (assets: ImagePicker.ImagePickerAsset[]) =>
    setPendingMedia((current) => [
      ...current,
      ...assets
        .filter(({ assetId }) => !assetId || !current.some((item) => item.assetId === assetId))
        .map((asset) => ({
          assetId: asset.assetId ?? undefined,
          uri: asset.uri,
          name: asset.fileName || `photo-${Date.now()}.jpg`,
          type: asset.mimeType || "image/jpeg",
        })),
    ]);

  /** The file to send. A picture from the grid is first copied and made smaller. */
  const fileOf = async (item: PendingMedia): Promise<string | null> => {
    const id = item.assetId;
    if (!id || item.original !== item.uri) return item.uri;
    const uri = await copyOf(id);
    // Try again next time, perhaps with internet.
    if (!uri) copiesRef.current.delete(id);
    return uri;
  };

  const copyOf = (id: string) => {
    const made = copiesRef.current.get(id) ?? preparePhoto(id);
    copiesRef.current.set(id, made);
    return made;
  };

  const photoUnreadable = () => Alert.alert(t("chat.photoUnreadable"), t("common.tryAgain"));

  const openEditor = async (index: number) => {
    const item = pendingMedia[index];
    if (!item) return;
    const photo = item.photo ?? (await fileOf(item));
    if (!photo) {
      setEditingPhoto(null);
      photoUnreadable();
      return;
    }
    Keyboard.dismiss();
    setPendingMedia((current) =>
      current.map((media) => (media === item ? { ...media, photo } : media)),
    );
    setEditingPhoto(index);
  };

  const openPhotos = async () => {
    if (panel === "photos") {
      setPanel(null);
      return;
    }
    let access = await MediaLibrary.getPermissionsAsync(false, ["photo"]);
    if (!access.granted && access.canAskAgain) {
      access = await MediaLibrary.requestPermissionsAsync(false, ["photo"]);
    }
    if (access.granted) {
      Keyboard.dismiss();
      setPanel("photos");
    } else {
      // The phone's own picker only hands over what is picked in it.
      await pickPhoto();
    }
  };

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsMultipleSelection: true,
    });
    if (result.canceled || result.assets.length === 0) return;

    try {
      const copies = await Promise.all(result.assets.map(withoutPlace));
      stagePhotos(
        copies.map((copy) => ({
          ...copy,
          fileName: copy.fileName?.replace(/\.[^.]*$/, ".jpg"),
        })),
      );
    } catch {
      Alert.alert(t("upload.unreadable"), t("common.tryAgain"));
    }
  };

  const takePhoto = async () => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert(t("chat.cameraOffTitle"), t("chat.cameraOffBody"), [
        { text: t("chat.notNow"), style: "cancel" },
        { text: t("chat.openSettings"), onPress: () => Linking.openSettings() },
      ]);
      return;
    }
    try {
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
      if (!result.canceled) stagePhotos(result.assets);
    } catch {
      Alert.alert(t("chat.cameraFailed"), t("common.tryAgain"));
    }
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
      alertFailed(t("chat.photoFailed"), t("chat.tryAgain"));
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
    setPendingMedia((current) => [
      ...current,
      {
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || "application/octet-stream",
      },
    ]);
  };

  const startVoiceMessage = async () => {
    if (!conversationId) {
      Alert.alert(t("chat.voiceNeedsChat"), t("chat.voiceNeedsChatBody"));
      return;
    }
    // A recording cannot wait on the phone, so do not let anyone make one in vain.
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("offline.needsInternetBody"));
      return;
    }
    const result = await voice.start();
    if (result === "denied") {
      Alert.alert(t("chat.micOffTitle"), t("chat.micOffBody"), [
        { text: t("chat.notNow"), style: "cancel" },
        { text: t("chat.openSettings"), onPress: () => Linking.openSettings() },
      ]);
    } else if (result === "failed") {
      Alert.alert(t("chat.recordFailed"), t("common.tryAgain"));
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

  const togglePanel = (next: "more" | "emoji") => {
    // The smiley goes back to the keyboard it replaced.
    if (panel === "emoji" && next === "emoji") {
      composerRef.current?.focus();
      return;
    }
    Keyboard.dismiss();
    setPanel(panel === next ? null : next);
  };

  const addEmoji = (emoji: string) => {
    const { text, cursor } = insertAt(draft.get(), emoji, selectionRef.current);
    if (text.length > 1000) return;
    selectionRef.current = { start: cursor, end: cursor };
    draft.set(text);
    notifyTyping();
  };

  const choose = (action: () => void) => () => {
    setPanel(null);
    action();
  };

  const attachmentChoices: AttachmentChoice[] = [
    // In the row beside the text, until the text needs the room.
    ...(hasDraft || pendingMedia.length > 0
      ? [
          { label: t("chat.camera"), icon: "camera" as const, color: "#7A5FC7", onPress: choose(takePhoto) },
          { label: t("common.photo"), icon: "image" as const, color: "#3F7FD9", onPress: () => void openPhotos() },
        ]
      : []),
    { label: t("common.file"), icon: "document-text", color: "#D9812F", onPress: choose(pickFile) },
    ...(conversationId && participantCount > 1
      ? [
          {
            label: t("payments.request"),
            icon: "cash" as const,
            color: "#2F9468",
            onPress: choose(() => setRequestOpen(true)),
          },
        ]
      : []),
    ...(conversationId && participantCount > 1 && careChildren.length > 0
      ? [
          {
            label: t("care.title"),
            icon: "calendar" as const,
            color: "#C2577A",
            onPress: choose(() => setCareOpen(true)),
          },
        ]
      : []),
    ...(conversationId && participantCount > 1 && myChildren.length > 0
      ? [
          {
            label: t("calendar.event"),
            icon: "add-circle" as const,
            color: "#3F7FD9",
            onPress: choose(() => setEventForm((key) => key + 1)),
          },
        ]
      : []),
    ...(conversationId && participantCount > 1
      ? [
          {
            label: t("poll.title"),
            icon: "stats-chart" as const,
            color: "#7A5FC7",
            onPress: choose(() => setPollOpen(true)),
          },
          {
            label: t("list.shared"),
            icon: "checkbox" as const,
            color: "#2A8C93",
            onPress: choose(() => setListFormOpen(true)),
          },
        ]
      : []),
  ];

  /** The event is in the calendar of those who share the child; this tells the chat. */
  const tellAboutEvent = (event: AddedEvent) => {
    stickToBottomRef.current = true;
    sendMessage.mutate({
      content: [
        `📅 ${event.name}`,
        [event.childNames, formatDateRange(event.range), event.times, event.repeat]
          .filter(Boolean)
          .join(" · "),
        event.location,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 1000),
    });
  };

  const sendContent = (content: string, media: PendingMedia[] = pendingMedia) => {
    if (sendMessage.isPending || uploadingAttachment || !effectiveFriendId || isAlone) {
      return;
    }
    if (!content && media.length === 0) return;
    if (media.length > 0 && !conversationId) {
      Alert.alert(t("chat.attachmentsNeedChat"), t("chat.attachmentsNeedChatBody"));
      return;
    }

    if (isOffline() && (media.length > 0 || (conversationId && !conversation))) {
      Alert.alert(t("offline.needsInternet"), t("offline.needsInternetBody"));
      return;
    }

    const replyTarget = replyingTo;
    stickToBottomRef.current = true;
    draft.set("");
    setReplyingTo(null);
    setPendingMedia([]);
    if (media.length > 0) setPanel(null);

    if (media.length === 0) {
      sendMessage.mutate(
        { content, replyToId: replyTarget?.id ?? null },
        {
          onError: () => {
            draft.set(content);
            if (replyTarget) setReplyingTo(replyTarget);
          },
        },
      );
      return;
    }

    // The caption rides on the first attachment; the rest follow as their own
    // messages (DOP-156).
    void (async () => {
      for (let index = 0; index < media.length; index++) {
        const item = media[index];
        setUploadingAttachment(true);
        const uri = await fileOf(item);
        if (!uri) {
          setUploadingAttachment(false);
          photoUnreadable();
        }
        const sent =
          !!uri &&
          (await uploadAndSendAttachment(uri, item.name, item.type, index === 0 ? content : ""));
        if (!sent) {
          // The text went with the first one.
          if (index === 0) draft.set(content);
          setPendingMedia(media.slice(index));
          return;
        }
      }
    })();
  };

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  const handleAddSelected = () => {
    if (!conversationId || selectedFriendIds.length === 0) return;
    // One more in a chat between two makes it a group.
    if (
      !isGroup &&
      participantCount + selectedFriendIds.length > 2 &&
      moreGroupsNeedPro(chats, currentUserId ?? "") &&
      !ensurePro("groups")
    ) {
      return;
    }
    addParticipants.mutate(
      { conversationId, participantIds: selectedFriendIds },
      {
        onSuccess: () => setSelectedFriendIds([]),
        onError: () => alertFailed(t("chat.addFailed")),
      },
    );
  };

  const handleRemove = (participantId: string, name: string) => {
    if (!conversationId) return;
    Alert.alert(t("chat.removeTitle"), t("chat.removeBody", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.remove"),
        style: "destructive",
        onPress: () =>
          removeParticipant.mutate(
            { conversationId, participantId },
            { onError: () => alertFailed(t("chat.removeFailed")) },
          ),
      },
    ]);
  };

  const leaveScreen = () => {
    setManageOpen(false);
    router.replace("/(tabs)/friends");
  };

  const openMedia = () => {
    setManageOpen(false);
    router.push({
      pathname: "/(tabs)/friends/media",
      params: {
        ...(conversationId ? { conversationId } : {}),
        friendId: effectiveFriendId,
        title: displayTitle,
      },
    });
  };

  // Leaving never deletes the chat for the others (DOP-183); they see that you left.
  const handleLeave = () => {
    if (!conversationId) return;
    const body = isAlone
      ? "chat.leaveLastBody"
      : knownDepartures
        ? "chat.leaveForGoodBody"
        : isGroup
          ? "chat.leaveBody"
          : "chat.hideBody";
    Alert.alert(t("chat.leaveTitle"), t(body), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("chat.leave"),
        style: "destructive",
        onPress: () =>
          leaveConversation.mutate(conversationId, {
            onSuccess: leaveScreen,
            onError: () => alertFailed(t("chat.updateFailed")),
          }),
      },
    ]);
  };

  const toggleAdmin = (memberId: string) => {
    if (!conversationId) return;
    setAdmin.mutate(
      { conversationId, memberId, isAdmin: !adminIds.includes(memberId) },
      { onError: () => alertFailed(t("chat.adminFailed")) },
    );
  };

  const followNewest = () => {
    if (jumpInProgressRef.current || pendingJumpId || !stickToBottomRef.current) return;
    listRef.current?.scrollToEnd({ animated: false });
  };

  const goToNewest = () => {
    // The list follows the newest message again, and is not held by an earlier drag.
    draggedRef.current = false;
    jumpInProgressRef.current = false;
    stickToBottomRef.current = true;
    listRef.current?.scrollToEnd({ animated: true });
  };

  const renderDepartures = (items: Departure[] | undefined) =>
    items?.map((item) => (
      <AppText
        key={`${item.user_id}-${item.at}`}
        variant="caption"
        tone="secondary"
        align="center"
        style={{ paddingVertical: spacing.sm, paddingHorizontal: spacing.lg }}
      >
        {`${departureText(item)} · ${new Date(item.at).toLocaleDateString(getLocale(), {
          day: "numeric",
          month: "short",
        })}`}
      </AppText>
    ));

  /** Above the first message of each day, as the messages only say the time. */
  const renderDay = (messageId: string) => {
    const key = days.get(messageId);
    const date = key ? parseLocalDateInput(key) : null;
    if (!date) return null;
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return (
      <AppText
        variant="caption"
        tone="secondary"
        weight="600"
        align="center"
        style={{ paddingTop: spacing.md, paddingBottom: spacing.sm }}
      >
        {key === formatLocalDateKey(now)
          ? t("changes.today")
          : key === formatLocalDateKey(yesterday)
            ? t("changes.yesterday")
            : date.toLocaleDateString(getLocale(), {
                weekday: "long",
                day: "numeric",
                month: "long",
                ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
              })}
      </AppText>
    );
  };

  const renderPayers = ({ message, open }: { message: Message; open: boolean }) => {
    const payments = paymentsIn(message);
    if (payments.length === 0) return null;
    const { currency, childName } = describePayment(payments[0]);
    return (
      <PaymentStatusSheet
        visible={open}
        onClose={() => setShownRequest({ message, open: false })}
        payments={payments}
        userId={currentUserId}
        currency={currency}
        about={[payments[0].note, childName].filter(Boolean).join(" · ")}
        nameOf={payerName}
        proofOf={(id) => findPaymentProof(messages, message.id, id)}
      />
    );
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const mine = item.sender_id === currentUserId;
    const sender = senderLabel(item);
    const senderAvatar = memberAvatars.get(item.sender_id) ?? null;
    const sentAt = new Date(item.created_at ?? "").toLocaleTimeString(getLocale(), {
      hour: "numeric",
      minute: "2-digit",
    });
    const quoted = item.reply_to_id
      ? (messagesById.get(item.reply_to_id) ??
        olderQuoted.find(({ id }) => id === item.reply_to_id))
      : undefined;
    const reactionSummary = summarizeReactions(item.reactions);
    const isMatch = matchIds.has(item.id);
    // Others in a group only see the text.
    const payments = paymentsIn(item);
    const payment = payments[0];
    const asked = payment?.to_user_id === currentUserId;
    const care = item.care_request_id
      ? careRequests.find(({ id }) => id === item.care_request_id)
      : undefined;
    const poll = item.poll_id ? polls.find(({ id }) => id === item.poll_id) : undefined;
    const list = item.list_id ? sharedLists?.find(({ id }) => id === item.list_id) : undefined;
    const hasCard = !!payment || !!care || !!poll || !!list;
    const waiting = waitingItem(item.id);
    if (item.deleted_at) {
      return (
        <>
          {renderDepartures(placedDepartures.before.get(item.id))}
          {renderDay(item.id)}
          <AppText
            variant="caption"
            tone="secondary"
            align="center"
            style={{ paddingVertical: spacing.sm, paddingHorizontal: spacing.lg }}
          >
            {`${mine ? t("chat.youDeleted") : t("chat.hasDeleted", { name: sender })} · ${sentAt}`}
          </AppText>
        </>
      );
    }
    const openActions = () => {
      if (waiting) askAboutWaitingRow(item.id, messagePreview(item));
      else if (!item.id.startsWith("optimistic-")) setActionMessage(item);
    };
    const highlighted =
      highlightedId === item.id || (searchOpen && currentMatch?.id === item.id);

    return (
      <>
      {renderDepartures(placedDepartures.before.get(item.id))}
      {renderDay(item.id)}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          marginBottom: spacing.sm,
          padding: highlighted ? 6 : 0,
          borderRadius: radius.md,
          backgroundColor: highlighted ? colors.primarySoft : "transparent",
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
          {(isGroup || departures.length > 0) && !mine ? (
            <AppText variant="caption" tone="secondary" style={{ marginBottom: 3, marginLeft: 4 }}>
              {sender}
            </AppText>
          ) : null}
          <Pressable
            // A screen reader has to reach what can be tapped inside these.
            accessible={!poll && !list}
            accessibilityRole="button"
            accessibilityLabel={`${sender}: ${messagePreview(item)}`}
            accessibilityHint={t("chat.messageActionsHint")}
            accessibilityActions={[
              { name: "actions", label: t("chat.messageActions") },
              ...(quoted ? [{ name: "quoted", label: t("chat.showQuoted") }] : []),
              // The message is read as one, so its links are opened from here.
              ...linksIn(item.content).map(({ text, url }) => ({
                name: url!,
                label: t("link.open", { link: text }),
              })),
            ]}
            onAccessibilityAction={(event) => {
              const { actionName } = event.nativeEvent;
              if (actionName.startsWith("http")) return openLink(actionName);
              if (actionName === "quoted" && quoted) return void jumpToMessage(quoted);
              if (
                !waiting &&
                event.nativeEvent.actionName === "actions" &&
                !item.id.startsWith("optimistic-")
              ) {
                setActionMessage(item);
              }
            }}
            delayLongPress={280}
            onLongPress={openActions}
            onPress={
              isMatch
                ? () => setSelectedMatchId(item.id)
                : waiting && !waiting.sent
                  ? () => askAboutWaitingRow(item.id, messagePreview(item))
                  : asked
                    ? () => setShownRequest({ message: item, open: true })
                    : undefined
            }
            style={{
              backgroundColor: mine && !hasCard ? bubbleColor : colors.surface,
              borderWidth: mine && !hasCard ? 0 : 1,
              borderColor: colors.line,
              paddingHorizontal: spacing.md,
              paddingVertical: 10,
              borderRadius: radius.lg,
              borderBottomRightRadius: mine ? 6 : radius.lg,
              borderBottomLeftRadius: mine ? radius.lg : 6,
            }}
          >
            {item.reply_to_id ? (
              <QuotedMessage
                label={quoted ? senderLabel(quoted) : t("chat.messagePlaceholder")}
                text={quoted ? messagePreview(quoted) : t("chat.attachmentPreview")}
                mine={mine}
                onBubbleColor={onBubbleColor}
                missing={!quoted}
                onPress={quoted && (() => void jumpToMessage(quoted))}
                onLongPress={openActions}
              />
            ) : null}
            <AttachmentMessage
              message={item}
              mine={mine}
              onBubbleColor={onBubbleColor}
              onLongPress={openActions}
            />
            {payments.length > 1 ? (
              <GroupPaymentCard
                payments={payments}
                {...describePayment(payment)}
                onShowAll={() => setShownRequest({ message: item, open: true })}
              />
            ) : payment ? (
              <PaymentCard
                payment={payment}
                userId={currentUserId}
                {...describePayment(payment)}
                otherName={payerName(asked ? payment.from_user_id : payment.to_user_id)}
                hasProof={!!findPaymentProof(messages, item.id, payment.from_user_id)}
              />
            ) : care ? (
              <CareRequestCard
                care={care}
                userId={currentUserId}
                memberIds={(conversation?.members ?? []).map((member) => member.user_id)}
                requesterDeleted={isDeletedAccount(care.requested_by)}
                nameOf={payerName}
              />
            ) : poll ? (
              <PollCard
                poll={poll}
                conversationId={conversationId}
                userId={currentUserId}
                nameOf={payerName}
                onLongPress={openActions}
              />
            ) : list ? (
              <SharedListCard
                list={list}
                userId={currentUserId}
                onOpen={() => setOpenedList({ id: list.id, visible: true })}
                onLongPress={openActions}
              />
            ) : item.content && isMatch ? (
              <AppText
                variant="callout"
                style={{ color: mine ? onBubbleColor : colors.ink }}
              >
                {splitMatches(item.content, search).map((part, index) =>
                  part.match ? (
                    <AppText
                      key={index}
                      variant="callout"
                      style={{
                        color: "#1F1A10",
                        backgroundColor: highlighted ? "#F5C451" : "#FBE3A1",
                        fontWeight: "600",
                      }}
                    >
                      {part.text}
                    </AppText>
                  ) : (
                    part.text
                  ),
                )}
              </AppText>
            ) : item.content ? (
              <LinkedText
                variant="callout"
                style={{ color: mine ? onBubbleColor : colors.ink }}
                linkColor={mine ? onBubbleColor : undefined}
                onLongPress={openActions}
                text={item.content}
              />
            ) : null}
          </Pressable>
          {reactionSummary.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 4,
                marginTop: 4,
                alignSelf: mine ? "flex-end" : "flex-start",
              }}
            >
              {reactionSummary.map(({ emoji, count, userIds }) => {
                const active = Boolean(
                  currentUserId && userIds.includes(currentUserId),
                );
                return (
                  <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={`${emoji} ${count}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => toggleReaction(item, emoji)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 999,
                      backgroundColor: active
                        ? colors.primarySoft
                        : colors.surface,
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.line,
                    }}
                  >
                    <AppText style={{ fontSize: 13, lineHeight: 17 }}>{emoji}</AppText>
                    {count > 1 ? (
                      <AppText
                        variant="caption"
                        tone={active ? "primary" : "secondary"}
                      >
                        {count}
                      </AppText>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <AppText
            variant="caption"
            tone="muted"
            style={{ marginTop: 3, alignSelf: mine ? "flex-end" : "flex-start", paddingHorizontal: 4 }}
          >
            {waiting && !waiting.sent
              ? t(waiting.failed ? "offline.failed" : "offline.waiting")
              : sentAt}
            {item.pinned_at ? ` · ${t("chat.pinned")}` : ""}
            {mine ? (item.read ? ` · ${t("chat.read")}` : "") : ""}
          </AppText>
        </View>
      </View>
      </>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: chatCanvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={displayTitle}
        subtitle={participantLabel}
        showBack
        backFallback="/(tabs)/friends"
        right={
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <IconButton
              icon={searchOpen ? "close-outline" : "search-outline"}
              label={t(searchOpen ? "chat.closeSearch" : "chat.search")}
              onPress={() => {
                stickToBottomRef.current = true;
                // Closing the search returns to the newest messages.
                if (searchOpen) listRef.current?.scrollToEnd({ animated: true });
                setSearchOpen((open) => !open);
                setSearchQuery("");
                setSearch("");
                setSelectedMatchId(null);
              }}
            />
            <IconButton
              icon="settings-outline"
              label={t("chat.details")}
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
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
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
                flex: 1,
              }}
            />
            {search ? (
              <>
                <AppText
                  variant="caption"
                  tone="secondary"
                  accessibilityLiveRegion="polite"
                  style={{ minWidth: 52, textAlign: "center" }}
                >
                  {searchPending || (matchesLoading && matches.length === 0)
                    ? t("chat.searching")
                    : matchesError
                      ? t("chat.searchFailed")
                      : matches.length === 0
                        ? t("chat.noMatchesShort")
                        : t("chat.matchCount", {
                            current: `${matchIndex + 1}`,
                            total: `${matches.length}`,
                          })}
                </AppText>
                {matchesError ? (
                  <IconButton
                    icon="refresh-outline"
                    label={t("chat.retrySearch")}
                    onPress={() => void refetchMatches()}
                  />
                ) : (
                  <>
                    <IconButton
                      icon="chevron-up"
                      label={t("chat.olderMatch")}
                      disabled={searchPending || matchIndex >= matches.length - 1}
                      onPress={() => setSelectedMatchId(matches[matchIndex + 1]?.id ?? null)}
                    />
                    <IconButton
                      icon="chevron-down"
                      label={t("chat.newerMatch")}
                      disabled={searchPending || matchIndex <= 0}
                      onPress={() => setSelectedMatchId(matches[matchIndex - 1]?.id ?? null)}
                    />
                  </>
                )}
              </>
            ) : null}
            </View>
          </View>
        ) : null}
        {searchOpen ? null : (
          <PinnedMessages
            messages={pinnedMessages}
            color={bubbleColor}
            preview={messagePreview}
            sender={senderLabel}
            onOpen={(message) => void jumpToMessage(message)}
            onUnpin={(message) => togglePinned(message, false)}
          />
        )}
        <View style={{ flex: 1 }}>
          <FlatList
            ref={listRef}
            data={messages}
            renderItem={renderMessage}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{
              paddingHorizontal: spacing.page,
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
            extraData={`${JSON.stringify(polls)}:${JSON.stringify(sharedLists)}:${careRequests.map(({ id, status, approval, declined_by }) => id + status + approval + declined_by.length).join()}:${myPayments.map(({ id, status }) => id + status).join()}:${highlightedId ?? ""}:${search}:${currentMatch?.id ?? ""}:${matches.length}:${olderQuoted.map(({ id }) => id).join()}:${currentUserId ?? ""}:${waitingMessages.map(({ item }) => `${item.sent}${item.failed}`).join()}`}
            onScroll={({ nativeEvent }) => {
              const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
              const below = contentSize.height - contentOffset.y - layoutMeasurement.height;
              setIsFarUp(below > FAR_UP);
              if (jumpInProgressRef.current) return;
              const atBottom = below < 80;
              // Rows filling in while a saved chat opens also end up here. Only
              // the reader's own scrolling lets go of the newest message.
              if (atBottom) stickToBottomRef.current = true;
              else if (draggedRef.current) stickToBottomRef.current = false;
            }}
            onScrollBeginDrag={() => {
              draggedRef.current = true;
              setPanel(null);
            }}
            scrollEventThrottle={32}
            onContentSizeChange={followNewest}
            // A saved chat has its messages before the list knows its own height.
            onLayout={() => requestAnimationFrame(followNewest)}
            onScrollToIndexFailed={(info) => {
              listRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: false,
              });
              setTimeout(() => {
                listRef.current?.scrollToIndex({
                  index: info.index,
                  animated: true,
                  viewPosition: 0.4,
                });
              }, 120);
            }}
            ListHeaderComponent={
              messages.length >= messageLimit && messageLimit < 400 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setMessageLimit((limit) => limit + MESSAGE_PAGE_SIZE)}
                  style={{ alignSelf: "center", paddingVertical: spacing.md }}
                >
                  <AppText variant="caption" tone="primary">
                    {t("chat.loadEarlier")}
                  </AppText>
                </Pressable>
              ) : null
            }
            ListFooterComponent={<>{renderDepartures(placedDepartures.last)}</>}
            ListEmptyComponent={
              isLoading || departures.length > 0 ? null : (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <AppText variant="callout" tone="secondary">
                    {t("chat.sayHello")}
                  </AppText>
                </View>
              )
            }
          />
          {isFarUp ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("chat.toNewest")}
              onPress={goToNewest}
              hitSlop={8}
              style={({ pressed }) => ({
                position: "absolute",
                right: spacing.page,
                bottom: spacing.sm,
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.line,
                shadowColor: "#000",
                shadowOpacity: 0.15,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 4,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Ionicons name="chevron-down" size={24} color={colors.primary} />
            </Pressable>
          ) : null}
        </View>

        {/* It comes after the messages, and must not cover the newest. */}
        <View onLayout={() => setTimeout(followNewest, 100)}>
          {isAlone || searchOpen || typing || panel ? null : (
            <PageTip
              tip="chat"
              style={{ marginHorizontal: spacing.page, marginBottom: spacing.sm }}
            />
          )}
        </View>

        {typingLabel && !isAlone ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingTop: 4 }}>
            <AppText variant="caption" tone="secondary">
              {t("chat.typing", { name: typingLabel })}
            </AppText>
          </View>
        ) : null}

        {replyingTo ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              marginHorizontal: spacing.lg,
              marginBottom: 4,
              paddingVertical: 6,
              paddingHorizontal: spacing.md,
              borderRadius: radius.md,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.line,
              maxWidth: 760,
              width: "100%",
              alignSelf: "center",
            }}
          >
            <View
              style={{
                width: 3,
                alignSelf: "stretch",
                borderRadius: 2,
                backgroundColor: colors.primary,
              }}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="caption" weight="600" tone="primary" numberOfLines={1}>
                {t("chat.replyingTo", { name: senderLabel(replyingTo) })}
              </AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {messagePreview(replyingTo)}
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("chat.cancelReply")}
              onPress={() => setReplyingTo(null)}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={20} color={colors.inkTertiary} />
            </Pressable>
          </View>
        ) : null}

        {isAlone ? (
          <View
            style={{
              paddingHorizontal: spacing.xl,
              paddingTop: spacing.lg,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
              borderTopWidth: 1,
              borderTopColor: colors.line,
            }}
          >
            <AppText variant="footnote" tone="secondary" align="center">
              {t("chat.aloneNotice")}
            </AppText>
          </View>
        ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            paddingHorizontal: spacing.xs,
            paddingTop: spacing.sm,
            // The tab bar below already keeps clear of the edge of the screen.
            paddingBottom: spacing.sm,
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
                accessibilityLabel={t("chat.discardVoice")}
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
                accessibilityLabel={t("chat.sendVoice")}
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
            <ComposerBar
              inputRef={composerRef}
              draft={draft}
              onChangeText={(value) => {
                draft.set(value);
                if (value.trim()) notifyTyping();
              }}
              onSelectionChange={(selection) => {
                selectionRef.current = selection;
              }}
              onFocus={() => setPanel(null)}
              color={bubbleColor}
              onColor={onBubbleColor}
              panel={panel}
              onMore={() => togglePanel("more")}
              onEmoji={() => togglePanel("emoji")}
              onCamera={choose(takePhoto)}
              onPhoto={() => void openPhotos()}
              onVoice={choose(startVoiceMessage)}
              onThumb={() => sendContent(THUMB)}
              onSend={() => sendContent(draft.get().trim())}
              mediaCount={pendingMedia.length}
              media={
                <PendingMediaStrip
                  media={pendingMedia}
                  disabled={uploadingAttachment}
                  onEdit={(index) => void openEditor(index)}
                  onRemove={(index) =>
                    setPendingMedia((current) => current.filter((_, position) => position !== index))
                  }
                />
              }
              uploading={uploadingAttachment}
              sending={sendMessage.isPending || !effectiveFriendId}
            />
          )}
        </View>
        )}
        {panel && !isAlone && !voice.isRecording && !voice.busy ? (
          panel === "emoji" ? (
            <EmojiPanel onPick={addEmoji} />
          ) : panel === "photos" ? (
            <PhotoPanel
              numbers={photoNumbers(pendingMedia)}
              count={pendingMedia.length}
              color={bubbleColor}
              onColor={onBubbleColor}
              busy={uploadingAttachment || sendMessage.isPending}
              onToggle={(asset) => {
                void copyOf(asset.id);
                setPendingMedia((current) => togglePhoto(current, asset));
              }}
              onAlbums={() => void pickPhoto()}
              onEdit={
                pendingMedia.some(isPhoto)
                  ? () => void openEditor(pendingMedia.findIndex(isPhoto))
                  : undefined
              }
              onSend={() => sendContent(draft.get().trim())}
            />
          ) : (
            <AttachmentPanel choices={attachmentChoices} />
          )
        ) : null}
      </KeyboardAvoidingView>

      {editingPhoto !== null && pendingMedia[editingPhoto] ? (
        <PhotoEditor
          photos={pendingMedia.flatMap((media, index) =>
            isPhoto(media)
              ? [
                  {
                    index,
                    uri: media.photo ?? media.uri,
                    thumb: media.uri,
                    edits: media.edits ?? NO_EDITS,
                  },
                ]
              : [],
          )}
          index={editingPhoto}
          count={pendingMedia.length}
          draft={draft}
          onCaption={(text) => {
            draft.set(text);
            notifyTyping();
          }}
          onCancel={() => setEditingPhoto(null)}
          onDone={({ uri, photo, edits }, next) => {
            const edited = pendingMedia.map((media, index) =>
              index === editingPhoto
                ? {
                    ...media,
                    uri,
                    photo,
                    edits,
                    // What the editor makes is always a JPEG.
                    ...(uri !== media.uri && uri !== media.photo
                      ? { name: `photo-${Date.now()}.jpg`, type: "image/jpeg" }
                      : {}),
                  }
                : media,
            );
            setPendingMedia(edited);
            if (typeof next === "number") {
              void openEditor(next);
              return;
            }
            setEditingPhoto(null);
            if (next === "send") sendContent(draft.get().trim(), edited);
          }}
        />
      ) : null}

      {currentUserId && requestOpen ? (
        <ExpenseSheet
          visible
          onClose={() => setRequestOpen(false)}
          userId={currentUserId}
          chat={{
            conversationId,
            people: (conversation?.members ?? [])
              .filter((member) => member.user_id !== currentUserId)
              .map((member) => ({ userId: member.user_id, name: member.display_name.trim() })),
            onSendPhoto: (uri) =>
              void uploadAndSendAttachment(uri, `photo-${Date.now()}.jpg`, "image/jpeg"),
          }}
        />
      ) : null}

      {conversationId && careOpen ? (
        <CareRequestSheet
          onClose={() => setCareOpen(false)}
          conversationId={conversationId}
          people={(conversation?.members ?? [])
            .filter((member) => member.user_id !== currentUserId)
            .map((member) => ({ userId: member.user_id, name: member.display_name.trim() }))}
          childList={careChildren}
        />
      ) : null}

      {conversationId && pollOpen ? (
        <PollSheet onClose={() => setPollOpen(false)} conversationId={conversationId} />
      ) : null}
      {conversationId && listFormOpen ? (
        <SharedListForm
          visible
          onClose={() => setListFormOpen(false)}
          conversationId={conversationId}
        />
      ) : null}
      {shownList ? (
        <SharedListSheet
          key={shownList.id}
          list={shownList}
          userId={currentUserId}
          visible={!!openedList?.visible}
          onClose={() => setOpenedList({ id: shownList.id, visible: false })}
        />
      ) : null}
      {eventForm > 0 ? (
        <ChildCalendarSheets
          key={eventForm}
          child={myChildren.length === 1 ? myChildren[0] : null}
          childOptions={myChildren}
          initialDate={new Date()}
          mode="add"
          onEventAdded={tellAboutEvent}
        />
      ) : null}

      {shownRequest ? renderPayers(shownRequest) : null}

      <Sheet
        visible={Boolean(actionMessage)}
        onClose={() => setActionMessage(null)}
        title={t("chat.messageActions")}
        scroll={false}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            paddingVertical: spacing.md,
            paddingHorizontal: spacing.sm,
          }}
        >
          {REACTION_EMOJIS.map((emoji) => {
            const active =
              reactionForUser(actionMessage?.reactions, currentUserId) === emoji;
            return (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                accessibilityLabel={t("chat.reactWith", { emoji })}
                accessibilityState={{ selected: active }}
                onPress={() => actionMessage && toggleReaction(actionMessage, emoji)}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 23,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: active ? colors.primarySoft : colors.surface,
                  borderWidth: 1,
                  borderColor: active ? colors.primary : colors.line,
                }}
              >
                <AppText style={{ fontSize: 24, lineHeight: 30 }}>{emoji}</AppText>
              </Pressable>
            );
          })}
        </View>

        <MessageActionRow
          icon="arrow-undo-outline"
          label={t("chat.reply")}
          onPress={() => {
            if (!actionMessage) return;
            setReplyingTo(actionMessage);
            setActionMessage(null);
            composerRef.current?.focus();
          }}
        />
        <MessageActionRow
          icon="copy-outline"
          label={t("chat.copy")}
          disabled={!actionMessage?.content}
          onPress={() => {
            if (!actionMessage) return;
            Clipboard.setString(actionMessage.content);
            setActionMessage(null);
          }}
        />
        {actionMessage && conversationId ? (
          <MessageActionRow
            icon={actionMessage.pinned_at ? "pin" : "pin-outline"}
            label={t(actionMessage.pinned_at ? "chat.unpin" : "chat.pin")}
            onPress={() => togglePinned(actionMessage, !actionMessage.pinned_at)}
          />
        ) : null}
        {actionMessage?.attachment_type?.startsWith("image/") ? (
          <MessageActionRow
            icon="download-outline"
            label={t("chat.savePhoto")}
            onPress={() => void savePhoto(actionMessage)}
          />
        ) : null}
        {actionMessage?.sender_id === currentUserId ? (
          <MessageActionRow
            icon="trash-outline"
            label={t("chat.deleteMessage")}
            destructive
            onPress={() => {
              if (!actionMessage) return;
              handleDeleteMessage(actionMessage);
            }}
          />
        ) : actionMessage && !isDeletedAccount(actionMessage.sender_id) ? (
          <>
            <MessageActionRow
              icon="flag-outline"
              label={t("report.action")}
              destructive
              onPress={() =>
                openReport({
                  messageId: actionMessage.id,
                  userId: actionMessage.sender_id,
                  name: senderLabel(actionMessage),
                })
              }
            />
            <MessageActionRow
              icon="ban-outline"
              label={t("block.action", { name: senderLabel(actionMessage) })}
              destructive
              onPress={() =>
                confirmBlock(actionMessage.sender_id, senderLabel(actionMessage))
              }
            />
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={manageOpen}
        onClose={() => setManageOpen(false)}
        title={t("chat.details")}
        subtitle={participantLabel}
        pullToClose
      >
        {conversationId ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: chatPinned }}
            onPress={() =>
              setChatPinned.mutate(
                { conversationId, pinned: !chatPinned },
                { onError: () => alertFailed(t("chat.pinFailed")) },
              )
            }
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              padding: spacing.md,
              marginBottom: spacing.sm,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.surface,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons
              name={chatPinned ? "pin" : "pin-outline"}
              size={22}
              color={colors.primary}
            />
            <AppText variant="callout" style={{ flex: 1 }}>
              {t("chat.pinChat")}
            </AppText>
            <Ionicons
              name={chatPinned ? "checkmark-circle" : "ellipse-outline"}
              size={22}
              color={chatPinned ? colors.primary : colors.inkTertiary}
            />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("chat.media")}
          onPress={openMedia}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
            padding: spacing.md,
            marginBottom: spacing.xl,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name="images-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="callout">{t("chat.media")}</AppText>
            <AppText variant="caption" tone="secondary">
              {t("chat.mediaHint")}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
        </Pressable>
        {isMain ? (
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.xl }}>
            {t("chat.mainHint")}
          </AppText>
        ) : (
          <>
            <Field
              label={t("chat.name")}
              value={titleDraft}
              onChangeText={setTitleDraft}
              placeholder={t("chat.namePlaceholder")}
            />
            <Button
              label={t("chat.saveName")}
              variant="secondary"
              loading={renameConversation.isPending}
              disabled={!conversationId || titleDraft === (conversation?.title ?? "")}
              onPress={() => {
                if (!conversationId) return;
                renameConversation.mutate(
                  { conversationId, title: titleDraft },
                  {
                    onError: () =>
                      alertFailed(t("chat.renameFailed")),
                  },
                );
              }}
              style={{ marginBottom: spacing.xl }}
            />
          </>
        )}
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
                  { onError: () => alertFailed(t("chat.photoFailed"), t("chat.tryAgain")) },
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
                    { onError: () => alertFailed(t("chat.themeFailed")) },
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
          {t("chat.membersTitle")}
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
                  {member.user_id === currentUserId ? t("childSettings.you") : ""}
                </AppText>
                <AppText variant="caption" tone="secondary" numberOfLines={1}>
                  {[
                    adminIds.includes(member.user_id) && t("chat.admin"),
                    member.username ? `@${member.username}` : t("messages.member"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </AppText>
              </View>
              {member.user_id !== currentUserId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={member.display_name}
                  accessibilityHint={`${t("report.action")} / ${t("block.confirm")}`}
                  onPress={() => showPersonActions(member.user_id, member.display_name)}
                  hitSlop={8}
                  style={{ marginRight: isGroup && amAdmin ? spacing.sm : 0 }}
                >
                  <Ionicons name="ellipsis-horizontal-circle-outline" size={22} color={colors.inkSecondary} />
                </Pressable>
              ) : null}
              {member.user_id !== currentUserId && isGroup && amAdmin ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.removeItem", { name: member.display_name })}
                  onPress={() => handleRemove(member.user_id, member.display_name)}
                  hitSlop={8}
                >
                  <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>

        {isAlone || isMain ? null : (
          <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
            {t("chat.addSomeone")}
          </AppText>
        )}
        {isAlone || isMain ? null : availableFriends.length === 0 ? (
          <AppText variant="footnote" tone="secondary">
            {t("chat.everyoneAdded")}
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
              label={
                selectedFriendIds.length > 0
                  ? t("chat.addCount", { count: `${selectedFriendIds.length}` })
                  : t("common.add")
              }
              variant="secondary"
              disabled={selectedFriendIds.length === 0}
              loading={addParticipants.isPending}
              onPress={handleAddSelected}
              style={{ marginTop: spacing.md }}
            />
          </>
        )}

        {/* Last and quiet, so that nobody comes to press it by mistake. */}
        {conversationId ? (
          <Pressable
            accessibilityRole="button"
            disabled={leaveConversation.isPending}
            onPress={handleLeave}
            style={({ pressed }) => ({
              alignSelf: "center",
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: spacing.lg,
              marginTop: spacing.xxl,
              opacity: pressed || leaveConversation.isPending ? 0.5 : 1,
            })}
          >
            <AppText variant="footnote" tone="danger">
              {t("chat.leaveChat")}
            </AppText>
          </Pressable>
        ) : null}
      </Sheet>

      <ReportSheet
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onReported={handleReported}
      />
    </View>
  );
}

function MessageActionRow({
  icon,
  label,
  onPress,
  destructive = false,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        paddingVertical: 14,
        paddingHorizontal: spacing.sm,
        borderTopWidth: 1,
        borderTopColor: colors.line,
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons
        name={icon}
        size={22}
        color={destructive ? colors.danger : colors.ink}
      />
      <AppText
        variant="callout"
        style={{ color: destructive ? colors.danger : colors.ink }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}
