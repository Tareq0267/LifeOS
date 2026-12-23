/* ══════════════════════════════════════════════════════════════
   LIFE.OS — E-INK mode

   Not a tube at all: a paper-white (or dark-mode) electrophoretic panel. It plugs into
   crt.js, which turns the character grid into pixels and owns the WebGL plumbing;
   everything about how an e-ink panel *behaves* lives here.

   What a real panel does, faked:
     bistable    nothing moves between updates: no glow, flicker or noise, and no redraw at all
     16 greys    every value is quantised to the levels a panel can hold
     slow        a refresh takes time and the controller won't start another until it's done
     partial     small changes update only the changed pixels, fast, with a dark pulse
                 (like the DU waveform) — and leave a faint ghost of what was there
     full        a page turn (or a big change) flashes the whole panel like GC16: the old
                 picture inverts, goes black, white, the new one appears inverted, then
                 settles. This is also what clears the ghosting.
     paper       matte grain that never shimmers, a slightly uneven front light
   The flashing (full and partial) is off unless .env has EINK_FLASH=1.
   ══════════════════════════════════════════════════════════════ */
'use strict';

const EINK = (() => {
  /* bg = paper, font = ink. The remaining fields only keep crt.js's tube maths happy. */
  const tube = { frame: '#cdcdcd', ambientLight: 0, bloom: 0, brightness: 0.5, burnIn: 0, chroma: 0, contrast: 0.55, flickering: 0, glowingLine: 0, horizontalSync: 0, jitter: 0, raster: 4, rgbShift: 0, saturation: 0, curvature: 0, radius: 0, noise: 0, margin: 0.1, frameSize: 0, shine: 0 };
  const presets = [
    { name: 'E-INK', eink: true, bg: '#e6e3d9', font: '#1d1d1b', ...tube },
    { name: 'E-INK DARK', eink: true, bg: '#141413', font: '#d6d3ca', ...tube },
  ];

  const PARTIAL_MS = 220, FULL_MS = 620, MIN_GAP = 260;
  /* the flashing is opt-in: EINK_FLASH=1 in .env, or settings → e-ink flash. Off, updates simply appear. */
  const opts = { flash: false };
  api('/api/config').then((c) => { opts.flash = /^(1|true|on|yes)$/i.test(String(c.eink_flash || '').trim()); }).catch(() => {});
  /** settings toggle: takes effect now, and is written to .env so it sticks */
  function toggleFlash() {
    opts.flash = !opts.flash;
    post('/api/config', { op: 'set', key: 'eink_flash', value: opts.flash ? '1' : '' })
      .then((r) => say(r.ok ? `e-ink flash ${opts.flash ? 'on' : 'off'}` : r.error)).catch(() => say('could not reach the server'));
  }
  const GHOST = { light: 0.08, dark: 0.12 };          // dark mode shows its ghosts more

  /* fragment shaders, compiled by crt.js with its shared header (uv, grey, rand2…) */
  const shaders = {
    mixt: `uniform sampler2D a, b; uniform float w; void main(){ o=vec4(mix(texture(a,uv).rgb,texture(b,uv).rgb,w),1.0); }`,
    /* values are "ink amount" 0..1.
       mode 0 settled · 1 partial: changed pixels pulse dark, land on pure black/white, settle to grey
       · 2 full: old inverted, black, white, new inverted, new */
    eink: `uniform sampler2D cur, prev, ghost; uniform vec3 paper, inkc; uniform vec2 vres, view;
uniform float t, mode, ghostAmt;
float level(sampler2D s, vec2 c){ float g=grey(texture(s,(floor(c*vres)+0.5)/vres).rgb); return floor(g*15.0+0.5)/15.0; }
void main(){
  vec3 dark=min(paper,inkc), lite=max(paper,inkc);
  float vc=level(cur,uv), vp=level(prev,uv), vg=level(ghost,uv);
  float jit=(rand2(floor(uv*view/2.0))-0.5)*0.06;           // particles don't all move in lockstep
  float tt=t+jit;
  vec3 col;
  if(mode>1.5){
    vec3 oldc=mix(paper,inkc,vp), newc=mix(paper,inkc,vc);
    col= tt<0.16 ? dark+lite-oldc : tt<0.36 ? dark : tt<0.56 ? lite : tt<0.70 ? dark+lite-newc : newc;
  } else {
    float v=mix(vc,vg,ghostAmt);
    if(mode>0.5 && abs(vc-vp)>0.02){
      v= tt<0.30 ? mix(vp,1.0,0.6) : tt<0.62 ? step(0.5,vc) : v;
      col= tt<0.30 ? mix(mix(paper,inkc,vp),dark,0.55) : mix(paper,inkc,v);
    } else col=mix(paper,inkc,v);
  }
  // matte paper: fixed grain (it never shimmers) and a slightly uneven front light
  float grain=(rand2(floor(uv*view))-0.5)*0.035+(rand2(floor(uv*view/7.0))-0.5)*0.02;
  vec2 e=uv-0.5; float light=1.0-dot(e,e)*0.12;
  o=vec4(clamp(col*light+grain*(0.4+0.6*grey(col)),0.0,1.0),1.0);
}`,
  };

  const lum = (h) => { const [r, g, b] = hexRGB(h); return r * 0.21 + g * 0.72 + b * 0.07; };
  /** light paper with dark ink (vs dark mode) */
  const paperLight = (p) => lum(p.bg) > lum(p.font);

  /** the source canvas holds "how much ink". On light paper a photo's light parts must stay
      paper, so dithered images are inverted there instead of printing as a negative. */
  function fixImage(ctx, p, x, y, w, h) {
    if (!paperLight(p)) return;
    ctx.save(); ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  /** one panel's refresh state, driven by crt.js. `g` gives access to the renderer:
      gl, pass(), target(), fbo, tex, comp, preset(), size(), still() */
  function create(g) {
    const E = { mode: 0, start: 0, dur: 0, full: true, at: 0 };
    const rgb = (h) => hexRGB(h).map((v) => v / 255);

    return {
      /** (re)allocate the panel's memory; a new layout gets a clean full refresh */
      alloc() {
        const { vw, vh } = g.size();
        g.target('prev', vw, vh); g.target('ghostA', vw, vh); g.target('ghostB', vw, vh);
        E.full = true;
      },
      /** false while the controller is mid-refresh: the caller catches up next frame */
      ready() {
        const now = performance.now();
        return !(E.mode && now - E.start < E.dur) && now - E.at >= MIN_GAP;
      },
      /** push the new picture; `big` = most of the screen changed, so do a full refresh */
      upload(big) {
        const { gl, fbo, tex } = g;
        const full = E.full || big;
        E.full = false;
        if (!full) {                                     // the old picture lingers
          g.pass('mixt', fbo.ghostB, { a: fbo.ghostA.t, b: tex.src, w: 0.5 });
          [fbo.ghostA, fbo.ghostB] = [fbo.ghostB, fbo.ghostA];
        }
        g.pass('copy', fbo.prev, { src: tex.src });
        gl.bindTexture(gl.TEXTURE_2D, tex.src);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.comp);
        if (full) g.pass('copy', fbo.ghostA, { src: tex.src });    // wiped clean
        E.mode = g.still() || !opts.flash ? 0 : full ? 2 : 1;
        E.dur = full ? FULL_MS : PARTIAL_MS;
        E.start = E.at = performance.now();
      },
      /** ask for a full refresh on the next update (page turns) */
      flash() { E.full = true; },
      /** true while a refresh is animating, so the renderer keeps drawing frames */
      get busy() { return E.mode !== 0; },
      draw() {
        const p = g.preset(), { vw, vh, cw, ch } = g.size(), { fbo, tex } = g;
        const t = E.mode ? clamp((performance.now() - E.start) / E.dur, 0, 1) : 1;
        g.pass('eink', null, { cur: tex.src, prev: fbo.prev.t, ghost: fbo.ghostA.t, paper: rgb(p.bg), inkc: rgb(p.font),
          vres: [vw, vh], view: [cw, ch], t, mode: E.mode, ghostAmt: paperLight(p) ? GHOST.light : GHOST.dark });
        if (E.mode && t >= 1) E.mode = 0;
      },
    };
  }

  return { presets, shaders, fixImage, create, toggleFlash, get flash() { return opts.flash; } };
})();
