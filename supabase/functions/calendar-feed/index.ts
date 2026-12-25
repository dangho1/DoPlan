// DoPlan for Google Calendar, Outlook and Apple's calendar.
//
// Deploy (after running supabase/calendar_links.sql):
//   supabase functions deploy calendar-feed --no-verify-jwt
//
// GET /functions/v1/calendar-feed/<token>.ics. Those calendars cannot sign in,
// so the long random token in the link is the key. The service-role key stays
// here and is provided by Supabase; no other secrets are needed.
//
// feed.js is made from lib/calendar/calendarFeed.ts with
// `npm run build:calendar-feed`. Do not edit it by hand.

import { buildCalendarFeed } from "./feed.js";

const TOKEN = /\/([0-9a-f]{64})\.ics$/;

const plain = (body: string, status: number) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return plain("Method not allowed", 405);
  }
  const token = TOKEN.exec(new URL(request.url).pathname)?.[1];
  if (!token) return plain("Not found", 404);

  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const answer = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/get_calendar_feed`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  if (!answer.ok) {
    // Never the token: logs are read by more people than the link is for.
    console.error("calendar-feed: get_calendar_feed failed", answer.status);
    return plain("Try again later", 503);
  }
  const data = await answer.json();
  if (!data) return plain("Not found", 404);

  return new Response(request.method === "HEAD" ? null : buildCalendarFeed(data, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="doplan.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
});
