/* ══════════════════════════════════════════════════════════════
   LIFE.OS — weather on the glass

   The real weather outside, on the front of the CRT tube:
     drizzle     a fine mist of tiny beads that come and go
     rain        bigger drops, and some that slide down in stick-slip jerks with a beaded trail
     showers     more of everything; wind slants the paths
     thunder     heavy rain plus the odd lightning flash lighting up glass and bezel
     fog / humid condensation haze, cleared where drops run through it
     snow        flakes drifting past in front of the glass
   Every drop is a little lens: it refracts (and flips) the picture behind it.

   It reads the TIME & WEATHER panel's data (D.CLOCK). Settings (APPEARANCE → glass weather)
   pick live / off / a fixed look, the strength, and whether lightning flashes; they're kept
   in localStorage. For a quick try without changing them: ?wx=storm in the URL, or
   WEATHER.force('storm') in the console (WEATHER.force() goes back to the setting).
   ══════════════════════════════════════════════════════════════ */
'use strict';

const WEATHER = (() => {
  const LOOKS = {
    clear:   { rain: 0, fog: 0, snow: 0, storm: 0 },
    drizzle: { rain: 0.3, fog: 0.15, snow: 0, storm: 0 },
    rain:    { rain: 0.65, fog: 0.1, snow: 0, storm: 0 },
    showers: { rain: 0.9, fog: 0.1, snow: 0, storm: 0 },
    storm:   { rain: 1, fog: 0.15, snow: 0, storm: 1 },
    fog:     { rain: 0, fog: 0.55, snow: 0, storm: 0 },
    snow:    { rain: 0, fog: 0.2, snow: 0.8, storm: 0 },
  };
  /** WMO weather code → a look, with intensity inside the family */
  function fromCode(code) {
    const c = +code;
    if (c >= 95) return LOOKS.storm;
    if (c >= 85) return { ...LOOKS.snow, snow: c === 86 ? 1 : 0.6 };
    if (c >= 80) return { ...LOOKS.showers, rain: [0.7, 0.85, 1][c - 80] || 0.85 };
    if (c >= 71 && c <= 77) return { ...LOOKS.snow, snow: c === 75 ? 1 : c === 73 ? 0.7 : 0.45 };
    if (c >= 61 && c <= 67) return { ...LOOKS.rain, rain: c === 65 || c === 67 ? 0.85 : c === 63 ? 0.65 : 0.5 };
    if (c >= 51 && c <= 57) return { ...LOOKS.drizzle, rain: c === 55 || c === 57 ? 0.4 : c === 53 ? 0.32 : 0.22 };
    if (c === 45 || c === 48) return LOOKS.fog;
    return LOOKS.clear;
  }

  /* settings, kept in the browser */
  const MODES = ['live', 'off', 'drizzle', 'rain', 'showers', 'storm', 'fog', 'snow'];
  const STRENGTHS = [['soft', 0.6], ['normal', 1], ['heavy', 1.5]];
  const pref = { mode: 'live', strength: 1, lightning: true };
  try {
    const saved = JSON.parse(localStorage.getItem('lifeos.glass') || '{}');
    if (MODES.includes(saved.mode)) pref.mode = saved.mode;
    if (STRENGTHS[saved.strength]) pref.strength = saved.strength;
    if (typeof saved.lightning === 'boolean') pref.lightning = saved.lightning;
  } catch {}
  const store = () => { try { localStorage.setItem('lifeos.glass', JSON.stringify(pref)); } catch {} };

  let forced = new URLSearchParams(location.search).get('wx');     // a one-off override, not saved
  if (forced && !LOOKS[forced]) forced = null;
  function force(name) {
    forced = LOOKS[name] ? name : null;
    say(forced ? `glass: ${forced}` : `glass: ${pref.mode}`);
  }
  function cycleMode(dir) {
    forced = null;
    pref.mode = MODES[(MODES.indexOf(pref.mode) + dir + MODES.length) % MODES.length]; store();
    say(pref.mode === 'live' ? 'glass weather: the real weather outside' : pref.mode === 'off' ? 'glass weather off' : `glass weather: always ${pref.mode}`);
  }
  function cycleStrength(dir) {
    pref.strength = clamp(pref.strength + dir, 0, STRENGTHS.length - 1); store();
    say('glass weather: ' + STRENGTHS[pref.strength][0]);
  }
  function toggleLightning() { pref.lightning = !pref.lightning; store(); say(pref.lightning ? 'lightning on' : 'lightning off'); }

  /* what's on the glass now, eased so a change of weather fades in rather than pops */
  const cur = { rain: 0, fog: 0, snow: 0, storm: 0, wind: 0 };
  let last = 0, flash = 0, nextFlash = 0, flashAt = 0;
  function target() {
    const t = look(), k = STRENGTHS[pref.strength][1];
    return { ...t, rain: t.rain * k, fog: Math.min(1, t.fog * k), snow: Math.min(1, t.snow * k) };
  }
  function look() {
    const name = forced || (pref.mode !== 'live' ? pref.mode : null);
    if (name === 'off') return { ...LOOKS.clear, wind: 0 };
    if (name) return { ...LOOKS[name], wind: name === 'storm' ? 0.6 : 0.2 };
    const d = typeof D !== 'undefined' && D.CLOCK && D.CLOCK.now;
    if (!d) return { ...LOOKS.clear, wind: 0 };
    const wx = fromCode(d.code);
    // muggy air fogs the glass a little even when it's dry
    const humid = clamp((d.humidity - 80) / 20, 0, 1) * 0.25;
    return { ...wx, fog: Math.max(wx.fog, humid), wind: clamp((d.wind || 0) / 35, 0, 1) * (d.code >= 95 ? 1 : 0.7) };
  }

  /** uniforms for the tube's last pass. `now` in seconds */
  function uniforms(now, still, W, H) {
    const dt = clamp(now - (last || now), 0, 0.5); last = now;
    const t = target();
    for (const k in cur) cur[k] += (t[k] - cur[k]) * (1 - Math.exp(-dt / 2.5));
    // lightning: a double flicker every few seconds while it storms
    if (cur.storm > 0.5 && !still && pref.lightning) {
      if (!nextFlash) nextFlash = now + 3 + Math.random() * 6;
      if (now >= nextFlash) { flashAt = now; nextFlash = now + 4 + Math.random() * 12; }
      const a = now - flashAt;
      flash = a < 0.06 ? 1 : a < 0.12 ? 0.25 : a < 0.2 ? 0.8 : Math.max(0, 0.8 - (a - 0.2) * 2.4);
    } else flash = 0;
    return {
      wxRain: cur.rain, wxFog: cur.fog, wxSnow: cur.snow, wxWind: cur.wind,
      wxFlash: flash * cur.storm, wxTime: still ? 7.0 : now % 1000, wxView: [W, H],
    };
  }

  /* GLSL, appended to the tube's shared header. glass() gives the refraction offset (xy, in uv)
     and how much drop sits on this pixel (z); fogAt / snowAt / flash are applied on top. */
  const glsl = `
uniform float wxRain, wxFog, wxSnow, wxWind, wxFlash, wxTime; uniform vec2 wxView;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n)); }

// beads that sit on the glass: appear, linger, evaporate. cell = size in css px
vec3 beads(vec2 px, float cell, float amount, float t, float seed){
  vec2 p=px/cell, id=floor(p), f=fract(p)-0.5;
  vec2 r=h22(id+seed);
  if(r.y>amount) return vec3(0.0);
  float life=fract(t*mix(0.03,0.08,r.x)+r.x*7.0);
  vec2 c=(h22(id+seed+7.1)-0.5)*0.55;
  float rad=mix(0.1,0.3,h21(id+seed+3.3))*smoothstep(0.0,0.06,life)*(1.0-smoothstep(0.75,1.0,life));
  vec2 d=f-c; d.y*=1.1;
  float m=smoothstep(rad,rad*0.7,length(d));
  return vec3(-d/max(rad,0.001)*m*cell*rad*1.6, m);
}

// drops that slide: they stall, then rush, leaving a beaded trail behind
vec3 runners(vec2 px, float t, float amount){
  float colW=70.0;
  px.x+=px.y*wxWind*0.35;                              // wind slants the paths
  float col=floor(px.x/colW), r=h21(vec2(col,1.7));
  if(r>amount*0.75) return vec3(0.0);
  float speed=mix(0.25,0.7,h21(vec2(col,5.3)));
  float ph=t*speed*0.35+r*13.0, k=fract(ph*2.0);
  float y=fract((floor(ph*2.0)+smoothstep(0.35,1.0,k))*0.5);   // stick-slip
  float headY=y*(wxView.y+160.0)-80.0;
  float cx=(col+0.5+(h21(vec2(col,9.1))-0.5)*0.5)*colW+sin(px.y*0.045+col)*5.0;
  float size=mix(6.0,10.0,h21(vec2(col,2.9)));
  vec2 d=px-vec2(cx,headY); d.y*=d.y<0.0 ? 0.55 : 1.0;          // a tail on top, round at the bottom
  float m=smoothstep(size,size*0.7,length(d));
  vec2 off=-d/size*m*size*1.4;
  // trail of small beads above the head
  float up=headY-px.y;
  if(up>size && up<260.0){
    float n=floor(up/16.0), fy=fract(up/16.0)-0.5;
    float tr=mix(3.2,1.0,up/260.0)*step(0.35,h21(vec2(col,n)));
    vec2 td=vec2(px.x-cx-(h21(vec2(n,col))-0.5)*3.0,fy*16.0);
    float tm=smoothstep(tr,tr*0.6,length(td));
    off+=-td/max(tr,0.001)*tm*tr*1.2; m=max(m,tm);
  }
  return vec3(off,m);
}

vec3 glass(vec2 uv){
  if(wxRain<0.01) return vec3(0.0);
  vec2 px=uv*wxView;
  vec3 a=beads(px,26.0,wxRain*0.55,wxTime,0.0);
  vec3 b=beads(px,11.0,wxRain*0.9,wxTime*1.3,4.0);
  vec3 c=wxRain>0.45 ? runners(px,wxTime,(wxRain-0.4)/0.6) : vec3(0.0);
  vec3 s=a+b*0.6+c;
  return vec3(s.xy/wxView, clamp(max(max(a.z,b.z),c.z),0.0,1.0));
}

float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);
}
// condensation: soft clouds of mist that drift very slowly, heaviest towards the edges and
// corners of the glass (the middle stays warmer), thinner where drops have run through it
float fogAt(vec2 uv, float wet){
  if(wxFog<0.01) return 0.0;
  vec2 p=uv*wxView/260.0+vec2(wxTime*0.004,wxTime*0.002);
  float n=vnoise(p)*0.55+vnoise(p*2.7+3.1)*0.3+vnoise(p*7.3+8.7)*0.15;
  vec2 e=(uv-0.5)*vec2(1.0,0.85);
  float edge=smoothstep(0.1,0.62,length(e));
  float a=clamp(wxFog*(0.25+0.55*n+0.55*edge),0.0,1.0);
  return a*(1.0-wet);
}
// the tiny beads condensation is actually made of, a fine speckle in the mist
float misty(vec2 uv){
  vec2 p=uv*wxView/3.0;
  return step(0.93,h21(floor(p)))*0.5;
}

// flakes in front of the glass, three depths
float snowAt(vec2 uv){
  if(wxSnow<0.01) return 0.0;
  float s=0.0;
  for(int i=0;i<3;i++){
    float fi=float(i), sz=mix(34.0,16.0,fi/2.0);
    vec2 p=uv*wxView/sz+vec2(wxTime*(0.2+wxWind)*(1.0+fi*0.3), -wxTime*(0.6+fi*0.35));
    vec2 id=floor(p), f=fract(p)-0.5;
    if(h21(id+fi*11.0)>wxSnow*0.35) continue;
    vec2 c=(h22(id+fi*3.0)-0.5)*0.6+vec2(sin(wxTime+id.y)*0.15,0.0);
    s+=smoothstep(0.12-fi*0.03,0.0,length(f-c))*(1.0-fi*0.25);
  }
  return clamp(s,0.0,1.0);
}
`;

  return {
    glsl, uniforms, force, fromCode, cycleMode, cycleStrength, toggleLightning,
    get mode() { return forced ? forced + ' (url)' : pref.mode; },
    get strength() { return STRENGTHS[pref.strength][0]; },
    get lightning() { return pref.lightning; },
  };
})();
