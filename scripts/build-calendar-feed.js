// Puts lib/calendar/calendarFeed.ts and all it imports in one file, which the
// Edge Function `calendar-feed` can run. `npm test` fails when it is out of date.
const { buildSync } = require("esbuild");
const path = require("path");

const root = path.join(__dirname, "..");
const options = {
  absWorkingDir: root,
  entryPoints: ["lib/calendar/calendarFeed.ts"],
  outfile: "supabase/functions/calendar-feed/feed.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  charset: "utf8",
  banner: { js: "// Made by `npm run build:calendar-feed`. Do not edit.\n/* eslint-disable */" },
};

module.exports = { options };
if (require.main === module) buildSync(options);
