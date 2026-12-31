import { getLanguage } from "@/lib/i18n";
import { readText, type ReadText } from "@/lib/readText";
import { useEffect, useRef, useState } from "react";

const whatItSays = ({ name: _, ...rest }: ReadText) => JSON.stringify(rest);

/**
 * Fills in the day and time from what is written in the name: "Fotboll tisdag
 * 17". The fields below follow while one writes, so it is seen and can be
 * changed there, and `dismiss` puts back what they were.
 */
export function useReadText<Values>({
  values,
  apply,
  times,
  repeats,
}: {
  /** What the fields say now. */
  values: Values;
  /** Fills them in, from `before` where nothing was read. */
  apply: (read: ReadText | null, before: Values) => void;
  times?: boolean;
  repeats?: boolean;
}) {
  const [read, setShown] = useState<ReadText | null>(null);
  // Several letters can come before the page is drawn again, so what the last
  // one led to is kept here and not only in the state.
  const latest = useRef<ReadText | null>(null);
  const off = useRef(false);
  const before = useRef(values);
  const isDrawn = useRef(true);
  useEffect(() => {
    isDrawn.current = true;
  });

  const setRead = (next: ReadText | null) => {
    latest.current = next;
    setShown(next);
  };
  const fillIn = (next: ReadText | null) => {
    isDrawn.current = false;
    apply(next, before.current);
  };
  return {
    read,
    onChangeText: (text: string) => {
      // Empty again is a new start.
      if (!text) off.current = false;
      const next = off.current
        ? null
        : readText(text, { now: new Date(), language: getLanguage(), times, repeats });
      const last = latest.current;
      if (!last && isDrawn.current) before.current = values;
      // What was changed by hand since stays, until something else is written.
      if ((last && whatItSays(last)) !== (next && whatItSays(next))) fillIn(next);
      setRead(next);
    },
    /** It was only a name. */
    dismiss: () => {
      fillIn(null);
      setRead(null);
      off.current = true;
    },
    /** Leaves the fields as they are. */
    forget: () => {
      setRead(null);
      off.current = false;
    },
  };
}
