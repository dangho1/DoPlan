import { EmojiPanel } from "@/components/chat/EmojiPanel";
import { useDraftText, type Draft } from "@/hooks/useDraft";
import { PhotoCropper } from "@/components/chat/PhotoCropper";
import { PhotoDrawing } from "@/components/chat/PhotoDrawing";
import { AppText } from "@/components/ui/AppText";
import {
  cropEdits,
  cropPixels,
  hasEdits,
  PEN_WIDTHS,
  rotateEdits,
  WHOLE_PICTURE,
  type CropRect,
  type PhotoEdits,
} from "@/lib/chat/photoEdits";
import {
  dragTo,
  edgeColor,
  fitInside,
  PHOTO_TEXT_COLORS,
  PHOTO_TEXT_SIZES,
  resize,
  type PhotoText,
  type Size,
} from "@/lib/chat/photoText";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { Image as Picture } from "expo-image";
import { manipulateAsync, SaveFormat, type Action } from "expo-image-manipulator";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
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

const letters = (item: Omit<PhotoText, "id" | "text" | "x" | "y">, width: number): TextStyle => {
  const fontSize = Math.round(width * PHOTO_TEXT_SIZES[item.size] * (item.scale ?? 1));
  return {
    color: item.color,
    fontSize,
    lineHeight: Math.round(fontSize * 1.25),
    fontWeight: "700",
    textAlign: "center",
    ...(item.sticker
      ? {}
      : {
          textShadowColor: edgeColor(item.color),
          textShadowRadius: Math.max(3, fontSize / 9),
          textShadowOffset: { width: 0, height: 0 },
        }),
  };
};

type EditablePhoto = {
  /** Its place among everything that waits to be sent. */
  index: number;
  /** The picture without what was put on it. */
  uri: string;
  /** The picture as it looks now. */
  thumb: string;
  edits: PhotoEdits;
};

type EditedPhoto = {
  /** The picture to send, with everything as part of it. */
  uri: string;
  /** The same picture without what was put on it, so that can be changed again. */
  photo: string;
  edits: PhotoEdits;
};

type PhotoEditorProps = {
  photos: EditablePhoto[];
  /** The one on screen. */
  index: number;
  /** Everything that waits to be sent. */
  count: number;
  draft: Draft;
  onCaption: (text: string) => void;
  onCancel: () => void;
  /** `next` is another picture to go on with, or "send" to send them all. */
  onDone: (edited: EditedPhoto, next?: number | "send") => void;
};

/** Draw and write on pictures, or cut them, before they are sent. */
export function PhotoEditor(props: PhotoEditorProps) {
  const photo = props.photos.find((item) => item.index === props.index);
  // Android's back button does what the cross on the page does.
  const backRef = useRef(props.onCancel);
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => backRef.current()}
      statusBarTranslucent
    >
      {photo ? <EditorPage key={props.index} {...props} photo={photo} backRef={backRef} /> : null}
    </Modal>
  );
}

/** The picture as it looks at one moment. */
type Look = PhotoEdits & { uri: string; size: Size | null };

