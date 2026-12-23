# Display

- [CRT mode](#crt-mode)
- [E-ink](#e-ink)
- [Weather on the glass](#weather-on-the-glass)
- [Themes](#themes)
- [Clock styles](#clock-styles)
- [Dithered images](#dithered-images)

## CRT mode

![The LIFE.OS tube](screenshots/crt-rain.jpg)

By default the dashboard runs inside a simulated tube: a WebGL 2 port of the shaders from
[cool-retro-term](https://github.com/Swordfish90/cool-retro-term). You get curved glass, a bezel
with reflections, scanlines, bloom, phosphor afterglow, static, jitter, horizontal-sync wobble,
flicker and the slow glow line, all drawn from a 6×12 pixel font. Clicks and keys work exactly
as on the flat screen, and the pointer is bent through the same curve.

| Key | |
|---|---|
| `C` | CRT on / off |
| `T` / `Shift+T` | next / previous tube |
| `+` / `-` | text size |

**Tubes**: LIFE.OS (the default green), Default Amber, Monochrome Green, Deep Blue, Commodore 64,
Commodore PET, Apple ][, Atari 400 and IBM VGA 8×16, plus the two e-ink panels below.

- With *reduce motion* turned on in your OS, flicker, jitter and crawl are off, and the screen
  only redraws when something changes.
- No WebGL 2? It falls back to the flat screen.
- To tune a tube or add your own, edit `CRT_PRESETS` in `public/crt.js`. The settings run 0–1,
  the same as cool-retro-term's.

## E-ink

![E-ink](screenshots/eink.jpg)

The **E-INK** (paper-white) and **E-INK DARK** tubes aren't tubes at all. They fake an
electrophoretic panel like an e-reader's:

- **Bistable**: nothing moves between updates. There's no glow, flicker or noise, and the screen
  isn't redrawn at all until something changes.
- **16 greys**: every shade is rounded to the 16 levels a real panel can show. Images keep their
  real tones on paper instead of printing as a negative.
- **Slow**: an update takes time, and the next one waits until it's done, so spinners and the
  seconds tick along in steps.
- **Ghosting**: small updates leave a faint trace of what was there before, which builds up
  until the next full refresh wipes it.
- **Paper**: matte grain that never shimmers, and a slightly uneven front light.

**Page-turn flashing** is off by default. Turn it on with `,` → **e-ink flash**, or
`EINK_FLASH=1` in `.env`. With it on, a page change, a zoom or a big change flashes the whole
panel the way a real one does: the old page inverts, goes black, then white, the new page
appears inverted, and then it settles. Small changes get a quick dark pulse.

The e-ink code lives in `public/eink.js`; the timings and ghost strength are at the top.

## Weather on the glass

![Fog on the glass](screenshots/crt-fog.jpg)

In CRT mode, the real weather outside shows up on the front of the tube:

| Outside | On the glass |
|---|---|
| drizzle | a fine mist of tiny beads that come and go |
| rain, showers | bigger drops, plus drops that run down in stop-start jerks leaving a trail of beads; wind slants their paths |
| thunderstorm | heavy rain, and now and then a lightning flash that lights up the glass and bezel |
| fog | condensation that drifts slowly, heaviest at the edges, and blurs and milks the picture behind it |
| humid air (over 80%) | a light haze |
| snow | flakes drifting past in front of the tube |

Every drop is a little lens: it bends and flips the picture behind it. When the weather changes,
the glass fades over to the new look.

`,` → **glass weather** sets it to:
- **live** (the real weather)
- **off**
- one look, always

**strength** is soft, normal or heavy, and **lightning** can be switched off. To try a look
without changing your setting, add `?wx=storm` to the URL, or type `WEATHER.force('storm')` in
the browser console (`WEATHER.force()` goes back).

It's not drawn on the e-ink panels, which can't animate.

## Themes

When the CRT is off, `T` cycles nine colour themes: **phosphor · cyberspace · amber · cyber ·
ice · synth · c64 · lcd · paper**. In CRT mode the tube supplies the colour instead.

## Clock styles

`[style]` on TIME & WEATHER, or `,` → **clock style**. Ten styles are used for the big clock, the
temperature and the coding-time headline: dot matrix, solid pixels, hollow pixels, 7-segment
LCD, original blocks, thin modern, mono, serif, dithered and plain. `1`–`0` previews, `Enter`
or a click picks one, and `Esc` cancels.

## Dithered images

Album art, news photos and your GitHub avatar are real pixel images, not ASCII. They're
pixelated, converted to brightness, put through an 8×8 Bayer threshold mixed with a 2-bit
quantize, and drawn as a two-tone ramp from the theme's background to its ink. Tune it with
`DITHER` in `public/core.js` (`dot` = pixel size, `amount`, `bitDepth`, `contrast`).
