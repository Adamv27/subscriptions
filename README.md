# Subscriptions

A calendar of what you pay for and when, with monthly totals. It's plain JavaScript with no build step, made for a phone's home screen. Supabase handles login and storage.

## Run it

```
python3 -m http.server 5174
```

Open http://localhost:5174. Any static file server works, but `file://` doesn't, because the page uses ES modules.

## Set up

1. **Database:** `supabase/migrations/` creates the `subscriptions` schema. The Supabase project is shared with other apps, so everything stays inside that schema.
2. **API access:** in the Supabase dashboard, add `subscriptions` to the project's exposed schemas (Data API settings). Keep the ones already there. Until then the app says `Invalid schema: subscriptions`.
3. **Hosting:** in the GitHub repo, go to Settings → Pages and deploy from the `main` branch, root folder.
4. **Phone:** open the site, then Share → Add to Home Screen (iPhone) or menu → Install app (Android).
5. **Sign-up emails:** new accounts confirm their email address first. In the Supabase dashboard, add the site's address to Authentication → URL Configuration → Redirect URLs, or the link in the email opens the project's default site instead.

Accounts are shared by every app in the Supabase project, so an existing one from another app works here too.

## How it counts

- The big number is every charge that falls in the month, so a yearly plan counts in full in its month and not in the others. "Left to pay" includes today.
- A subscription repeats from its payment date. One billed on the 31st is charged on the last day of shorter months.
- Set **Ends** when you cancel, and past months keep their history. **Delete** removes it from every month. Changing a price changes past months too.

## Layout

| Path | What it is |
|---|---|
| `js/app.js` | Sign-in, sign-up, calendar, list and editor |
| `js/bubble.js` | Shape and motion of the bubble that opens from a date |
| `js/schedule.js` | Payment dates and totals |
| `js/format.js` | Money, dates and matching names to logos |
| `js/brands.js` | Logos (from [Simple Icons](https://simpleicons.org)). Anything else gets a letter, or an image you upload |
| `js/image.js` | Shrinks an uploaded icon to a small square, which is saved in the subscription's row |
| `js/config.js` | Supabase connection and currency |
| `js/vendor/` | supabase-js, bundled so the app opens offline |
| `sw.js` | Service worker. Add new files to its `SHELL` list |

## Tests

Serve the folder, then open `/tests/` for the date logic and `/tests/ui/?run` for the UI. `/tests/ui/` on its own is the app with sample data and no account.
