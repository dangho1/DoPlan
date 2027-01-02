import React from "react";
import { useTheme } from "@/hooks/useTheme";
import { splitLinks } from "@/lib/links";
import { openLink } from "@/lib/openLink";
import { AppText } from "./AppText";

/** Text that somebody wrote, where links can be tapped. */
export function LinkedText({
  text,
  linkColor,
  onLongPress,
  ...rest
}: Omit<React.ComponentProps<typeof AppText>, "children"> & {
  text: string;
  linkColor?: string;
}) {
  const { colors } = useTheme();
  return (
    <AppText {...rest}>
      {splitLinks(text).map((part, index) =>
        part.url ? (
          <AppText
            key={index}
            variant={rest.variant}
            accessibilityRole="link"
            onPress={() => openLink(part.url!)}
            // A link takes the touch from what it is in, so holding it is passed on.
            onLongPress={onLongPress}
            style={{ color: linkColor ?? colors.primary, textDecorationLine: "underline" }}
          >
            {part.text}
          </AppText>
        ) : (
          part.text
        ),
      )}
    </AppText>
  );
}
