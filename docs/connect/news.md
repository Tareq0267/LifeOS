# News feeds → FOR YOU

FOR YOU mixes Hacker News, GitHub trending and RSS feeds into one list. There is no account.
It works out of the box with a set of tech and world news feeds.

## Use your own feeds

Edit `news_feeds` in `config.json`. Any RSS or Atom feed works:

```json
"news_feeds": [
  { "name": "HN", "group": "DEV", "type": "hn" },
  { "name": "TRENDING", "group": "DEV", "type": "gh-trending", "language": "go" },
  { "name": "MY-BLOG", "group": "READING", "type": "rss", "url": "https://example.com/feed.xml" }
]
```

- `group` becomes a filter; press `f` on the panel to cycle through them.
- To find a site's feed, look for an RSS icon, or try `/feed`, `/rss` or `/atom.xml` after its
  address.

Restart after editing (`npm stop`, `npm start`). See [configuration](../configuration.md#news_feeds)
for every field.

## Reading

Press `j`/`k` to move and `o` to open a story in the reader. The reader shows the
publisher's own summary and a link to the full article.

## Problems

| You see | Fix |
|---|---|
| a feed never shows | Open its URL in a browser. If you don't see XML, it isn't a feed. |
| Reddit feeds are empty | Reddit blocks RSS without a login. It can't be used. |
