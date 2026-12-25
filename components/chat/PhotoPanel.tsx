import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Image } from "expo-image";
import * as MediaLibrary from "expo-media-library";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";

const COLUMNS = 3;
const GAP = 2;
const PAGE = 60;

type PhotoPanelProps = {
  /** The place in line of every picked picture, by its id on the phone. */
  numbers: Map<string, number>;
  /** Everything that waits to be sent. */
  count: number;
  color: string;
  onColor: string;
  busy: boolean;
  onToggle: (asset: MediaLibrary.Asset) => void;
  onAlbums: () => void;
  /** Missing when only files are waiting. */
  onEdit?: () => void;
  onSend: () => void;
};

/** The phone's latest pictures in place of the keyboard. Tap to pick, one or many. */
export function PhotoPanel({
  numbers,
  count,
  color,
  onColor,
  busy,
  onToggle,
  onAlbums,
  onEdit,
  onSend,
}: PhotoPanelProps) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [photos, setPhotos] = useState<MediaLibrary.Asset[] | null>(null);
  const [limited, setLimited] = useState(false);
  const next = useRef<string | undefined>(undefined);
  const loading = useRef(false);
  const atEnd = useRef(false);
  const width = Math.min(windowWidth, 760);
  const tile = (width - GAP * (COLUMNS - 1)) / COLUMNS;

  const load = useCallback(async () => {
    if (loading.current || atEnd.current) return;
    loading.current = true;
    try {
      const page = await MediaLibrary.getAssetsAsync({
        first: PAGE,
        after: next.current,
        mediaType: "photo",
        sortBy: "creationTime",
      });
      next.current = page.endCursor;
      atEnd.current = !page.hasNextPage;
      setPhotos((current) => {
        const known = new Set(current?.map(({ id }) => id));
        return [...(current ?? []), ...page.assets.filter(({ id }) => !known.has(id))];
      });
    } catch {
      atEnd.current = true;
      setPhotos((current) => current ?? []);
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    void MediaLibrary.getPermissionsAsync(false, ["photo"]).then(({ accessPrivileges }) =>
      setLimited(accessPrivileges === "limited"),
    );
    // More pictures were allowed, or a new one was taken.
    const changes = MediaLibrary.addListener(() => {
      next.current = undefined;
      atEnd.current = false;
      setPhotos(null);
      void load();
    });
    return () => changes.remove();
  }, [load]);

  const bigButton = (label: string, onPress: () => void, filled: boolean) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled ? color : colors.surface,
        borderWidth: filled ? 0 : 1,
        borderColor: colors.line,
        opacity: pressed || busy ? 0.7 : 1,
      })}
    >
      <AppText variant="callout" weight="700" style={{ color: filled ? onColor : colors.ink }}>
        {label}
      </AppText>
    </Pressable>
  );

  return (
    <View
      style={{
        height: Math.round(windowHeight * 0.42),
        width,
        alignSelf: "center",
        backgroundColor: colors.canvas,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 44,
          paddingHorizontal: spacing.lg,
        }}
      >
        <AppText variant="callout" weight="700">
          {t("chat.recentPhotos")}
        </AppText>
        <Pressable accessibilityRole="button" onPress={onAlbums} hitSlop={12}>
          <AppText variant="callout" weight="600" style={{ color }}>
            {t("chat.allPhotos")}
          </AppText>
        </Pressable>
      </View>
      {limited ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void MediaLibrary.presentPermissionsPickerAsync(["photo"])}
          style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}
        >
          <AppText variant="footnote" tone="secondary">
            {`${t("chat.photosLimited")} `}
            <AppText variant="footnote" weight="600" style={{ color }}>
              {t("chat.photosShowMore")}
            </AppText>
          </AppText>
        </Pressable>
      ) : null}
      <FlatList
        data={photos ?? []}
        numColumns={COLUMNS}
        keyExtractor={({ id }) => id}
        extraData={numbers}
        onEndReached={() => void load()}
        onEndReachedThreshold={1}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: count > 0 ? 72 : 0 }}
        ListEmptyComponent={
          photos ? (
            <AppText
              variant="callout"
              tone="secondary"
              align="center"
              style={{ padding: spacing.xl }}
            >
              {t("chat.noRecentPhotos")}
            </AppText>
          ) : null
        }
        renderItem={({ item, index }) => {
          const number = numbers.get(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={t("chat.photoNumber", { number: `${index + 1}` })}
              accessibilityState={{ checked: !!number }}
              onPress={() => onToggle(item)}
              style={{ width: tile, height: tile, backgroundColor: colors.surfaceSunken }}
            >
              <Image
                source={{ uri: item.uri }}
                recyclingKey={item.id}
                contentFit="cover"
                style={{ width: tile, height: tile, opacity: number ? 0.45 : 1 }}
              />
              {number ? (
                <View
                  style={{
                    position: "absolute",
                    top: tile / 2 - 16,
                    left: tile / 2 - 16,
                    minWidth: 32,
                    height: 32,
                    borderRadius: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: color,
                  }}
                >
                  <AppText
                    variant="callout"
                    weight="700"
                    maxFontSizeMultiplier={1}
                    style={{ color: onColor }}
                  >
                    {number}
                  </AppText>
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
      {count > 0 ? (
        <View
          style={{
            position: "absolute",
            left: spacing.lg,
            right: spacing.lg,
            bottom: spacing.md,
            flexDirection: "row",
            gap: spacing.md,
          }}
        >
          {onEdit ? bigButton(t("common.edit"), onEdit, false) : null}
          {bigButton(t("chat.sendCount", { count: `${count}` }), onSend, true)}
        </View>
      ) : null}
    </View>
  );
}
