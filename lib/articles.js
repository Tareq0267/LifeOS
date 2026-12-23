'use strict';
/* News summaries without AI:
   1. the publisher's own summary inside the RSS item (<description>/<summary>)
   2. the article page's own preview tags (og:description, twitter:description, description)
   Only URLs that came from the feed may be fetched, and only their images may be proxied. */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è', aacute: 'á', uuml: 'ü', ouml: 'ö', auml: 'ä' };

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}

/** html → plain paragraphs */
function htmlToParagraphs(html) {
  let s = String(html || '').replace(/<!\[CDATA\[|\]\]>/g, '');
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);            // entity-escaped html (lobsters, dev.to)
  s = s.replace(/<(script|style|figcaption|iframe|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/h\d|\/li|\/blockquote)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(s).split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p && !/^(comments|read more|continue reading|\[…\]|…)$/i.test(p) && !/appeared first on/i.test(p));
}

/** first sentences up to ~max chars, cut on a sentence boundary */
function summarize(paragraphs, title, max = 700) {
  const out = [];
  let len = 0;
  for (const p of paragraphs) {
    if (title && p.toLowerCase() === title.toLowerCase()) continue;
    if (len + p.length <= max) { out.push(p); len += p.length; continue; }
    if (!out.length) {
      const cut = p.slice(0, max);
      const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
      out.push(end > max * 0.4 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…');
    }
    break;
  }
  return out;
}

const attr = (tag, name) => (tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i')) || tag.match(new RegExp(`${name}\\s*=\\s*'([^']*)'`, 'i')) || [])[1];

/** summary, image and author from one RSS/Atom item block */
function rssExtras(block, title) {
  const pick = (re) => (block.match(re) || [])[1] || '';
  const summaryRaw = pick(/<(?:description|summary)[^>]*>([\s\S]*?)<\/(?:description|summary)>/i);
  const contentRaw = pick(/<(?:content:encoded|content)[^>]*>([\s\S]*?)<\/(?:content:encoded|content)>/i);
  let paras = htmlToParagraphs(summaryRaw);
  if (paras.join(' ').length < 80 && contentRaw) paras = htmlToParagraphs(contentRaw);
  const summary = summarize(paras, title);

  let image = attr(pick(/(<media:content[^>]*medium="image"[^>]*>)/i) || pick(/(<media:content[^>]*>)/i), 'url')
    || attr(pick(/(<media:thumbnail[^>]*>)/i), 'url')
    || (/image\//i.test(pick(/(<enclosure[^>]*>)/i)) ? attr(pick(/(<enclosure[^>]*>)/i), 'url') : '')
    || attr((decodeEntities(contentRaw + summaryRaw).match(/<img[^>]*>/i) || [''])[0], 'src');
  image = image ? decodeEntities(image) : null;
  if (image && !/^https:\/\//i.test(image)) image = null;

  const author = htmlToParagraphs(pick(/<(?:dc:creator|author)[^>]*>([\s\S]*?)<\/(?:dc:creator|author)>/i)).join(' ').replace(/^.*?<name>|<\/name>.*$/g, '');
  const comments = decodeEntities(pick(/<comments>([\s\S]*?)<\/comments>/i)).trim() || null;
  return { summary, image, author: author.replace(/^\S+\.\S+ by /, '').slice(0, 60) || null, comments };   // lobsters: "example.com by user"
}

/* ── allowlists, refreshed whenever the feed is rebuilt ── */
const feedUrls = new Set();
const imageUrls = new Set();
function registerItems(items) {
  feedUrls.clear();
  for (const it of items) {
    if (it.url) feedUrls.add(it.url);
    if (it.discuss) feedUrls.add(it.discuss);
    if (it.image) imageUrls.add(it.image);
  }
}
const imageAllowed = (u) => imageUrls.has(u);

/* ── option 2: the page's own preview tags ── */
const metaCache = new Map();   // url -> { at, val }

async function readHead(url) {
  const r = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(9000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36 life-dashboard',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  if (!r.ok) throw new Error(`${r.status}`);
  if (!/html/i.test(r.headers.get('content-type') || '')) return { html: '', finalUrl: r.url };
  // read just enough to get past </head>
  const reader = r.body.getReader();
  let html = '', bytes = 0;
  const dec = new TextDecoder();
  while (bytes < 800000) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  try { reader.cancel(); } catch {}
  return { html, finalUrl: r.url };
}

async function pageMeta(url) {
  if (!feedUrls.has(url)) return { error: 'not a feed link' };
  const hit = metaCache.get(url);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.val;
  let val;
  try {
    const { html, finalUrl } = await readHead(url);
    const metas = {};
    for (const tag of html.match(/<meta[^>]+>/gi) || []) {
      const key = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
      const content = attr(tag, 'content');
      if (key && content && !metas[key]) metas[key] = decodeEntities(content).replace(/\s+/g, ' ').trim();
    }
    const abs = (u) => { try { return new URL(u, finalUrl).href; } catch { return null; } };
    let image = metas['og:image'] || metas['og:image:url'] || metas['twitter:image'] || metas['twitter:image:src'] || null;
    image = image ? abs(image) : null;
    if (image && !/^https:\/\//i.test(image)) image = null;
    if (image) imageUrls.add(image);
    const description = metas['og:description'] || metas['twitter:description'] || metas['description'] || '';
    val = {
      description: description.length > 900 ? description.slice(0, 900).replace(/\s+\S*$/, '') + '…' : description,
      image,
      site: metas['og:site_name'] || new URL(finalUrl).hostname.replace(/^www\./, ''),
      author: metas['author'] || metas['article:author'] || null,
      published: metas['article:published_time'] || null,
      title: metas['og:title'] || null,
    };
  } catch (e) {
    val = { error: `couldn't read the page (${e.message})` };
  }
  metaCache.set(url, { at: Date.now(), val });
  if (metaCache.size > 300) metaCache.delete(metaCache.keys().next().value);
  return val;
}

module.exports = { rssExtras, registerItems, imageAllowed, pageMeta, htmlToParagraphs, summarize, decodeEntities };
