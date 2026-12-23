# Calendar

**Powers:** CALENDAR: what's on now, what's next with a countdown, and the agenda for the next
two weeks. Zoom it (`Z`) for a month grid you can page through.

**You need:** a calendar that can give you an **iCal link**: a private web address ending in
`.ics`, or starting with `webcal://`. Almost every calendar can. There's no login: LIFE.OS just
downloads that link every few minutes.

> An iCal link works like a password: anyone who has it can read that calendar. LIFE.OS keeps it
> in `.env` on your machine and only sends it to your calendar provider. Don't paste it anywhere
> public. If it leaks, most providers let you reset it (see below).

## 1. Get your calendar's iCal link

### Google Calendar

1. Open [calendar.google.com](https://calendar.google.com) on a computer. The phone app can't do this.
2. Click ⚙ → **Settings**.
3. In the left sidebar, under **Settings for my calendars**, click the calendar you want.
4. Scroll to **Integrate calendar** and copy **Secret address in iCal format**. Use this one,
   not the *Public address*, which only works for calendars you've made public.

Work or school accounts: if you don't see the secret address, your admin has turned it off.
To reset a leaked link, use the **Reset** button next to it.

### Outlook / Microsoft 365

1. Open [outlook.live.com/calendar](https://outlook.live.com/calendar) (or your work Outlook on the web).
2. ⚙ **Settings** → **Calendar** → **Shared calendars**.
3. Under **Publish a calendar**, pick the calendar and **Can view all details**, then **Publish**.
4. Copy the **ICS** link (not the HTML one).

Work accounts: publishing may be turned off by your organisation. To stop sharing, click
**Unpublish** in the same place.

### Apple iCloud

1. On [icloud.com/calendar](https://www.icloud.com/calendar), click the share icon next to a calendar.
   In Calendar on a Mac, right-click the calendar → **Share Calendar…** instead.
2. Tick **Public Calendar** and copy the link (it starts with `webcal://`).

"Public" here means anyone *with the link*. It isn't listed anywhere. Untick it to revoke the link.

### Proton Calendar

1. [calendar.proton.me](https://calendar.proton.me) → ⚙ **Settings** → **Calendars** → your calendar → **Share**.
2. Under **Share with anyone**, create a link with **Full view** and copy it.

Delete the link there to revoke it.

### Fastmail

**Settings** → **Calendars** → **Edit & share** on your calendar → tick **iCalendar** under
*Share with the world* (or *Private links*) and copy the `.ics` address.

### Nextcloud

Calendar app → **⋯** next to the calendar → **Share link** → copy the *subscription* link.

### Public calendars (holidays, sports, school terms)

Any public `.ics` works. For example, Google's UK holidays:

```
https://calendar.google.com/calendar/ical/en.uk%23holiday%40group.v.calendar.google.com/public/basic.ics
```

Swap `en.uk` for another region: `en.usa`, `en.malaysia`, `en.japanese`, `en.german` and so on.

## 2. Add it to LIFE.OS

In the dashboard:
- the first one: CALENDAR panel → **[+ connect a calendar]**
- more: **[+cal]** on the CALENDAR panel's border, or `,` → **Calendars** → **[+ add calendar]**

Paste the link (`Ctrl+V`) and press `Enter`. Events appear within a few seconds.

Or edit `.env` and restart:

```
CALENDAR_1_NAME=WORK
CALENDAR_1_URL=https://calendar.google.com/calendar/ical/…/basic.ics
CALENDAR_2_NAME=HOME
CALENDAR_2_URL=webcal://p01-caldav.icloud.com/published/2/…
```

The **name** is a short label shown next to events when you have more than one calendar. Links
added from the dashboard are called `CAL`; rename them in `.env`.

## Check it works

- CALENDAR shows **NOW** / **NEXT** and the coming days. Click an event for its time and location.
- `Z` zooms to the month grid. Use `<` `>` to change month, `Home` for today, and click a day for
  its details.

## Good to know

- **Refresh:** every 5 minutes. A change you make in your calendar can take up to ~10 minutes
  to show, because providers cache their iCal feeds too.
- **What's supported:** timed and all-day events, multi-day events, time zones, and recurring
  events (daily, weekly on chosen days, monthly, yearly, with end dates, counts, exceptions and
  moved occurrences). Cancelled events are hidden.
- **Read-only:** LIFE.OS can't add or change events.

## Problems

| You see | Fix |
|---|---|
| `⚠ CAL: 404` or `401` | the link is wrong or was reset. Copy a fresh one. For Google, make sure it's the **secret** address |
| `⚠ CAL: 403` | your organisation blocks sharing, or a public link was turned off |
| events at the wrong time | check your calendar's time zone in its own settings. LIFE.OS shows times in your computer's time zone |
| an event is missing | events further than two weeks ahead only show in the month view. Very unusual repeat rules (e.g. "the last weekday of the month") may not expand |

## Disconnect

`,` → **Calendars** → `[x]` next to the calendar → `[sure?]`. Or delete its two lines from
`.env`. Then reset or unpublish the link at your provider (see above) if you no longer want it
to work at all.
