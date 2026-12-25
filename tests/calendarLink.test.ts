import assert from "node:assert/strict";
import { test } from "node:test";
import { FEED_NAME } from "../lib/calendar/calendarFeed";
import { calendarLink, isOwnFeed, subscribeLink } from "../lib/calendar/calendarLink";

test("the link that other calendars read", () => {
  const link = calendarLink("https://x.supabase.co/", "abc");
  assert.equal(link, "https://x.supabase.co/functions/v1/calendar-feed/abc.ics");
  assert.equal(subscribeLink(link), "webcal://x.supabase.co/functions/v1/calendar-feed/abc.ics");
});

test("DoPlan does not show its own days twice", () => {
  assert.equal(isOwnFeed({ title: FEED_NAME }), true);
  assert.equal(isOwnFeed({ title: "Hem" }), false);
});
