/**
 * The number Swish knows a private person by, or null when it is not a Swedish
 * mobile number. One without a country code is only trusted in Sweden: an
 * Australian landline can look just the same.
 */
export function swishNumber(phone: string | null | undefined, inSweden: boolean): string | null {
  const digits = (phone ?? "").replace("(0)", "").replace(/[^\d+]/g, "");
  const abroad = digits.match(/^(?:\+|00)46(7[02369]\d{7})$/);
  if (abroad) return `0${abroad[1]}`;
  return inSweden && /^07[02369]\d{7}$/.test(digits) ? digits : null;
}

/** A number from another country: whoever has it cannot get money with Swish. */
export const isForeignNumber = (phone: string | null | undefined) =>
  /^(?:\+|00)(?!46)/.test((phone ?? "").replace(/[^\d+]/g, ""));

/**
 * Opens Swish with everything filled in and locked, as in Swish's own guide:
 * https://developer.swish.nu/documentation/guides/generate-qr-codes
 * The payer still approves it there.
 */
export function swishUrl({
  number,
  amount,
  message,
}: {
  number: string;
  amount: number;
  message: string;
}): string {
  const text = message
    // Swish takes å, ä and ö, but no other letters with accents.
    .replace(/[^\x00-\x7FÅÄÖåäö]/g, (letter) => letter.normalize("NFD")[0])
    .replace(/[^0-9A-Za-zÅÄÖåäö .,:;?!()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50);
  const sum = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return `https://app.swish.nu/1/p/sw/?sw=46${number.replace(/^0/, "")}&amt=${sum}&msg=${encodeURIComponent(text)}`;
}