function EditorPage({
  photo,
  photos,
  index,
  count,
  draft,
  onCaption,
  onCancel,
  onDone,
  backRef,
}: PhotoEditorProps & { photo: EditablePhoto; backRef: React.RefObject<() => void> }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const keyboardShown = useKeyboardState((state) => state.isVisible);
  const canvasRef = useRef<View>(null);
  const [look, setLook] = useState<Look>({ ...photo.edits, uri: photo.uri, size: null });
  // How it looked before each change, for the undo button.
  const [history, setHistory] = useState<Look[]>([]);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"draw" | "stickers" | null>(null);
  const [crop, setCrop] = useState<{ rect: CropRect; look: Look; history: Look[] } | null>(null);
  const [pen, setPen] = useState<{ color: string; width: number }>({
    color: PHOTO_TEXT_COLORS[2].color,
    width: PEN_WIDTHS[1],
  });
  const [stickerId, setStickerId] = useState<string | null>(null);
  const [writing, setWriting] = useState<PhotoText | null>(null);
  const caption = useDraftText(draft);
  const [captioning, setCaptioning] = useState(false);
  const { texts, strokes, uri, size } = look;
  const frame = size ? fitInside(size, box) : { width: 0, height: 0 };
  const sticker = texts.find((item) => item.id === stickerId);

  useEffect(() => {
    let cancelled = false;
    Image.getSize(
      photo.uri,
      (width, height) => {
        if (!cancelled) setLook((current) => ({ ...current, size: { width, height } }));
      },
      () => {
        if (!cancelled) onCancel();
      },
    );
    return () => {
      cancelled = true;
    };
    // Measured once; a cut or turned picture brings its own size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remember = () => setHistory((current) => [...current, look]);
  const change = (next: Partial<Look>) => {
    remember();
    setLook({ ...look, ...next });
  };
  const undo = () => {
    const before = history[history.length - 1];
    if (!before) return;
    setHistory(history.slice(0, -1));
    setLook(before);
    setStickerId(null);
  };
  const changeText = (item: PhotoText) =>
    setLook((current) => ({
      ...current,
      texts: current.texts.map((other) => (other.id === item.id ? item : other)),
    }));

  const open = (next: typeof mode) => {
    Keyboard.dismiss();
    setStickerId(null);
    setMode(mode === next ? null : next);
  };

  const keepWriting = () => {
    if (!writing) return;
    const text = writing.text.trim();
    const before = texts.find((item) => item.id === writing.id);
    if (text || before) {
      const others = texts.filter((item) => item !== before);
      change({ texts: text ? [...others, { ...writing, text }] : others });
    }
    setWriting(null);
  };

  const failed = () => Alert.alert(t("chat.photoEditFailed"), t("common.tryAgain"));

  /** Cuts or turns the picture itself. */
  const remake = async (action: Action, edits: (now: PhotoEdits) => PhotoEdits) => {
    setSaving(true);
    try {
      const made = await manipulateAsync(uri, [action], { compress: 0.9, format: SaveFormat.JPEG });
      change({
        ...edits({ texts, strokes }),
        uri: made.uri,
        size: { width: made.width, height: made.height },
      });
      return true;
    } catch {
      failed();
      return false;
    } finally {
      setSaving(false);
    }
  };

  const turn = async () => {
    if (!size || !crop) return;
    if (await remake({ rotate: 90 }, (now) => rotateEdits(now, size))) {
      setCrop({ ...crop, rect: WHOLE_PICTURE });
    }
  };

  const keepCrop = async () => {
    if (!size || !crop) return;
    const { rect } = crop;
    if (rect.width > 0.995 && rect.height > 0.995) {
      setCrop(null);
      return;
    }
    if (await remake({ crop: cropPixels(rect, size) }, (now) => cropEdits(now, rect))) {
      setCrop(null);
    }
  };

  const cancelCrop = () => {
    if (!crop) return;
    setLook(crop.look);
    setHistory(crop.history);
    setCrop(null);
  };

  const finish = async (next?: number | "send") => {
    const edits = { texts, strokes };
    if (!hasEdits(edits)) {
      onDone({ uri, photo: uri, edits }, next);
      return;
    }
    if (frame.width === 0) return;
    Keyboard.dismiss();
    setStickerId(null);
    setSaving(true);
    try {
      // Without the square around a chosen sticker, and in full size again
      // when the keyboard has gone.
      await new Promise((resolve) => setTimeout(resolve, captioning ? 400 : 50));
      const shot = await captureRef(canvasRef, { format: "jpg", quality: 0.9, result: "tmpfile" });
      onDone(
        { uri: shot.startsWith("file:") ? shot : `file://${shot}`, photo: uri, edits },
        next,
      );
    } catch {
      setSaving(false);
      failed();
    }
  };

  const cancel = () => {
    if (saving) return;
    if (writing) keepWriting();
    else if (crop) cancelCrop();
    else if (mode) setMode(null);
    else if (history.length === 0) onCancel();
    else {
      Alert.alert(t("chat.photoDiscard"), undefined, [
        { text: t("chat.photoDiscardNo"), style: "cancel" },
        { text: t("chat.photoDiscardYes"), style: "destructive", onPress: onCancel },
      ]);
    }
  };

  useEffect(() => {
    backRef.current = cancel;
  });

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

  const tool = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    { active = false, disabled = false } = {},
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled || saving}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: active ? "#FFFFFF" : "transparent",
        opacity: disabled ? 0.3 : pressed ? 0.5 : 1,
      })}
    >
      <Ionicons name={icon} size={25} color={active ? "#111111" : "#FFFFFF"} />
    </Pressable>
  );

  const palette = (chosen: string, onPick: (color: string) => void) =>
    PHOTO_TEXT_COLORS.map(({ color, name }) => (
      <Pressable
        key={color}
        accessibilityRole="button"
        accessibilityLabel={t(`chat.photoColor.${name}`)}
        accessibilityState={{ selected: chosen === color }}
        onPress={() => onPick(color)}
        hitSlop={6}
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: color,
          borderWidth: chosen === color ? 4 : 1,
          borderColor: chosen === color ? "#9AD0FF" : "rgba(255,255,255,0.6)",
        }}
      />
    ));

  const row = {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    minHeight: 48,
  } as const;

  return (
    <>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        enabled={captioning}
        style={{ flex: 1, backgroundColor: "#000000" }}
        accessibilityElementsHidden={!!writing}
        importantForAccessibility={writing ? "no-hide-descendants" : "auto"}
      >
        <View style={{ opacity: writing ? 0 : 1 }}>
          {crop ? (
            bar({ label: t("common.cancel"), onPress: cancelCrop }, () => void keepCrop())
          ) : (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                paddingHorizontal: 10,
                paddingTop: insets.top + 4,
              }}
            >
              {tool("close", t("common.cancel"), cancel)}
              {tool("brush", t("chat.photoDraw"), () => open("draw"), { active: mode === "draw" })}
              {tool("text", t("chat.photoAddText"), () => {
                open(null);
                setWriting(newText());
              })}
              {tool("happy", t("chat.photoSticker"), () => open("stickers"), {
                active: mode === "stickers",
              })}
              {tool("crop", t("chat.photoCrop"), () => {
                open(null);
                setCrop({ rect: WHOLE_PICTURE, look, history });
              })}
              {tool("arrow-undo", t("chat.photoUndo"), undo, { disabled: history.length === 0 })}
              {tool("checkmark", t("common.done"), () => (mode ? setMode(null) : void finish()))}
            </View>
          )}
        </View>
        <View
          style={{ flex: 1, margin: crop ? 28 : 12, alignItems: "center", justifyContent: "center" }}
          onLayout={({ nativeEvent }) =>
            setBox({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
          }
        >
          {frame.width > 0 ? (
            <View style={frame}>
              <View
                ref={canvasRef}
                collapsable={false}
                pointerEvents={crop ? "none" : "auto"}
                style={{ ...frame, overflow: "hidden", backgroundColor: "#000000" }}
              >
                <Image source={{ uri }} style={frame} resizeMode="cover" />
                <PhotoDrawing
                  strokes={strokes}
                  frame={frame}
                  pen={mode === "draw" ? pen : null}
                  onDraw={(stroke) => change({ strokes: [...strokes, stroke] })}
                />
                <View
                  pointerEvents={mode === "draw" ? "none" : "box-none"}
                  style={{ position: "absolute", top: 0, left: 0, ...frame }}
                >
                  {texts
                    .filter((item) => item.id !== writing?.id)
                    .map((item) => (
                      <PlacedText
                        key={item.id}
                        item={item}
                        frame={frame}
                        selected={item.id === stickerId}
                        onGrab={remember}
                        onMove={changeText}
                        onEdit={() => {
                          if (item.sticker) {
                            setMode(null);
                            setStickerId(item.id === stickerId ? null : item.id);
                          } else {
                            setStickerId(null);
                            setWriting(item);
                          }
                        }}
                      />
                    ))}
                </View>
              </View>
              {crop ? (
                <PhotoCropper
                  rect={crop.rect}
                  frame={frame}
                  onChange={(rect) => setCrop((current) => current && { ...current, rect })}
                />
              ) : null}
            </View>
          ) : (
            <ActivityIndicator color="#FFFFFF" />
          )}
        </View>

        <View
          style={{
            gap: 10,
            paddingBottom: captioning && keyboardShown ? 12 : insets.bottom + 12,
            opacity: writing ? 0 : 1,
          }}
        >
          {crop ? (
            <View style={{ alignItems: "center" }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void turn()}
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
                <Ionicons name="refresh" size={20} color="#FFFFFF" />
                <AppText variant="callout" weight="600" style={{ color: "#FFFFFF" }}>
                  {t("chat.photoRotate")}
                </AppText>
              </Pressable>
            </View>
          ) : mode === "draw" ? (
            <View style={row}>
              {palette(pen.color, (color) => setPen({ ...pen, color }))}
              {PEN_WIDTHS.map((width, place) => (
                <Pressable
                  key={width}
                  accessibilityRole="button"
                  accessibilityLabel={t("chat.photoPen", { size: `${place + 1}` })}
                  accessibilityState={{ selected: pen.width === width }}
                  onPress={() => setPen({ ...pen, width })}
                  hitSlop={4}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: pen.width === width ? "rgba(255,255,255,0.3)" : "transparent",
                  }}
                >
                  <View
                    style={{
                      width: 6 + place * 6,
                      height: 6 + place * 6,
                      borderRadius: 9,
                      backgroundColor: "#FFFFFF",
                    }}
                  />
                </Pressable>
              ))}
            </View>
          ) : mode === "stickers" ? (
            <EmojiPanel
              background="transparent"
              onPick={(emoji) => {
                const added = newSticker(emoji, texts.length);
                change({ texts: [...texts, added] });
                setMode(null);
                setStickerId(added.id);
              }}
            />
          ) : (
            <>
              {sticker ? (
                <View style={{ flexDirection: "row", justifyContent: "center", gap: 20 }}>
                  {tool("remove-circle", t("chat.photoStickerSmaller"), () =>
                    change({
                      texts: texts.map((item) => (item === sticker ? resize(item, 0.8) : item)),
                    }),
                  )}
                  {tool("add-circle", t("chat.photoStickerLarger"), () =>
                    change({
                      texts: texts.map((item) => (item === sticker ? resize(item, 1.25) : item)),
                    }),
                  )}
                  {tool("trash", t("common.remove"), () => {
                    change({ texts: texts.filter((item) => item !== sticker) });
                    setStickerId(null);
                  })}
                </View>
              ) : texts.length > 0 && !captioning ? (
                <AppText
                  variant="footnote"
                  align="center"
                  style={{ color: "rgba(255,255,255,0.75)" }}
                >
                  {t("chat.photoTextHint")}
                </AppText>
              ) : null}
              {photos.length > 1 && !captioning ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ flexGrow: 0 }}
                  contentContainerStyle={{
                    gap: 8,
                    paddingHorizontal: 16,
                    flexGrow: 1,
                    justifyContent: "center",
                  }}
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
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: 10,
                  paddingHorizontal: 16,
                }}
              >
                <TextInput
                  multiline
                  value={caption}
                  onChangeText={onCaption}
                  onFocus={() => {
                    setStickerId(null);
                    setCaptioning(true);
                  }}
                  onBlur={() => setCaptioning(false)}
                  maxLength={1000}
                  placeholder={t("chat.photoCaption")}
                  placeholderTextColor="rgba(255,255,255,0.55)"
                  accessibilityLabel={t("chat.photoCaption")}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    maxHeight: 110,
                    paddingHorizontal: 18,
                    paddingVertical: 13,
                    borderRadius: 24,
                    backgroundColor: "rgba(255,255,255,0.16)",
                    color: "#FFFFFF",
                    fontSize: 17,
                  }}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void finish("send")}
                  disabled={saving}
                  style={({ pressed }) => ({
                    minHeight: 48,
                    paddingHorizontal: 22,
                    borderRadius: 24,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#FFFFFF",
                    opacity: pressed || saving ? 0.6 : 1,
                  })}
                >
                  <AppText variant="callout" weight="700" style={{ color: "#111111" }}>
                    {count > 1 ? t("chat.sendCount", { count: `${count}` }) : t("chat.photoSend")}
                  </AppText>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>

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
                if (texts.some((item) => item.id === writing.id)) {
                  change({ texts: texts.filter((item) => item.id !== writing.id) });
                }
                setWriting(null);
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
              ...row,
              paddingTop: 12,
              paddingBottom: keyboardShown ? 12 : insets.bottom + 12,
            }}
          >
            {palette(writing.color, (color) => setWriting({ ...writing, color }))}
            {([-1, 1] as const).map((step) => {
              const next = writing.size + step;
              const possible = next >= 0 && next < PHOTO_TEXT_SIZES.length;
              return (
                <Pressable
                  key={step}
                  accessibilityRole="button"
                  accessibilityLabel={t(step < 0 ? "chat.photoSmaller" : "chat.photoLarger")}
                  disabled={!possible}
                  onPress={() => setWriting({ ...writing, size: next })}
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

/** Stickers start large enough to be seen, a little off the middle one after another. */
const newSticker = (text: string, place: number): PhotoText => ({
  ...newText(),
  text,
  sticker: true,
  size: PHOTO_TEXT_SIZES.length - 1,
  scale: 1.3,
  x: 0.5 + (((place + 1) % 3) - 1) * 0.12,
  y: 0.5 + (((place + 1) % 4) - 1) * 0.08,
});

/** How far apart two fingers are, or null with only one down. */
const spread = (touches: { pageX: number; pageY: number }[]) =>
  touches.length < 2
    ? null
    : Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);

/** Drag it where it should be, pinch it to a size, or tap it to change it. */
function PlacedText({
  item,
  frame,
  selected,
  onGrab,
  onMove,
  onEdit,
}: {
  item: PhotoText;
  frame: Size;
  selected: boolean;
  /** It starts to move. */
  onGrab: () => void;
  onMove: (item: PhotoText) => void;
  onEdit: () => void;
}) {
  // The responder has to stay the same while a finger is down.
  const now = useRef({ item, frame, onGrab, onMove, onEdit });
  useEffect(() => {
    now.current = { item, frame, onGrab, onMove, onEdit };
  });
  const from = useRef({ item, dx: 0, dy: 0, spread: null as number | null });
  const moved = useRef(false);
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved.current = false;
        from.current = { item: now.current.item, dx: 0, dy: 0, spread: null };
      },
      onPanResponderMove: ({ nativeEvent }, { dx, dy }) => {
        const wide = spread(nativeEvent.touches);
        if (!moved.current) {
          if (wide === null && Math.hypot(dx, dy) < TAP_DISTANCE) return;
          moved.current = true;
          now.current.onGrab();
        }
        const { item: before, dx: fromX, dy: fromY, spread: fromWide } = from.current;
        // A finger was put down or lifted: go on from here.
        if ((wide === null) !== (fromWide === null)) {
          from.current = { item: now.current.item, dx, dy, spread: wide };
          return;
        }
        now.current.onMove(
          wide !== null && fromWide
            ? resize(before, wide / fromWide)
            : { ...before, ...dragTo(before, dx - fromX, dy - fromY, now.current.frame) },
        );
      },
      onPanResponderRelease: () => {
        if (!moved.current) now.current.onEdit();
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
        style={{
          padding: 10,
          maxWidth: item.sticker ? undefined : "96%",
          borderRadius: 12,
          borderWidth: 2,
          borderColor: selected ? "rgba(255,255,255,0.9)" : "transparent",
        }}
        {...drag.panHandlers}
      >
        <Text allowFontScaling={false} style={letters(item, frame.width)}>
          {item.text}
        </Text>
      </View>
    </View>
  );
}
