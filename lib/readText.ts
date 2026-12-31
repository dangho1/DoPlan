import { formatLocalDateKey } from "./calendar/utils";

/** What was written in one go, taken apart: "Fotboll tisdag 17". */
export type ReadText = {
  /** What is left when the day and time are taken out. */
  name: string;
  /** YYYY-MM-DD, the first and the last day. */
  days: { from: string; to: string } | null;
  /** HH:MM */
  start: string | null;
  end: string | null;
  repeat: "weekly" | "biweekly" | null;
};

type Language = "sv" | "en";

const LETTER = "A-Za-zÀ-ÖØ-öø-ÿ0-9";
const BEFORE = `(?<![${LETTER}:./–-])`;
const AFTER = `(?![${LETTER}]|[:./–-][${LETTER}])`;
/** Stands where a day was, as a number after it is then a time. */
const DAY = "\u0001";
const TIME = "\u0002";

const WEEKDAYS: Record<string, number> = {
  söndag: 0, måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
const SHORT: Record<Language, Record<string, number>> = {
  sv: { sön: 0, mån: 1, tis: 2, ons: 3, tors: 4, fre: 5, lör: 6 },
  en: { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 },
};
const MONTHS = ["jan", "feb", "mar", "apr", "ma[jy]", "jun", "jul", "aug", "sep", "o[kc]t", "nov", "dec"];
const MONTH =
  "(jan(?:uar[iy]|uary)?|feb(?:ruari|ruary)?|mars|march|mar|apr(?:il)?|maj|may|jun[ie]?|jul[iy]?|" +
  "aug(?:usti|ust)?|sept?(?:ember)?|o[kc]t(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
/** A number after one of these is not a time. */
const COUNTED =
  "(?:s|sid|sida|sidan|sidor|sidorna|kap|kapitel|klass|åk|årskurs|nr|nummer|rum|p|pages?|chapters?|grade|class|room|no)\\.?";

const one = (words: Record<string, number>) => Object.keys(words).join("|");
const find = (text: string, pattern: string) => new RegExp(pattern, "i").exec(text);
const monthOf = (word: string) =>
  MONTHS.findIndex((month) => new RegExp(`^${month}`, "i").test(word));

const dayAt = (now: Date, ahead: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);

/** The next time that date comes, or null when there is no such day. */
const nextDate = (day: number, month: number, year: string | undefined, now: Date) => {
  const at = (inYear: number) => {
    const date = new Date(inYear, month, day);
    return date.getMonth() === month && date.getDate() === day ? date : null;
  };
  if (year) return at(Number(year));
  const thisYear = at(now.getFullYear());
  return thisYear && thisYear >= dayAt(now, 0) ? thisYear : at(now.getFullYear() + 1);
};

const clock = (hour: number, minute: number) =>
  hour <= 23 && minute <= 59
    ? `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
    : null;

/** "at 5" is in the afternoon; from six on it is what it says. */
const toClock = (hour: string, minute: string | undefined, half: string | undefined) => {
  const value = Number(hour);
  if (half) {
    if (value < 1 || value > 12) return null;
    return clock((value % 12) + (half.toLowerCase() === "pm" ? 12 : 0), Number(minute ?? 0));
  }
  const afternoon = !minute && hour.length === 1 && value >= 1 && value <= 5;
  return clock(afternoon ? value + 12 : value, Number(minute ?? 0));
};

/**
 * Finds the day, the time and how often in what is written, or null when there
 * is none of it. Simple rules, so it leaves alone what could be something else.
 */
export function readText(
  written: string,
  {
    now,
    language,
    times = true,
    repeats = true,
  }: { now: Date; language: Language; /** Off where there is no time to fill in. */ times?: boolean; repeats?: boolean },
): ReadText | null {
  let text = written;
  let from: Date | null = null;
  let to: Date | null = null;
  let weekday: number | null = null;
  let isNext = false;
  let repeat: ReadText["repeat"] = null;

  const take = (match: RegExpExecArray, mark: string) => {
    text = `${text.slice(0, match.index)} ${mark} ${text.slice(match.index + match[0].length)}`;
  };

  // Dates.
  const iso = find(text, `${BEFORE}(\\d{4})-(\\d{2})-(\\d{2})${AFTER}`);
  if (iso) {
    from = nextDate(Number(iso[3]), Number(iso[2]) - 1, iso[1], now);
    if (from) take(iso, DAY);
  }
  if (!from) {
    const named = find(
      text,
      `${BEFORE}(?:den\\s+)?(\\d{1,2})(?::?e|st|nd|rd|th)?(?:\\s*[-–]\\s*(\\d{1,2}))?\\s+${MONTH}(?:\\s+(20\\d\\d))?${AFTER}`,
    );
    if (named) {
      const month = monthOf(named[3]);
      from = nextDate(Number(named[1]), month, named[4], now);
      to = from && named[2] ? nextDate(Number(named[2]), month, String(from.getFullYear()), now) : null;
      if (from && (!named[2] || (to && to > from))) take(named, DAY);
      else from = to = null;
    }
  }
  if (!from && language === "en") {
    const named = find(text, `${BEFORE}${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?${AFTER}`);
    if (named) {
      from = nextDate(Number(named[2]), monthOf(named[1]), undefined, now);
      if (from) take(named, DAY);
    }
  }
  if (!from && language === "sv") {
    const short = find(text, `${BEFORE}(?:den\\s+)?(\\d{1,2})/(\\d{1,2})${AFTER}`);
    if (short && Number(short[2]) >= 1 && Number(short[2]) <= 12) {
      from = nextDate(Number(short[1]), Number(short[2]) - 1, undefined, now);
      if (from) take(short, DAY);
    }
  }
  if (!from) {
    const near = find(
      text,
      `${BEFORE}(?:(i\\s?övermorgon|övermorgon|day after tomorrow)|(i\\s?morgon|i\\s?morrn|tomorrow)|(i\\s?dag|i\\s?kväll|today|tonight))${AFTER}`,
    );
    if (near) {
      from = dayAt(now, near[1] ? 2 : near[2] ? 1 : 0);
      take(near, DAY);
    }
  }

  // Weekdays, also next to a date, which then counts.
  const full = one(WEEKDAYS);
  const short = one(SHORT[language]);
  const often = repeats
    ? find(
        text,
        `${BEFORE}(?:(varannan|every other|every second)|(varje|every))\\s+(${full}|${short})${AFTER}`,
      ) ??
      find(text, `${BEFORE}()(?:på\\s+|on\\s+)?()(${full})(?:ar|s)${AFTER}`)
    : null;
  if (often) {
    weekday = WEEKDAYS[often[3].toLowerCase()] ?? SHORT[language][often[3].toLowerCase()];
    repeat = often[1] ? "biweekly" : "weekly";
    take(often, DAY);
  } else {
    // English short forms are words of their own, so only with a time after them.
    const shortDay = language === "sv" ? short : `(?:${short})(?=\\s+(?:at\\s+)?\\d|\\s*[${DAY}])`;
    const single = find(
      text,
      `(?:${BEFORE}(?:på|on)\\s+)?${BEFORE}(?:(nästa|next)\\s+)?(${full}|${shortDay})${AFTER}`,
    );
    // "varje tisdag" where nothing can repeat: better to leave it as it is.
    const unread = !repeats && find(text, `${BEFORE}(?:varje|varannan|every)(?:\\s+(?:other|second))?\\s+(?:${full}|${short})`);
    if (single && !unread) {
      weekday = WEEKDAYS[single[2].toLowerCase()] ?? SHORT[language][single[2].toLowerCase()];
      isNext = !!single[1];
      take(single, DAY);
    }
  }

  // Times.
  let start: string | null = null;
  let end: string | null = null;
  if (times) {
    const at = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?";
    const until = `(?:\\s*(?:[-–]|till|to|until)\\s*${at})?`;
    const said = "(?:kl\\.?|klockan|at|från|from)";
    const isAmount = "(?!\\s*(?:kr|km|kg|år|min|st|%|:-))";
    const match =
      find(text, `${BEFORE}${said}\\s*${at}${until}${AFTER}`) ??
      find(text, `(?<=${DAY}\\s*,?\\s*)${at}${until}${AFTER}${isAmount}`) ??
      find(text, `(?<!${COUNTED}\\s*)${BEFORE}(\\d{1,2})[:.](\\d{2})\\s*(am|pm)?${until}${AFTER}${isAmount}`) ??
      find(text, `(?<!${COUNTED}\\s*)${BEFORE}(\\d{1,2})()\\s*(am|pm)${until}${AFTER}`) ??
      find(
        text,
        `(?<!${COUNTED}\\s*)${BEFORE}([7-9]|1\\d|2[0-3])()()\\s*[-–]\\s*([89]|1\\d|2[0-3])()()${AFTER}${isAmount}`,
      ) ??
      find(text, `${BEFORE}(\\d{1,2})()(am|pm)?\\s*[-–]\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)${AFTER}`);
    if (match) {
      const first = toClock(match[1], match[2], match[3] || (match[4] ? match[6] : undefined));
      const last = match[4] ? toClock(match[4], match[5], match[6]) : null;
      if (first && (!match[4] || (last && last > first))) {
        start = first;
        end = last;
        take(match, TIME);
      }
    }
  }

  if (!from && weekday !== null) {
    const isOver =
      !!start && start <= `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    let ahead = (weekday - now.getDay() + 7) % 7;
    if (ahead === 0 && isOver) ahead = 7;
    // "Next" is the one in the week after this one, and weeks begin on Monday.
    if (isNext && ahead < 7 && ahead <= (7 - now.getDay()) % 7) ahead += 7;
    from = dayAt(now, ahead);
  }
  if (!from && !start) return null;

  const marks = new RegExp(`[${DAY}${TIME}]`, "g");
  const joining = "på|den|kl\\.?|klockan|från|till|senast|innan|före|on|at|from|by|before|until|due";
  let name = text
    // A word that only led to the day or time goes with it.
    .replace(new RegExp(`(?:${BEFORE}(?:${joining})\\s+)+(?=[${DAY}${TIME}])`, "gi"), "")
    .replace(marks, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/^[\s,.:–-]+|[\s,:–-]+$/g, "");
  if (!name) return null;
  if (!written.trimStart().startsWith(name[0])) name = name[0].toLocaleUpperCase() + name.slice(1);

  return {
    name,
    days: from && { from: formatLocalDateKey(from), to: formatLocalDateKey(to ?? from) },
    start,
    end,
    repeat,
  };
}
