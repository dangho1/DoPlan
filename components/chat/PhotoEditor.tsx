import { AppText } from "@/components/ui/AppText";
import {
  dragTo,
  edgeColor,
  fitInside,
  PHOTO_TEXT_COLORS,
  PHOTO_TEXT_SIZES,
  type PhotoText,
  type Size,
} from "@/lib/chat/photoText";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { Image as Picture } from "expo-image";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextStyle,
} from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";

/** Less than this and the finger only tapped. */
const TAP_DISTANCE = 6;

const letters = (item: Pick<PhotoText, "color" | "size">, width: number): TextStyle => {
  const fontSize = Math.round(width * PHOTO_TEXT_SIZES[item.size]);
  return {
    color: item.color,
    fontSize,
    lineHeight: Math.round(fontSize * 1.25),
    fontWeight: "700",
    textAlign: "center",
    textShadowColor: edgeColor(item.color),
    textShadowRadius: Math.max(3, fontSize / 9),
    textShadowOffset: { width: 0, height: 0 },
  };
};

type EditablePhoto = {
  /** Its place among everything that waits to be sent. */
  index: number;
  /** The picture as it was chosen, without any text. */
  uri: string;
  /** The picture as it looks now. */
  thumb: string;
  texts: PhotoText[];
};

type PhotoEditorProps = {
  photos: EditablePhoto[];
  /** The one on screen. */
  index: number;
  onCancel: () => void;
  /**
   * `uri` is the picture to send, with the text as part of it. `next` is the
   * picture to go on with, when another one was tapped.
   */
  onDone: (uri: string, texts: PhotoText[], next?: number) => void;
};

/** Write on pictures before they are sent. */
export function PhotoEditor({ photos, index, onCancel, onDone }: PhotoEditorProps) {
  const photo = photos.find((item) => item.index === index);
  return (
    <Modal visible animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      {photo ? (
        <EditorPage
          key={index}
          photo={photo}
          photos={photos}
          onCancel={onCancel}
          onDone={onDone}
        />
      ) : null}
    </Modal>
  );
}

