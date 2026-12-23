# Status and your sites → STATUS

STATUS answers "is it down, or is it me?". It shows the public status of the services you
rely on, and uptime checks on your own sites. There is no account.

## Check your own sites

Click **`[+add]`** on the panel and paste a URL, for example `https://myapp.example.com`. It is
checked every minute; the panel shows response time and recent history. Click `[x]` to remove
one.

Or in `.env`:

```ini
SITE_1_NAME=MY APP
SITE_1_URL=https://myapp.example.com
SITE_2_NAME=API
SITE_2_URL=https://api.example.com/health
```

## Choose the services to watch

By default STATUS watches Claude, GitHub, Vercel, npm and Cloudflare. To choose your own, add
`status_pages` to `config.json`. Any page hosted by
[Atlassian Statuspage](https://www.atlassian.com/software/statuspage) works. Most of them have a
"Powered by Atlassian Statuspage" footer.

```json
"status_pages": [
  { "name": "OPENAI", "url": "https://status.openai.com" },
  { "name": "STRIPE", "url": "https://www.stripestatus.com" }
]
```

## Problems

| You see | Fix |
|---|---|
| a site shows down but opens in your browser | It may need a login, or block automated requests. Point it at a public health URL. |
| a status page shows `unknown` | It isn't an Atlassian Statuspage. Those are the only kind supported. |
