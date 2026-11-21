import React, { useEffect, useState } from "react";
import { Image, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { AppText } from "./AppText";

interface AvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
  color?: string;
  ring?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Avatar({ uri, name, size = 48, color, ring = false, style }: AvatarProps) {
  const { colors } = useTheme();
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [uri]);

  const initials = (name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  const showImage = !!uri && !imageFailed;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color ?? colors.surfaceSunken,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderWidth: ring ? 2 : 0,
          borderColor: colors.surface,
        },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          onError={() => setImageFailed(true)}
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <AppText
          weight="700"
          style={{
            fontSize: size * 0.36,
            color: color ? "#FFFFFF" : colors.inkSecondary,
          }}
        >
          {initials || "?"}
        </AppText>
      )}
    </View>
  );
}
