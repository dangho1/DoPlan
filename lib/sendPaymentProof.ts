import { newId } from "@/lib/outbox";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { supabase } from "@/lib/supabase";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

/**
 * Lets the payer pick a picture of the payment, and answers the request in the
 * chat with it. No app can take a picture of another one, so the payer takes it
 * in Swish or the bank. False when none was picked.
 */
export async function sendPaymentProof(userId: string, paymentId: string): Promise<boolean> {
  if (!(await ensurePhotoPermission())) return false;
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  if (picked.canceled || !picked.assets[0]) return false;

  const { data: payment, error: paymentError } = await supabase
    .from("expense_settlements")
    .select("id, request_id, conversation_id")
    .eq("id", paymentId)
    .single();
  if (paymentError) throw paymentError;
  const { data: request, error: requestError } = await supabase
    .from("messages")
    .select("id, sender_id, receiver_id, conversation_id")
    .eq("payment_id", payment.request_id ?? payment.id)
    .limit(1)
    .single();
  if (requestError) throw requestError;

  // A copy, without what the original tells about where it was taken.
  const { uri } = await manipulateAsync(picked.assets[0].uri, [], {
    compress: 0.7,
    format: SaveFormat.JPEG,
  });
  const bytes = await (await fetch(uri)).arrayBuffer();
  const name = `payment-${newId()}.jpg`;
  const path = `${request.conversation_id}/${name}`;
  const { error: uploadError } = await supabase.storage
    .from("chat-attachments")
    .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (uploadError) throw uploadError;

  const { error } = await supabase.from("messages").insert({
    id: newId(),
    sender_id: userId,
    // Only a chat between two has a receiver.
    receiver_id: request.receiver_id ? request.sender_id : null,
    content: "",
    attachment_url: path,
    attachment_type: "image/jpeg",
    attachment_name: name,
    reply_to_id: request.id,
    read: false,
    conversation_id: request.conversation_id,
  });
  if (error) throw error;
  return true;
}
