import { Button } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { openReceipt } from "@/lib/receipts";
import * as ImagePicker from "expo-image-picker";
import React from "react";
import { Image, View } from "react-native";

/** Where it is saved, or a photo on the phone until then. */
export type Receipt = { path: string } | { uri: string };

/** Attaches a photo of a receipt: the same wherever a cost is filled in. */
export function ReceiptField({
  value,
  onChange,
  canPick,
}: {
  value: Receipt | null;
  onChange: (value: Receipt | null) => void;
  /** Asked before the photos open, which are part of Pro. */
  canPick: () => boolean;
}) {
  const { t } = useLanguage();
  const { radius, spacing } = useTheme();

  const pick = async () => {
    if (!canPick()) return;
    if (!(await ensurePhotoPermission())) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.6,
    });
    if (!result.canceled && result.assets[0]) onChange({ uri: result.assets[0].uri });
  };

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
      <Button
        label={t(value ? "expenses.replaceReceipt" : "expenses.attachReceipt")}
        variant="secondary"
        size="sm"
        icon="camera-outline"
        onPress={() => void pick()}
      />
      {value && "uri" in value ? (
        <Image
          source={{ uri: value.uri }}
          style={{ width: 40, height: 40, borderRadius: radius.sm }}
        />
      ) : null}
      {value && "path" in value ? (
        <Button
          label={t("expenses.view")}
          variant="ghost"
          size="sm"
          onPress={() => void openReceipt(value.path)}
        />
      ) : null}
      {value ? (
        <Button
          label={t("common.remove")}
          variant="ghost"
          size="sm"
          onPress={() => onChange(null)}
        />
      ) : null}
    </View>
  );
}
