import { alertFailed } from "@/lib/alertNotSaved";
import { translate } from "@/lib/i18n";
import { newId } from "@/lib/outbox";
import { withoutPlace } from "@/lib/preparePhoto";
import { isSharedCosts } from "@/lib/sharedCosts";
import { supabase } from "@/lib/supabase";
import { Linking } from "react-native";

/** Saves a photo where those who share the child, or the cost, can see it, and says where. */
export async function uploadReceipt(childId: string, uri: string): Promise<string> {
  const bytes = await (await fetch((await withoutPlace({ uri })).uri)).arrayBuffer();
  const { data } = await supabase.auth.getSession();
  const folder = isSharedCosts(childId) ? `shared/${data.session?.user.id}` : childId;
  const path = `${folder}/${newId()}.jpg`;
  const { error } = await supabase.storage
    .from("receipts")
    .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return path;
}

export async function openReceipt(path: string) {
  try {
    const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 120);
    if (error || !data?.signedUrl) throw error;
    await Linking.openURL(data.signedUrl);
  } catch {
    alertFailed(translate("expenses.receiptOpenFailed"));
  }
}