function EditorPage({
  photo: { index, uri, texts: initial },
  photos,
  onCancel,
  onDone,
}: Omit<PhotoEditorProps, "index"> & { photo: EditablePhoto }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const keyboardShown = useKeyboardState((state) => state.isVisible);
  const canvasRef = useRef<View>(null);
  const [texts, setTexts] = useState(initial);
  const [picture, setPicture] = useState<Size | null>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [saving, setSaving] = useState(false);
  // The text being written. A single picture without text starts there at once.
  const [writing, setWriting] = useState<PhotoText | null>(() =>
    initial.length === 0 && photos.length === 1 ? newText() : null,
  );
  const frame = picture ? fitInside(picture, box) : { width: 0, height: 0 };

  useEffect(() => {
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (!cancelled) setPicture({ width, height });
      },
      () => {
        if (!cancelled) onCancel();
      },
    );
    return () => {
      cancelled = true;
    };
    // Only a new picture is measured again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);

  const keepWriting = () => {
    if (!writing) return;
    const text = writing.text.trim();
    setTexts((current) => {
      const others = current.filter((item) => item.id !== writing.id);
      return text ? [...others, { ...writing, text }] : others;
    });
    setWriting(null);
  };

  const finish = async (next?: number) => {
    if (texts.length === 0) {
      onDone(uri, [], next);
      return;
    }
    if (frame.width === 0) return;
    setSaving(true);
    try {
      const shot = await captureRef(canvasRef, { format: "jpg", quality: 0.9, result: "tmpfile" });
      onDone(shot.startsWith("file:") ? shot : `file://${shot}`, texts, next);
    } catch {
      setSaving(false);
      Alert.alert(t("chat.photoEditFailed"), t("common.tryAgain"));
    }
  };

  const bar = (left: { label: string; onPress: () => void }, onReady: () => void) => (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        paddingHorizontal: 20,
        paddingTop: insets.top + 4,
      }}
    >
      {[left, { label: t("common.done"), onPress: onReady }].map(({ label, onPress }) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          onPress={onPress}
          disabled={saving}
          hitSlop={8}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <AppText variant="headline" style={{ color: "#FFFFFF" }}>
            {label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );

  return (
    <>
      <View
        style={{ flex: 1, backgroundColor: "#000000" }}
        accessibilityElementsHidden={!!writing}
        importantForAccessibility={writing ? "no-hide-descendants" : "auto"}
      >
        <View style={{ opacity: writing ? 0 : 1 }}>
          {bar({ label: t("common.cancel"), onPress: onCancel }, () => void finish())}
        </View>
        <View
          style={{ flex: 1, margin: 12, alignItems: "center", justifyContent: "center" }}
          onLayout={({ nativeEvent }) =>
            setBox({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
          }
        >
          {frame.width > 0 ? (
            <View
              ref={canvasRef}
              collapsable={false}
              style={{ ...frame, overflow: "hidden", backgroundColor: "#000000" }}
            >
              <Image source={{ uri }} style={frame} resizeMode="cover" />
              {texts
                .filter((item) => item.id !== writing?.id)
                .map((item) => (
                  <PlacedText
                    key={item.id}
                    item={item}
                    frame={frame}
                    onMove={(place) =>
                      setTexts((current) =>
                        current.map((other) => (other.id === item.id ? { ...other, ...place } : other)),
                      )
                    }
                    onEdit={() => setWriting(item)}
                  />
                ))}
            </View>
          ) : (
            <ActivityIndicator color="#FFFFFF" />
          )}
        </View>
        <View
          style={{
            alignItems: "center",
            gap: 10,
            paddingBottom: insets.bottom + 12,
            opacity: writing ? 0 : 1,
          }}
        >
          {photos.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
            >
              {photos.map((item, place) => (
                <Pressable
                  key={item.index}
                  accessibilityRole="button"
                  accessibilityLabel={t("chat.photoNumber", { number: `${place + 1}` })}
                  accessibilityState={{ selected: item.index === index }}
                  disabled={saving || item.index === index}
                  onPress={() => void finish(item.index)}
                  style={{
                    borderRadius: 10,
                    borderWidth: 3,
                    borderColor: item.index === index ? "#FFFFFF" : "transparent",
                    overflow: "hidden",
                  }}
                >
                  <Picture
                    source={{ uri: item.thumb }}
                    contentFit="cover"
                    style={{ width: 56, height: 56 }}
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <AppText variant="footnote" style={{ color: "rgba(255,255,255,0.75)" }}>
            {texts.length > 0 ? t("chat.photoTextHint") : " "}
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={() => setWriting(newText())}
            disabled={saving}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 48,
              paddingHorizontal: 24,
              borderRadius: 24,
              backgroundColor: "rgba(255,255,255,0.2)",
              opacity: pressed || saving ? 0.6 : 1,
            })}
          >
            <Ionicons name="text" size={20} color="#FFFFFF" />
            <AppText variant="callout" weight="600" style={{ color: "#FFFFFF" }}>
              {t("chat.photoAddText")}
            </AppText>
          </Pressable>
        </View>
      </View>

      {writing ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.75)",
          }}
        >
          {bar(
            {
              label: writing.text ? t("common.remove") : t("common.cancel"),
              onPress: () => {
                setTexts((current) => current.filter((item) => item.id !== writing.id));
                setWriting(null);
                // Nothing to go back to: the picture had no text yet.
                if (!writing.text && texts.length === 0 && photos.length === 1) onCancel();
              },
            },
            keepWriting,
          )}
          <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 20 }}>
            <TextInput
              autoFocus
              multiline
              value={writing.text}
              onChangeText={(text) => setWriting({ ...writing, text })}
              maxLength={200}
              placeholder={t("chat.photoTextPlaceholder")}
              placeholderTextColor="rgba(255,255,255,0.5)"
              accessibilityLabel={t("chat.photoAddText")}
              style={[letters(writing, frame.width || 360), { maxHeight: 240 }]}
            />
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: keyboardShown ? 12 : insets.bottom + 12,
            }}
          >
            {PHOTO_TEXT_COLORS.map(({ color, name }) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={t(`chat.photoColor.${name}`)}
                accessibilityState={{ selected: writing.color === color }}
                onPress={() => setWriting({ ...writing, color })}
                hitSlop={6}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: color,
                  borderWidth: writing.color === color ? 4 : 1,
                  borderColor: writing.color === color ? "#9AD0FF" : "rgba(255,255,255,0.6)",
                }}
              />
            ))}
            {([-1, 1] as const).map((step) => {
              const size = writing.size + step;
              const possible = size >= 0 && size < PHOTO_TEXT_SIZES.length;
              return (
                <Pressable
                  key={step}
                  accessibilityRole="button"
                  accessibilityLabel={t(step < 0 ? "chat.photoSmaller" : "chat.photoLarger")}
                  disabled={!possible}
                  onPress={() => setWriting({ ...writing, size })}
                  hitSlop={6}
                  style={{ width: 36, alignItems: "center", opacity: possible ? 1 : 0.35 }}
                >
                  <Text
                    allowFontScaling={false}
                    style={{ color: "#FFFFFF", fontWeight: "700", fontSize: step < 0 ? 18 : 30 }}
                  >
                    A
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </KeyboardAvoidingView>
      ) : null}
    </>
  );
}

const newText = (): PhotoText => ({
  id: `${Date.now()}`,
  text: "",
  color: PHOTO_TEXT_COLORS[0].color,
  x: 0.5,
  y: 0.5,
  size: 1,
});

/** Drag it where it should be, or tap it to change it. */
function PlacedText({
  item,
  frame,
  onMove,
  onEdit,
}: {
  item: PhotoText;
  frame: Size;
  onMove: (place: { x: number; y: number }) => void;
  onEdit: () => void;
}) {
  // The responder has to stay the same while a finger is down.
  const now = useRef({ item, frame, onMove, onEdit });
  useEffect(() => {
    now.current = { item, frame, onMove, onEdit };
  });
  const from = useRef({ x: 0, y: 0 });
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        from.current = { x: now.current.item.x, y: now.current.item.y };
      },
      onPanResponderMove: (_, { dx, dy }) =>
        now.current.onMove(dragTo(from.current, dx, dy, now.current.frame)),
      onPanResponderRelease: (_, { dx, dy }) => {
        if (Math.hypot(dx, dy) < TAP_DISTANCE) now.current.onEdit();
      },
    }),
  );

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: (item.x - 0.5) * frame.width,
        top: (item.y - 0.5) * frame.height,
        width: frame.width,
        height: frame.height,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={item.text}
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={onEdit}
        style={{ padding: 10, maxWidth: "96%" }}
        {...drag.panHandlers}
      >
        <Text allowFontScaling={false} style={letters(item, frame.width)}>
          {item.text}
        </Text>
      </View>
    </View>
  );
}
