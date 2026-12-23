# Weather and clocks → TIME & WEATHER

No account needed. Weather comes from [Open-Meteo](https://open-meteo.com), which is free and
needs no key. The weather also drives the rain, fog and snow on the CRT glass
([display](../display.md)).

## Set your city

**From the dashboard:** if the weather line shows an error, click **`[city]`**. You can also
set it at any time with `,` → weather city.

**Or in `.env`:**

```ini
WEATHER_CITY=Lisbon
```

Any city name works. If two places share a name, add the country (`Paris, US`). If you leave it
blank, LIFE.OS uses the city of your computer's timezone.

## Add world clocks

Click **`[+]`** on the panel and type an
[IANA timezone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), such as
`Asia/Tokyo` or `America/Chicago`. Click a clock twice to remove it.

To rename clocks or change their order, edit `clocks` in `config.json`:

```json
"clocks": [
  { "name": "HOME", "tz": "Europe/Lisbon" },
  { "name": "TEAM", "tz": "America/New_York" }
]
```

## Where things are stored

`WEATHER_CITY` goes in `.env`, and clocks in `config.json`. Only the city name is sent, to
Open-Meteo.

## Problems

| You see | Fix |
|---|---|
| `weather: city not found` | Try the English name, or add the country. |
| wrong city with a blank setting | Set `WEATHER_CITY` yourself. |
| `[+]` won't add a clock | That timezone name is not valid. Copy one from the list above. |
