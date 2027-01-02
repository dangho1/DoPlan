# The guest page on doplan.se

`https://www.doplan.se/guest/<link>` is what somebody sends to guests who do not
have DoPlan, for a birthday party or anything else in the calendar. The guest
sees what, when and where, says who comes, and can change the answer on the same
phone. [`guest-page.html`](guest-page.html) is that page. It needs no build and
no other files; it talks to the two functions for guests in
[`event_guests.sql`](../supabase/event_guests.sql) and nothing else.

## Publishing it (Next.js on Vercel)

Do this **before** running `event_guests.sql`: the app shows **Invite guests** as
soon as the SQL has been run.

1. Save the file as `public/guest-page.html` in the website's repository.
2. Replace `PASTE_THE_ANON_KEY_HERE` with the public key, the same as
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the app. Never the service role key.
3. Add a rewrite in `next.config`, next to the one for `/invite`:

   ```js
   { source: "/guest/:id", destination: "/guest-page.html" }
   ```

4. Do **not** add `/guest/*` to `/.well-known/apple-app-site-association`. Guests
   answer on the web page also when they have the app.
5. Say in the privacy policy that guests can leave names and allergies, that only
   those who invite see them, and that they are deleted after 30 days.

## Checking it

Open `https://www.doplan.se/guest/abc`: it should say that the invitation is
closed. "Could not be opened" means that the key is missing, or that the SQL has
not been run yet.
