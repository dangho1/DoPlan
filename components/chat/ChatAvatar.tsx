import { Avatar } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

type Props = {
  path?: string | null;
  fallbackUri?: string | null;
  name: string;
  size: number;
  color?: string;
};

export function ChatAvatar({ path, fallbackUri, name, size, color }: Props) {
  const [photo, setPhoto] = useState<{ path: string; uri: string }>();

  useEffect(() => {
    if (!path) return;
    let active = true;
    void supabase.storage
      .from("chat-attachments")
      .createSignedUrl(path, 60 * 60)
      .then(({ data }) => {
        if (active && data) setPhoto({ path, uri: data.signedUrl });
      });
    return () => { active = false; };
  }, [path]);

  return (
    <Avatar
      uri={photo && photo.path === path ? photo.uri : fallbackUri}
      name={name}
      size={size}
      color={color}
    />
  );
}
