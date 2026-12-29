# The invite page on doplan.se

`https://www.doplan.se/invite/<code>` is what a parent sends to the other one.
With the app installed it opens the app. Without it, it is a web page, and
[`invite-page.html`](invite-page.html) is that page, ready to be published. It
needs no build, no server and no other files.

The page it replaces is in English only, tells people to sign in "with the
invited address" (wrong for a code), and does not copy the link.

What the new one does:

- Shows Swedish or English after the language of the phone. Another language is
  added in `TEXTS`.
- Copies the link when **Download DoPlan** is tapped. An iPhone forgets which
  link led to the App Store, so the first screen of the app shows a paste button
  when there is a link to paste (`components/PasteInvite.tsx`), and opens the
  invite once there is an account.
- Shows the code, for when that does not work.

## Publishing it (Next.js on Vercel)

1. Save the file as `public/invite-page.html` in the website's repository.
2. Remove the page that answers `/invite/[id]` today.
3. Add a rewrite in `next.config`:

   ```js
   async rewrites() {
     return [{ source: "/invite/:id", destination: "/invite-page.html" }];
   }
   ```

Leave `/.well-known/apple-app-site-association` as it is: it has `/invite/*`
already. The app has to be built with `APP_LINK_HOST=www.doplan.se` for the link
to open it directly (see [auth-redirects.md](auth-redirects.md)).

## Checking it

Open `https://www.doplan.se/invite/ABC123` on a phone in Swedish and on one in
English. Tap **Download DoPlan** and paste in Notes: it should be that address.
